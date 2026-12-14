import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PermissionKeys,
  hasPermissionGrant,
  type GrantTuple,
} from '@plentywise/authz';
import type { ImpersonateTenantRequest } from '@plentywise/contracts';
import { createHash, randomBytes } from 'node:crypto';
import { PlatformAuditService } from '../auth/platform-audit.service';
import { tenantSubdomainHostname } from '../tenancy/tenant-base-domain';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import { ControlDataSourceService } from './control-data-source.service';
import { LandlordRegistryService } from './landlord-registry.service';

const IMPERSONATION_TTL_MS = 30 * 60 * 1000;
const EXCHANGE_TTL_MS = 2 * 60 * 1000;

@Injectable()
export class ImpersonationService {
  /** SEC-B13: one-time exchange codes — never put the staff access token in a URL. */
  private readonly exchanges = new Map<
    string,
    { accessToken: string; expiresAt: string; tenantHost: string; expiresMs: number }
  >();

  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly registry: LandlordRegistryService,
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly audit: PlatformAuditService,
  ) {}

  async start(
    tenantId: string,
    platformUserId: string,
    grants: GrantTuple[],
    input: ImpersonateTenantRequest,
  ) {
    if (!hasPermissionGrant(grants, PermissionKeys.PLATFORM_TENANTS_IMPERSONATE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const tenant = await this.registry.getTenant(tenantId);
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    if (tenant.status !== 'active') {
      throw new BadRequestException('Can only impersonate active tenants');
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    let staffRows: Array<{ id: string; email: string; display_name: string; status: string }>;
    if (input.staffEmail) {
      staffRows = await ds.query(
        `
        SELECT id, email, display_name, status
        FROM staff_users WHERE lower(email) = lower($1)
        `,
        [input.staffEmail],
      );
    } else {
      staffRows = await ds.query(
        `
        SELECT u.id, u.email, u.display_name, u.status
        FROM staff_users u
        INNER JOIN staff_user_roles ur ON ur.user_id = u.id
        INNER JOIN roles r ON r.id = ur.role_id AND r.code = 'school_super_admin'
        WHERE u.status = 'active'
        ORDER BY u.created_at ASC
        LIMIT 1
        `,
      );
    }
    const staff = staffRows[0];
    if (!staff || staff.status !== 'active') {
      throw new NotFoundException('Target staff user not found or inactive');
    }

    const token = `imp_${randomBytes(32).toString('base64url')}`;
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + IMPERSONATION_TTL_MS);

    // Issue a real staff session so school portal APIs work unchanged.
    const sessions = await ds.query(
      `
      INSERT INTO staff_sessions (user_id, token_hash, expires_at, user_agent, ip)
      VALUES ($1, $2, $3, $4, NULL)
      RETURNING id
      `,
      [staff.id, tokenHash, expiresAt.toISOString(), `impersonation:${platformUserId}`],
    );

    const control = await this.controlDb.getDataSource();
    await control.query(
      `
      INSERT INTO platform_impersonation_sessions (
        platform_user_id, tenant_id, staff_user_id, reason, access_token_hash, expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      `,
      [platformUserId, tenantId, staff.id, input.reason, tokenHash, expiresAt.toISOString()],
    );

    await this.audit.record({
      actorId: platformUserId,
      action: 'tenants.impersonate.start',
      resourceType: 'tenant',
      resourceId: tenantId,
      payload: {
        staffUserId: staff.id,
        staffEmail: staff.email,
        reason: input.reason,
        sessionId: sessions[0].id,
      },
    });

    const tenantHost = tenant.primaryHostname || tenantSubdomainHostname(tenant.slug);
    const exchangeCode = `exc_${randomBytes(24).toString('base64url')}`;
    this.exchanges.set(exchangeCode, {
      accessToken: token,
      expiresAt: expiresAt.toISOString(),
      tenantHost,
      expiresMs: Date.now() + EXCHANGE_TTL_MS,
    });

    return {
      exchangeCode,
      expiresAt: expiresAt.toISOString(),
      tenantId,
      tenantSlug: tenant.slug,
      tenantHost,
      staff: {
        id: staff.id,
        email: staff.email,
        displayName: staff.display_name,
      },
      impersonation: true,
      reason: input.reason,
    };
  }

  /** Consume a one-time exchange code issued by start(). */
  exchange(code: string) {
    const entry = this.exchanges.get(code);
    this.exchanges.delete(code);
    if (!entry || entry.expiresMs <= Date.now()) {
      throw new BadRequestException('Impersonation exchange code expired or invalid');
    }
    return {
      accessToken: entry.accessToken,
      expiresAt: entry.expiresAt,
      tenantHost: entry.tenantHost,
      impersonation: true as const,
    };
  }
}
