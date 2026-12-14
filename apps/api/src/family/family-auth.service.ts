import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthUser, FamilyLoginRequest, LoginResponse } from '@plentywise/contracts';
import { hashPassword, verifyPassword } from '../auth/password.util';
import { RateLimitService } from '../common/rate-limit.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface FamilyActor {
  id: string;
  email: string;
  displayName: string;
  sessionId: string;
  tenantId: string;
  accountKind: 'guardian' | 'student';
  admissionNumber: string | null;
  linkedStudentId: string | null;
}

type FamilyUserRow = {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  status: string;
  account_kind: 'guardian' | 'student';
  linked_student_id: string | null;
  admission_number: string | null;
};

@Injectable()
export class FamilyAuthService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async login(
    tenantId: string,
    input: FamilyLoginRequest,
    meta?: { ip?: string; userAgent?: string },
  ): Promise<LoginResponse> {
    const admission = input.admissionNumber?.trim();
    const email = input.email?.trim();
    await this.rateLimit.assertWithinLimit(
      `family-login:${tenantId}:${meta?.ip ?? 'unknown'}:${(admission || email || 'unknown').toLowerCase()}`,
      Number(process.env.LOGIN_RATE_LIMIT_PER_MINUTE ?? 20),
    );
    const ds = await this.tenantRuntime.getDataSource(tenantId);

    let user: FamilyUserRow | undefined;
    if (admission) {
      const users = await ds.query(
        `
        SELECT u.id, u.email, u.display_name, u.password_hash, u.status,
               COALESCE(u.account_kind, 'guardian') AS account_kind,
               u.linked_student_id::text AS linked_student_id,
               s.admission_number
        FROM family_users u
        INNER JOIN students s ON s.id = u.linked_student_id
        WHERE u.account_kind = 'student'
          AND lower(s.admission_number) = lower($1)
        `,
        [admission],
      );
      user = users[0] as FamilyUserRow | undefined;
      if (!user || user.status !== 'active' || !verifyPassword(input.password, user.password_hash)) {
        throw new UnauthorizedException('Invalid admission number or password');
      }
    } else if (email) {
      const users = await ds.query(
        `
        SELECT u.id, u.email, u.display_name, u.password_hash, u.status,
               COALESCE(u.account_kind, 'guardian') AS account_kind,
               u.linked_student_id::text AS linked_student_id,
               NULL::text AS admission_number
        FROM family_users u
        WHERE lower(u.email) = lower($1)
          AND COALESCE(u.account_kind, 'guardian') = 'guardian'
        `,
        [email],
      );
      user = users[0] as FamilyUserRow | undefined;
      if (!user || user.status !== 'active' || !verifyPassword(input.password, user.password_hash)) {
        throw new UnauthorizedException('Invalid email or password');
      }
    } else {
      throw new UnauthorizedException('Email or admission number is required');
    }

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await ds.query(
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
      user: this.toAuthUser(user),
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
      SELECT s.id AS session_id,
             u.id AS user_id,
             u.email,
             u.display_name,
             u.status,
             COALESCE(u.account_kind, 'guardian') AS account_kind,
             u.linked_student_id::text AS linked_student_id,
             st.admission_number,
             s.expires_at,
             s.revoked_at
      FROM family_sessions s
      INNER JOIN family_users u ON u.id = s.user_id
      LEFT JOIN students st ON st.id = u.linked_student_id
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
          account_kind: 'guardian' | 'student';
          linked_student_id: string | null;
          admission_number: string | null;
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
      accountKind: row.account_kind,
      admissionNumber: row.admission_number,
      linkedStudentId: row.linked_student_id,
    };
  }

  async me(actor: FamilyActor): Promise<AuthUser> {
    return {
      id: actor.id,
      email: actor.email,
      displayName: actor.displayName,
      permissions: ['family.children.view'],
      oversightSurfaces: [],
      accountKind: actor.accountKind,
      admissionNumber: actor.admissionNumber,
    };
  }

  hashPasswordForStore(password: string): string {
    return hashPassword(password);
  }

  private toAuthUser(user: FamilyUserRow): AuthUser {
    return {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      permissions: ['family.children.view'],
      oversightSurfaces: [],
      accountKind: user.account_kind,
      admissionNumber: user.admission_number,
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
