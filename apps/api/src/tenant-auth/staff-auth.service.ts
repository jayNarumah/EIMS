import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthUser, LoginResponse } from '@plentywise/contracts';
import type { GrantTuple, ScopeType } from '@plentywise/authz';
import { hashPassword, verifyPassword } from '../auth/password.util';
import { decryptMfaSecret, encryptMfaSecret } from '../common/mfa-secret.crypto';
import { RateLimitService } from '../common/rate-limit.service';
import { isDevRuntime } from '../common/secure-compare';
import {
  generateTotpSecret,
  otpauthUrl,
  verifyTotp,
} from '../common/totp.util';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MFA_TOKEN_TTL_MS = 5 * 60 * 1000;

export interface StaffActor {
  id: string;
  email: string;
  displayName: string;
  sessionId: string;
  tenantId: string;
  grants: GrantTuple[];
}

@Injectable()
export class StaffAuthService {
  private readonly mfaChallenges = new Map<
    string,
    { userId: string; tenantId: string; expiresAt: number; meta?: { ip?: string; userAgent?: string } }
  >();

  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async login(
    tenantId: string,
    email: string,
    password: string,
    meta?: { ip?: string; userAgent?: string },
  ): Promise<LoginResponse> {
    await this.rateLimit.assertWithinLimit(
      `staff-login:${tenantId}:${meta?.ip ?? 'unknown'}:${email.trim().toLowerCase()}`,
      Number(process.env.LOGIN_RATE_LIMIT_PER_MINUTE ?? 20),
    );
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const users: Array<{
      id: string;
      email: string;
      display_name: string;
      password_hash: string;
      status: string;
      mfa_enabled: boolean;
    }> = await ds.query(
      `
      SELECT id, email, display_name, password_hash, status,
             COALESCE(mfa_enabled, FALSE) AS mfa_enabled
      FROM staff_users WHERE lower(email) = lower($1)
      `,
      [email.trim()],
    );
    const user = users[0];
    if (!user || user.status !== 'active' || !verifyPassword(password, user.password_hash)) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.mfa_enabled) {
      const mfaToken = randomBytes(32).toString('base64url');
      this.mfaChallenges.set(mfaToken, {
        userId: user.id,
        tenantId,
        expiresAt: Date.now() + MFA_TOKEN_TTL_MS,
        meta,
      });
      return { mfaRequired: true, mfaToken };
    }

