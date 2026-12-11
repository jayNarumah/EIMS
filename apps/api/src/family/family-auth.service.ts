import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthUser, LoginResponse } from '@plentywise/contracts';
import { hashPassword, verifyPassword } from '../auth/password.util';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface FamilyActor {
  id: string;
  email: string;
  displayName: string;
  sessionId: string;
  tenantId: string;
}

@Injectable()
export class FamilyAuthService {
  constructor(private readonly tenantRuntime: TenantRuntimeService) {}

  async login(
    tenantId: string,
    email: string,
    password: string,
    meta?: { ip?: string; userAgent?: string },
  ): Promise<LoginResponse> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const users = await ds.query(
      `
      SELECT id, email, display_name, password_hash, status
      FROM family_users
      WHERE lower(email) = lower($1)
      `,
      [email.trim()],
    );
    const user = users[0] as
      | {
          id: string;
          email: string;
          display_name: string;
          password_hash: string;
          status: string;
        }
      | undefined;
    if (!user || user.status !== 'active' || !verifyPassword(password, user.password_hash)) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const sessions = await ds.query(
      `
      INSERT INTO family_sessions (user_id, token_hash, expires_at, user_agent, ip)
      VALUES (
        $1, $2, $3, $4,
        CASE WHEN $5::text IS NULL OR $5::text = '' THEN NULL ELSE $5::inet END
      )
      RETURNING id
      `,
      [user.id, this.hashToken(token), expiresAt.toISOString(), meta?.userAgent ?? null, meta?.ip ?? null],
    );

    return {
      accessToken: token,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        permissions: ['family.children.view'],
        oversightSurfaces: [],
      },
    };
  }

  async logout(tenantId: string, token: string | null | undefined): Promise<void> {
    if (!token) {
      return;
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await ds.query(
      `
      UPDATE family_sessions
      SET revoked_at = NOW()
      WHERE token_hash = $1 AND revoked_at IS NULL
      `,
      [this.hashToken(token)],
    );
  }

  async resolveActor(tenantId: string, token: string | null | undefined): Promise<FamilyActor> {
    if (!token) {
      throw new UnauthorizedException('Authentication required');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT s.id AS session_id, u.id AS user_id, u.email, u.display_name, u.status,
             s.expires_at, s.revoked_at
      FROM family_sessions s
      INNER JOIN family_users u ON u.id = s.user_id
      WHERE s.token_hash = $1
      `,
      [this.hashToken(token)],
    );
    const row = rows[0] as
      | {
          session_id: string;
          user_id: string;
          email: string;
          display_name: string;
          status: string;
          expires_at: Date;
          revoked_at: Date | null;
        }
      | undefined;
    if (!row || row.revoked_at || row.status !== 'active' || new Date(row.expires_at) <= new Date()) {
      throw new UnauthorizedException('Session expired or invalid');
    }
    await ds.query(`UPDATE family_sessions SET last_seen_at = NOW() WHERE id = $1`, [row.session_id]);
    return {
      id: row.user_id,
      email: row.email,
      displayName: row.display_name,
      sessionId: row.session_id,
      tenantId,
    };
  }

  async me(actor: FamilyActor): Promise<AuthUser> {
    return {
      id: actor.id,
      email: actor.email,
      displayName: actor.displayName,
      permissions: ['family.children.view'],
      oversightSurfaces: [],
    };
  }

  hashPasswordForStore(password: string): string {
    return hashPassword(password);
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
