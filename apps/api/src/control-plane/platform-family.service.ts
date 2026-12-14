import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { hashPassword, verifyPassword } from '../auth/password.util';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import { tenantSubdomainHostname } from '../tenancy/tenant-base-domain';
import { ControlDataSourceService } from './control-data-source.service';
import { PlatformAuditService } from '../auth/platform-audit.service';

const RegisterSchema = z.object({
  email: z.string().email().max(320),
  displayName: z.string().trim().min(2).max(120),
  password: z.string().min(8).max(128),
});

const LoginSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(1).max(128),
});

const LinkSchema = z.object({
  tenantSlug: z.string().min(2).max(64),
  /** Password for the family_user on that tenant (email must match platform identity). */
  familyPassword: z.string().min(1).max(128),
});

/**
 * FAM-04: platform identity broker for multi-school parents.
 * INV-01: never merges tenant operational DBs — only stores links + host list.
 */
@Injectable()
export class PlatformFamilyService {
  private readonly sessions = new Map<
    string,
    { identityId: string; email: string; expiresAt: number }
  >();

  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly audit: PlatformAuditService,
  ) {}

  async register(body: unknown) {
    const input = RegisterSchema.parse(body);
    const ds = await this.controlDb.getDataSource();
    const email = input.email.trim().toLowerCase();
    const existing = await ds.query(
      `SELECT id FROM platform_family_identities WHERE lower(email) = lower($1)`,
      [email],
    );
    if (existing.length) {
      throw new BadRequestException('Platform family identity already exists for this email');
    }
    const rows = await ds.query(
      `
      INSERT INTO platform_family_identities (email, display_name, password_hash, status)
      VALUES ($1, $2, $3, 'active')
      RETURNING id, email, display_name
      `,
      [email, input.displayName.trim(), hashPassword(input.password)],
    );
    return {
      id: rows[0].id as string,
      email: rows[0].email as string,
      displayName: rows[0].display_name as string,
    };
  }

  async login(body: unknown) {
    const input = LoginSchema.parse(body);
    const ds = await this.controlDb.getDataSource();
    const users = await ds.query(
      `
      SELECT id, email, display_name, password_hash, status
      FROM platform_family_identities
      WHERE lower(email) = lower($1)
      `,
      [input.email.trim()],
    );
    const user = users[0];
    if (!user || user.status !== 'active' || !verifyPassword(input.password, String(user.password_hash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const token = randomBytes(32).toString('base64url');
    this.sessions.set(token, {
      identityId: String(user.id),
      email: String(user.email),
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
    });
    return {
      accessToken: token,
      expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      identity: {
        id: user.id as string,
        email: user.email as string,
        displayName: user.display_name as string,
      },
    };
  }

  /**
   * Prove possession of a tenant family account (same email) then store a control-plane link.
   * School operational data stays in the tenant DB.
   */
  async linkTenant(accessToken: string | undefined, body: unknown) {
    const session = this.requireSession(accessToken);
    const input = LinkSchema.parse(body);
    const slug = input.tenantSlug.trim().toLowerCase();
    const ds = await this.controlDb.getDataSource();
    const tenants = await ds.query(
      `
      SELECT t.id, t.slug, t.display_name, t.status,
             (
               SELECT hostname FROM tenant_domains d
               WHERE d.tenant_id = t.id AND d.is_primary = TRUE
               ORDER BY d.verified_at NULLS LAST
               LIMIT 1
             ) AS primary_hostname
      FROM tenants t
      WHERE t.slug = $1
      `,
      [slug],
    );
    if (!tenants.length || tenants[0].status === 'archived') {
      throw new NotFoundException('School tenant not found');
    }
    const tenantId = String(tenants[0].id);
    const tenantDs = await this.tenantRuntime.getDataSource(tenantId);
    const familyUsers = await tenantDs.query(
      `
      SELECT id, email, password_hash, status
      FROM family_users
      WHERE lower(email) = lower($1)
      `,
      [session.email],
    );
    const familyUser = familyUsers[0];
    if (
      !familyUser ||
      familyUser.status !== 'active' ||
      !verifyPassword(input.familyPassword, String(familyUser.password_hash))
    ) {
      throw new UnauthorizedException(
        'Family credentials on that school do not match this platform identity email',
      );
    }

    await ds.query(
      `
      INSERT INTO platform_family_tenant_links (
        platform_family_identity_id, tenant_id, family_user_id, status, linked_at
      )
      VALUES ($1, $2, $3, 'linked', NOW())
      ON CONFLICT (platform_family_identity_id, tenant_id) DO UPDATE SET
        family_user_id = EXCLUDED.family_user_id,
        status = 'linked',
        linked_at = NOW()
      `,
      [session.identityId, tenantId, familyUser.id],
    );

    await this.audit.record({
      actorId: session.identityId,
      action: 'platform.family.link',
      resourceType: 'tenant',
      resourceId: tenantId,
      payload: { slug, familyUserId: familyUser.id },
    });

    return this.listLinkedSchools(accessToken);
  }

  async listLinkedSchools(accessToken: string | undefined) {
    const session = this.requireSession(accessToken);
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT t.id AS tenant_id, t.slug, t.display_name, l.status, l.linked_at,
             COALESCE(
               (
                 SELECT hostname FROM tenant_domains d
                 WHERE d.tenant_id = t.id AND d.is_primary = TRUE
                 LIMIT 1
               ),
               $2
             ) AS host
      FROM platform_family_tenant_links l
      INNER JOIN tenants t ON t.id = l.tenant_id
      WHERE l.platform_family_identity_id = $1
        AND l.status = 'linked'
      ORDER BY t.display_name ASC
      `,
      [session.identityId, ''],
    );
    return {
      identityId: session.identityId,
      email: session.email,
      schools: rows.map((row: Record<string, unknown>) => {
        const slug = String(row.slug);
        const host = String(row.host || tenantSubdomainHostname(slug));
        return {
          tenantId: String(row.tenant_id),
          slug,
          displayName: String(row.display_name),
          host,
          familyPortalHint: `Sign in on the family portal for ${host}`,
          status: String(row.status),
          linkedAt: row.linked_at ? new Date(row.linked_at as Date).toISOString() : null,
        };
      }),
    };
  }

  private requireSession(accessToken: string | undefined) {
    if (!accessToken) {
      throw new UnauthorizedException('Platform family session required');
    }
    const token = accessToken.replace(/^Bearer\s+/i, '').trim();
    const session = this.sessions.get(token);
    if (!session || session.expiresAt <= Date.now()) {
      this.sessions.delete(token);
      throw new UnauthorizedException('Platform family session expired');
    }
    return session;
  }

  /** Test helper — hash without side effects. */
  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