    return this.issueSession(tenantId, user.id, user.email, user.display_name, meta);
  }

  async verifyMfa(tenantId: string, mfaToken: string, code: string): Promise<LoginResponse> {
    const challenge = this.mfaChallenges.get(mfaToken);
    if (!challenge || challenge.tenantId !== tenantId || challenge.expiresAt <= Date.now()) {
      this.mfaChallenges.delete(mfaToken);
      throw new UnauthorizedException('MFA challenge expired or invalid');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const users = await ds.query(
      `
      SELECT id, email, display_name, mfa_secret, mfa_enabled
      FROM staff_users WHERE id = $1
      `,
      [challenge.userId],
    );
    const user = users[0];
    const seed = decryptMfaSecret(user?.mfa_secret ? String(user.mfa_secret) : null);
    if (!user?.mfa_enabled || !seed || !verifyTotp(seed, code)) {
      throw new UnauthorizedException('Invalid MFA code');
    }
    this.mfaChallenges.delete(mfaToken);
    return this.issueSession(
      tenantId,
      user.id,
      user.email,
      user.display_name,
      challenge.meta,
    );
  }

  async enrollMfa(tenantId: string, actorId: string) {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const users = await ds.query(
      `SELECT id, email, mfa_enabled FROM staff_users WHERE id = $1`,
      [actorId],
    );
    if (!users.length) {
      throw new UnauthorizedException('User not found');
    }
    if (users[0].mfa_enabled) {
      throw new BadRequestException('MFA already enabled');
    }
    const secret = generateTotpSecret();
    await ds.query(
      `
      UPDATE staff_users
      SET mfa_secret = $2, mfa_enabled = FALSE, mfa_enrolled_at = NULL
      WHERE id = $1
      `,
      [actorId, encryptMfaSecret(secret)],
    );
    const url = otpauthUrl(secret, String(users[0].email));
    // SEC-B08: QR only — do not return the raw TOTP seed in the API response.
    const QRCode = await import('qrcode');
    const qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 220 });
    return {
      otpauthUrl: url,
      qrDataUrl,
      enabled: false,
    };
  }

  async confirmMfa(tenantId: string, actorId: string, code: string) {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const users = await ds.query(
      `SELECT id, mfa_secret, mfa_enabled FROM staff_users WHERE id = $1`,
      [actorId],
    );
    if (!users.length || !users[0].mfa_secret) {
      throw new BadRequestException('MFA enrollment not started');
    }
    const seed = decryptMfaSecret(String(users[0].mfa_secret));
    if (!seed || !verifyTotp(seed, code)) {
      throw new ForbiddenException('Invalid MFA code');
    }
    await ds.query(
      `
      UPDATE staff_users
      SET mfa_enabled = TRUE, mfa_enrolled_at = NOW()
      WHERE id = $1
      `,
      [actorId],
    );
    return { enabled: true };
  }

  async disableMfa(tenantId: string, actorId: string, code: string) {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const users = await ds.query(
      `SELECT id, mfa_secret, mfa_enabled FROM staff_users WHERE id = $1`,
      [actorId],
    );
    if (!users.length || !users[0].mfa_enabled || !users[0].mfa_secret) {
      throw new BadRequestException('MFA is not enabled');
    }
    const seed = decryptMfaSecret(String(users[0].mfa_secret));
    if (!seed || !verifyTotp(seed, code)) {
      throw new ForbiddenException('Invalid MFA code');
    }
    await ds.query(
      `
      UPDATE staff_users
      SET mfa_enabled = FALSE, mfa_secret = NULL, mfa_enrolled_at = NULL
      WHERE id = $1
      `,
      [actorId],
    );
    return { enabled: false };
  }

  /**
   * Issue a session for an already-authenticated staff user (e.g. passkey).
   * SEC-B06: when MFA is enabled, passkey alone is insufficient — return MFA challenge.
   */
  async createSessionForUser(
    tenantId: string,
    userId: string,
    meta?: { ip?: string; userAgent?: string },
  ): Promise<LoginResponse> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const users: Array<{
      id: string;
      email: string;
      display_name: string;
      status: string;
      mfa_enabled: boolean;
    }> = await ds.query(
      `
      SELECT id, email, display_name, status,
             COALESCE(mfa_enabled, FALSE) AS mfa_enabled
      FROM staff_users WHERE id = $1
      `,
      [userId],
    );
    const user = users[0];
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('User not found or inactive');
    }
    if (user.mfa_enabled) {
      const mfaToken = randomBytes(32).toString('base64url');
      this.mfaChallenges.set(mfaToken, {
        userId: user.id,
        tenantId,
        expiresAt: Date.now() + MFA_TOKEN_TTL_MS,
        meta,
      });
      return { mfaRequired: true, mfaToken };
    }
    return this.issueSession(tenantId, user.id, user.email, user.display_name, meta);
  }

  private async issueSession(
    tenantId: string,
    userId: string,
    email: string,
    displayName: string,
    meta?: { ip?: string; userAgent?: string },
  ): Promise<LoginResponse> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const token = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(token);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await ds.query(
      `
      INSERT INTO staff_sessions (user_id, token_hash, expires_at, user_agent, ip)
      VALUES (
        $1, $2, $3, $4,
        CASE WHEN $5::text IS NULL OR $5::text = '' THEN NULL ELSE $5::inet END
      )
      RETURNING id
      `,
      [userId, tokenHash, expiresAt.toISOString(), meta?.userAgent ?? null, meta?.ip ?? null],
    );
    const grants = await this.loadGrants(tenantId, userId);
    return {
      accessToken: token,
      expiresAt: expiresAt.toISOString(),
      user: this.toAuthUser(userId, email, displayName, grants),
    };
  }

  async logout(tenantId: string, token: string | null | undefined): Promise<void> {
    if (!token) {
      return;
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await ds.query(
      `
      UPDATE staff_sessions
      SET revoked_at = NOW()
      WHERE token_hash = $1 AND revoked_at IS NULL
      `,
      [this.hashToken(token)],
    );
  }

  async resolveActor(tenantId: string, token: string | null | undefined): Promise<StaffActor> {
    if (!token) {
      throw new UnauthorizedException('Authentication required');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: Array<{
      session_id: string;
      user_id: string;
      email: string;
      display_name: string;
      status: string;
      expires_at: Date;
      revoked_at: Date | null;
    }> = await ds.query(
      `
      SELECT s.id AS session_id, u.id AS user_id, u.email, u.display_name, u.status,
             s.expires_at, s.revoked_at
      FROM staff_sessions s
      INNER JOIN staff_users u ON u.id = s.user_id
      WHERE s.token_hash = $1
      `,
      [this.hashToken(token)],
    );
    const row = rows[0];
    if (!row || row.revoked_at || row.status !== 'active' || new Date(row.expires_at) <= new Date()) {
      throw new UnauthorizedException('Session expired or invalid');
    }
    await ds.query(`UPDATE staff_sessions SET last_seen_at = NOW() WHERE id = $1`, [row.session_id]);
    const grants = await this.loadGrants(tenantId, row.user_id);
    return {
      id: row.user_id,
      email: row.email,
      displayName: row.display_name,
      sessionId: row.session_id,
      tenantId,
      grants,
    };
  }

  async me(actor: StaffActor): Promise<AuthUser> {
    return this.toAuthUser(actor.id, actor.email, actor.displayName, actor.grants);
  }

  async ensureBootstrapAdmin(
    tenantId: string,
    slug: string,
    credentials?: {
      email: string;
      displayName: string;
      password: string;
    },
  ): Promise<{ email: string; displayName: string }> {
    if (credentials) {
      await this.ensureBootstrapAdminWithPassword(
        tenantId,
        slug,
        credentials.password,
        credentials.email,
        credentials.displayName,
      );
      return {
        email: credentials.email.trim().toLowerCase(),
        displayName: credentials.displayName.trim(),
      };
    }

    const password =
      process.env.TENANT_BOOTSTRAP_PASSWORD ?? process.env.PLATFORM_BOOTSTRAP_PASSWORD ?? null;
    if (!password || password.length < 8) {
      // SEC-B02: hard-coded fallback only in development/test — never via ALLOW_DEV_DEFAULTS in prod.
      if (isDevRuntime()) {
        await this.ensureBootstrapAdminWithPassword(tenantId, slug, 'ChangeMeNow!');
        return {
          email:
            process.env.TENANT_BOOTSTRAP_EMAIL_TEMPLATE?.replace('{slug}', slug) ??
            `admin@${slug}.school.local`,
          displayName: 'School Administrator',
        };
      }
      return {
        email:
          process.env.TENANT_BOOTSTRAP_EMAIL_TEMPLATE?.replace('{slug}', slug) ??
          `admin@${slug}.school.local`,
        displayName: 'School Administrator',
      };
    }
    await this.ensureBootstrapAdminWithPassword(tenantId, slug, password);
    return {
      email:
        process.env.TENANT_BOOTSTRAP_EMAIL_TEMPLATE?.replace('{slug}', slug) ??
        `admin@${slug}.school.local`,
      displayName: 'School Administrator',
    };
  }

  private async ensureBootstrapAdminWithPassword(
    tenantId: string,
    slug: string,
    password: string,
    emailOverride?: string,
    displayNameOverride?: string,
  ): Promise<void> {
    const email = (
      emailOverride?.trim() ||
      process.env.TENANT_BOOTSTRAP_EMAIL_TEMPLATE?.replace('{slug}', slug) ||
      `admin@${slug}.school.local`
    ).toLowerCase();
    const displayName = displayNameOverride?.trim() || 'School Administrator';
    if (password.length < 8) {
      return;
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const existing: Array<{ id: string }> = await ds.query(
      `SELECT id FROM staff_users WHERE lower(email) = lower($1)`,
      [email],
    );
    let userId = existing[0]?.id as string | undefined;
    if (!userId) {
      const inserted: Array<{ id: string }> = await ds.query(
        `
        INSERT INTO staff_users (email, display_name, password_hash, status)
        VALUES ($1, $2, $3, 'active')
        RETURNING id
        `,
        [email, displayName, hashPassword(password)],
      );
      userId = inserted[0].id;
    } else {
      await ds.query(
        `
        UPDATE staff_users
        SET display_name = $2, password_hash = $3, status = 'active'
        WHERE id = $1
        `,
        [userId, displayName, hashPassword(password)],
      );
    }

    const roles: Array<{ id: string }> = await ds.query(
      `SELECT id FROM roles WHERE code = 'school_super_admin'`,
    );
    if (!roles[0] || !userId) {
      return;
    }
    await ds.query(
      `
      INSERT INTO staff_user_roles (user_id, role_id, scope_type, scope_id)
      SELECT $1, $2, 'institution', NULL
      WHERE NOT EXISTS (
        SELECT 1 FROM staff_user_roles
        WHERE user_id = $1 AND role_id = $2 AND scope_type = 'institution' AND scope_id IS NULL
      )
      `,
      [userId, roles[0].id],
    );
  }

  private async loadGrants(tenantId: string, userId: string): Promise<GrantTuple[]> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: Array<{
      permission: string;
      scope_type: string;
      scope_id: string | null;
      valid_from: Date;
      valid_to: Date | null;
    }> = await ds.query(
      `
      SELECT p.code AS permission, ur.scope_type, ur.scope_id, ur.valid_from, ur.valid_to
      FROM staff_user_roles ur
      INNER JOIN roles r ON r.id = ur.role_id AND r.active = TRUE
      INNER JOIN role_permissions rp ON rp.role_id = r.id
      INNER JOIN permissions p ON p.id = rp.permission_id AND p.active = TRUE
      WHERE ur.user_id = $1
        AND ur.valid_from <= NOW()
        AND (ur.valid_to IS NULL OR ur.valid_to > NOW())
      `,
      [userId],
    );
    return rows.map((row) => ({
      permission: row.permission,
      scopeType: row.scope_type as ScopeType,
      scopeId: row.scope_id,
      validFrom: new Date(row.valid_from).toISOString(),
      validTo: row.valid_to ? new Date(row.valid_to).toISOString() : null,
    }));
  }

  private toAuthUser(id: string, email: string, displayName: string, grants: GrantTuple[]): AuthUser {
    return {
      id,
      email,
      displayName,
      permissions: [...new Set(grants.map((grant) => grant.permission))].sort(),
      oversightSurfaces: [],
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
