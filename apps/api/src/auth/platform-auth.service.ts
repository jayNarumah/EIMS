import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthUser, LoginResponse } from '@plentywise/contracts';
import type { GrantTuple, ScopeType } from '@plentywise/authz';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import {
  DEMO_OVERSIGHT_ORGS,
  DEMO_OVERSIGHT_USERS,
  agencyKindForDemoOrg,
} from '../seed/demo-fixture';
import { decryptMfaSecret, encryptMfaSecret } from '../common/mfa-secret.crypto';
import { RateLimitService } from '../common/rate-limit.service';
import {
  generateTotpSecret,
  otpauthUrl,
  verifyTotp,
} from '../common/totp.util';
import { PlatformAuditService } from './platform-audit.service';
import { hashPassword, verifyPassword } from './password.util';
import type { PlatformActor } from './request-user';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MFA_TOKEN_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class PlatformAuthService implements OnModuleInit {
  private readonly logger = new Logger(PlatformAuthService.name);
  private readonly mfaChallenges = new Map<
    string,
    { userId: string; expiresAt: number; meta?: { ip?: string; userAgent?: string } }
  >();

  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly audit: PlatformAuditService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async onModuleInit() {
    if (process.env.SKIP_CONTROL_DB_BOOTSTRAP === 'true') {
      return;
    }
    await this.controlDb.ensureInitialized();
    await this.ensureBootstrapAdmin();
    await this.ensureZamfaraOversightAccounts();
  }

  async login(email: string, password: string, meta?: { ip?: string; userAgent?: string }): Promise<LoginResponse> {
    await this.rateLimit.assertWithinLimit(
      `platform-login:${meta?.ip ?? 'unknown'}:${email.trim().toLowerCase()}`,
      Number(process.env.LOGIN_RATE_LIMIT_PER_MINUTE ?? 20),
    );
    const ds = await this.controlDb.getDataSource();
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
      FROM platform_users WHERE lower(email) = lower($1)
      `,
      [email.trim()],
    );
    const user = users[0];
    if (!user || user.status !== 'active' || !verifyPassword(password, user.password_hash)) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const mfaRequiredPolicy = await this.isPlatformMfaRequired();
    if (mfaRequiredPolicy && !user.mfa_enabled) {
      throw new ForbiddenException(
        'Platform MFA is required. Sign in is blocked until an administrator enrolls MFA for your account.',
      );
    }
    if (user.mfa_enabled || mfaRequiredPolicy) {
      const mfaToken = randomBytes(32).toString('base64url');
      this.mfaChallenges.set(mfaToken, {
        userId: user.id,
        expiresAt: Date.now() + MFA_TOKEN_TTL_MS,
        meta,
      });
      return { mfaRequired: true, mfaToken };
    }

    return this.issueSession(user.id, user.email, user.display_name, meta);
  }

  async logout(token: string | null | undefined): Promise<void> {
    if (!token) {
      return;
    }
    const ds = await this.controlDb.getDataSource();
    const tokenHash = this.hashToken(token);
    const rows: Array<{ id: string; user_id: string }> = await ds.query(
      `
      UPDATE platform_sessions
      SET revoked_at = NOW()
      WHERE token_hash = $1 AND revoked_at IS NULL
      RETURNING id, user_id
      `,
      [tokenHash],
    );
    if (rows[0]) {
      await this.audit.record({
        actorId: rows[0].user_id,
        action: 'platform.auth.logout',
        resourceType: 'platform_session',
        resourceId: rows[0].id,
      });
    }
  }

  async resolveActor(token: string | null | undefined): Promise<PlatformActor> {
    if (!token) {
      throw new UnauthorizedException('Authentication required');
    }
    const ds = await this.controlDb.getDataSource();
    const tokenHash = this.hashToken(token);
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
      FROM platform_sessions s
      INNER JOIN platform_users u ON u.id = s.user_id
      WHERE s.token_hash = $1
      `,
      [tokenHash],
    );
    const row = rows[0];
    if (!row || row.revoked_at || row.status !== 'active' || new Date(row.expires_at) <= new Date()) {
      throw new UnauthorizedException('Session expired or invalid');
    }
    await ds.query(`UPDATE platform_sessions SET last_seen_at = NOW() WHERE id = $1`, [row.session_id]);
    const grants = await this.loadGrants(row.user_id);
    return {
      id: row.user_id,
      email: row.email,
      displayName: row.display_name,
      sessionId: row.session_id,
      grants,
    };
  }

  async me(actor: PlatformActor): Promise<AuthUser> {
    return await this.toAuthUser(actor.id, actor.email, actor.displayName, actor.grants);
  }

  /** Issue a session for an already-authenticated platform user (e.g. passkey). */
  async verifyMfa(mfaToken: string, code: string): Promise<LoginResponse> {
    const challenge = this.mfaChallenges.get(mfaToken);
    if (!challenge || challenge.expiresAt <= Date.now()) {
      this.mfaChallenges.delete(mfaToken);
      throw new UnauthorizedException('MFA challenge expired or invalid');
    }
    const ds = await this.controlDb.getDataSource();
    const users: Array<{
      id: string;
      email: string;
      display_name: string;
      mfa_secret: string | null;
      mfa_enabled: boolean;
    }> = await ds.query(
      `
      SELECT id, email, display_name, mfa_secret, COALESCE(mfa_enabled, FALSE) AS mfa_enabled
      FROM platform_users WHERE id = $1
      `,
      [challenge.userId],
    );
    const user = users[0];
    const seed = decryptMfaSecret(user?.mfa_secret ? String(user.mfa_secret) : null);
    if (!user?.mfa_enabled || !seed || !verifyTotp(seed, code)) {
      throw new UnauthorizedException('Invalid MFA code');
    }
    this.mfaChallenges.delete(mfaToken);
    return this.issueSession(user.id, user.email, user.display_name, challenge.meta);
  }

  async enrollMfa(actorId: string) {
    const ds = await this.controlDb.getDataSource();
    const users = await ds.query(
      `SELECT id, email, COALESCE(mfa_enabled, FALSE) AS mfa_enabled FROM platform_users WHERE id = $1`,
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
      UPDATE platform_users
      SET mfa_secret = $2, mfa_enabled = FALSE, mfa_enrolled_at = NULL
      WHERE id = $1
      `,
      [actorId, encryptMfaSecret(secret)],
    );
    const url = otpauthUrl(secret, String(users[0].email), 'Plentywise Platform');
    // SEC-B08: QR only — do not return the raw TOTP seed in the API response.
    const QRCode = await import('qrcode');
    const qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 220 });
    return {
      otpauthUrl: url,
      qrDataUrl,
      enabled: false,
    };
  }

  async confirmMfa(actorId: string, code: string) {
    const ds = await this.controlDb.getDataSource();
    const users = await ds.query(
      `
      SELECT id, mfa_secret, COALESCE(mfa_enabled, FALSE) AS mfa_enabled
      FROM platform_users WHERE id = $1
      `,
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
      UPDATE platform_users
      SET mfa_enabled = TRUE, mfa_enrolled_at = NOW()
      WHERE id = $1
      `,
      [actorId],
    );
    await this.audit.record({
      actorId,
      action: 'platform.auth.mfa_enabled',
      resourceType: 'platform_user',
      resourceId: actorId,
    });
    return { enabled: true };
  }

  async disableMfa(actorId: string, code: string) {
    const ds = await this.controlDb.getDataSource();
    const users = await ds.query(
      `
      SELECT id, mfa_secret, COALESCE(mfa_enabled, FALSE) AS mfa_enabled
      FROM platform_users WHERE id = $1
      `,
      [actorId],
    );
    if (!users.length || !users[0].mfa_enabled || !users[0].mfa_secret) {
      throw new BadRequestException('MFA is not enabled');
    }
    const disableSeed = decryptMfaSecret(String(users[0].mfa_secret));
    if (!disableSeed || !verifyTotp(disableSeed, code)) {
      throw new ForbiddenException('Invalid MFA code');
    }
    await ds.query(
      `
      UPDATE platform_users
      SET mfa_enabled = FALSE, mfa_secret = NULL, mfa_enrolled_at = NULL
      WHERE id = $1
      `,
      [actorId],
    );
    await this.audit.record({
      actorId,
      action: 'platform.auth.mfa_disabled',
      resourceType: 'platform_user',
      resourceId: actorId,
    });
    return { enabled: false };
  }

  async createSessionForUser(
    userId: string,
    meta?: { ip?: string; userAgent?: string },
  ): Promise<LoginResponse> {
    const ds = await this.controlDb.getDataSource();
    const users: Array<{
      id: string;
      email: string;
      display_name: string;
      status: string;
    }> = await ds.query(
      `SELECT id, email, display_name, status FROM platform_users WHERE id = $1`,
      [userId],
    );
    const user = users[0];
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('User not found or inactive');
    }

    return this.issueSession(user.id, user.email, user.display_name, meta, 'platform.auth.passkey_login');
  }

  private async issueSession(
    userId: string,
    email: string,
    displayName: string,
    meta?: { ip?: string; userAgent?: string },
    auditAction: 'platform.auth.login' | 'platform.auth.passkey_login' = 'platform.auth.login',
  ): Promise<LoginResponse> {
    const ds = await this.controlDb.getDataSource();
    const token = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(token);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const sessions: Array<{ id: string }> = await ds.query(
      `
      INSERT INTO platform_sessions (user_id, token_hash, expires_at, user_agent, ip)
      VALUES (
        $1, $2, $3, $4,
        CASE WHEN $5::text IS NULL OR $5::text = '' THEN NULL ELSE $5::inet END
      )
      RETURNING id
      `,
      [userId, tokenHash, expiresAt.toISOString(), meta?.userAgent ?? null, meta?.ip ?? null],
    );

    const grants = await this.loadGrants(userId);
    await this.audit.record({
      actorId: userId,
      action: auditAction,
      resourceType: 'platform_user',
      resourceId: userId,
      payload: { sessionId: sessions[0].id },
    });

    return {
      accessToken: token,
      expiresAt: expiresAt.toISOString(),
      user: await this.toAuthUser(userId, email, displayName, grants),
    };
  }

  private async isPlatformMfaRequired(): Promise<boolean> {
    const ds = await this.controlDb.getDataSource();
    const rows: Array<{ value_json: unknown }> = await ds.query(
      `
      SELECT value_json
      FROM platform_settings
      WHERE key = 'auth.mfa.required' AND scope_type = 'platform' AND is_active
      ORDER BY revision DESC
      LIMIT 1
      `,
    );
    const raw = rows[0]?.value_json;
    if (raw === true || raw === 'true') {
      return true;
    }
    if (typeof raw === 'string') {
      return raw.replace(/^"|"$/g, '') === 'true';
    }
    return false;
  }

  private async loadGrants(userId: string): Promise<GrantTuple[]> {
    const ds = await this.controlDb.getDataSource();
    const rows: Array<{
      permission: string;
      scope_type: string;
      scope_id: string | null;
      valid_from: Date;
      valid_to: Date | null;
    }> = await ds.query(
      `
      SELECT p.code AS permission, ur.scope_type, ur.scope_id, ur.valid_from, ur.valid_to
      FROM platform_user_roles ur
      INNER JOIN platform_roles r ON r.id = ur.role_id AND r.active = TRUE
      INNER JOIN platform_role_permissions rp ON rp.role_id = r.id
      INNER JOIN platform_permissions p ON p.id = rp.permission_id AND p.active = TRUE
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

  private async toAuthUser(
    id: string,
    email: string,
    displayName: string,
    grants: GrantTuple[],
  ): Promise<AuthUser> {
    const permissions = [...new Set(grants.map((grant) => grant.permission))].sort();
    const oversightSurfaces = await this.loadOversightSurfaces(id);
    return { id, email, displayName, permissions, oversightSurfaces };
  }

  private async loadOversightSurfaces(userId: string): Promise<Array<'government' | 'ngo'>> {
    const ds = await this.controlDb.getDataSource();
    const rows: Array<{ org_type: string }> = await ds.query(
      `
      SELECT DISTINCT o.org_type
      FROM oversight_organisations o
      INNER JOIN oversight_org_members m ON m.organisation_id = o.id
      WHERE m.platform_user_id = $1 AND o.active = TRUE
      `,
      [userId],
    );
    const surfaces: Array<'government' | 'ngo'> = [];
    for (const row of rows) {
      if (row.org_type === 'government' || row.org_type === 'ngo') {
        surfaces.push(row.org_type);
      }
    }
    return surfaces;
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async ensureBootstrapAdmin(): Promise<void> {
    const email = process.env.PLATFORM_BOOTSTRAP_EMAIL?.trim();
    const password = process.env.PLATFORM_BOOTSTRAP_PASSWORD;
    if (!email || !password) {
      this.logger.warn(
        'PLATFORM_BOOTSTRAP_EMAIL/PASSWORD not set — no platform admin seeded. Landlord APIs require login.',
      );
      return;
    }
    if (password.length < 8) {
      this.logger.warn('PLATFORM_BOOTSTRAP_PASSWORD too short; bootstrap skipped');
      return;
    }

    const ds = await this.controlDb.getDataSource();
    const existing: Array<{ id: string }> = await ds.query(
      `SELECT id FROM platform_users WHERE lower(email) = lower($1)`,
      [email],
    );

    let userId = existing[0]?.id as string | undefined;
    if (!userId) {
      const inserted: Array<{ id: string }> = await ds.query(
        `
        INSERT INTO platform_users (email, display_name, password_hash, status)
        VALUES ($1, $2, $3, 'active')
        RETURNING id
        `,
        [email.toLowerCase(), process.env.PLATFORM_BOOTSTRAP_NAME ?? 'Platform Owner', hashPassword(password)],
      );
      userId = inserted[0].id;
      this.logger.log(`Bootstrapped platform admin ${email}`);
    }

    const roles: Array<{ id: string }> = await ds.query(
      `SELECT id FROM platform_roles WHERE code = 'platform_owner'`,
    );
    if (!roles[0]) {
      return;
    }
    await ds.query(
      `
      INSERT INTO platform_user_roles (user_id, role_id, scope_type, scope_id)
      SELECT $1, $2, 'institution', NULL
      WHERE NOT EXISTS (
        SELECT 1
        FROM platform_user_roles
        WHERE user_id = $1
          AND role_id = $2
          AND scope_type = 'institution'
          AND scope_id IS NULL
      )
      `,
      [userId, roles[0].id],
    );
  }

  /** Seed MoE / UBEC / ZSUBEB / LGEA logins (local bootstrap password). */
  private async ensureZamfaraOversightAccounts(): Promise<void> {
    const password = process.env.PLATFORM_BOOTSTRAP_PASSWORD;
    if (!password || password.length < 8) {
      return;
    }

    const ds = await this.controlDb.getDataSource();
    for (const org of DEMO_OVERSIGHT_ORGS) {
      await ds.query(
        `
        INSERT INTO oversight_organisations (
          org_type, code, name, jurisdiction_code, programme_code, active, hierarchy_rank, agency_kind
        )
        VALUES ($1::text, $2::text, $3::text, $4::text, $5::text, TRUE, $6::int, $7::text)
        ON CONFLICT (code) DO UPDATE SET
          name = EXCLUDED.name,
          jurisdiction_code = EXCLUDED.jurisdiction_code,
          programme_code = EXCLUDED.programme_code,
          org_type = EXCLUDED.org_type,
          hierarchy_rank = EXCLUDED.hierarchy_rank,
          agency_kind = EXCLUDED.agency_kind,
          active = TRUE
        `,
        [
          org.orgType,
          org.code,
          org.name,
          org.jurisdictionCode,
          org.programmeCode,
          org.hierarchyRank,
          agencyKindForDemoOrg(org),
        ],
      );
    }
    for (const org of DEMO_OVERSIGHT_ORGS) {
      if (!org.parentCode) {
        await ds.query(
          `UPDATE oversight_organisations SET parent_organisation_id = NULL WHERE code = $1`,
          [org.code],
        );
        continue;
      }
      await ds.query(
        `
        UPDATE oversight_organisations child
        SET parent_organisation_id = parent.id
        FROM oversight_organisations parent
        WHERE child.code = $1 AND parent.code = $2
        `,
        [org.code, org.parentCode],
      );
    }

    const roles: Array<{ id: string }> = await ds.query(
      `SELECT id FROM platform_roles WHERE code = 'oversight_officer'`,
    );
    const roleId = roles[0]?.id;
    if (!roleId) {
      this.logger.warn('oversight_officer role missing — run control migrations');
      return;
    }

    const passwordHash = hashPassword(password);
    for (const account of DEMO_OVERSIGHT_USERS) {
      const existing: Array<{ id: string }> = await ds.query(
        `SELECT id FROM platform_users WHERE lower(email) = lower($1)`,
        [account.email],
      );
      let userId = existing[0]?.id as string | undefined;
      if (!userId) {
        const inserted: Array<{ id: string }> = await ds.query(
          `
          INSERT INTO platform_users (email, display_name, password_hash, status)
          VALUES ($1, $2, $3, 'active')
          RETURNING id
          `,
          [account.email.toLowerCase(), account.displayName, passwordHash],
        );
        userId = inserted[0].id;
        this.logger.log(`Bootstrapped Zamfara oversight login ${account.email}`);
      }

      await ds.query(
        `
        INSERT INTO platform_user_roles (user_id, role_id, scope_type, scope_id)
        SELECT $1, $2, 'institution', NULL
        WHERE NOT EXISTS (
          SELECT 1
          FROM platform_user_roles
          WHERE user_id = $1
            AND role_id = $2
            AND scope_type = 'institution'
            AND scope_id IS NULL
        )
        `,
        [userId, roleId],
      );

      for (const orgCode of account.orgCodes) {
        await ds.query(
          `
          INSERT INTO oversight_org_members (organisation_id, platform_user_id)
          SELECT o.id, $2::uuid
          FROM oversight_organisations o
          WHERE o.code = $1 AND o.active
          ON CONFLICT DO NOTHING
          `,
          [orgCode, userId],
        );
      }
    }
  }
}
