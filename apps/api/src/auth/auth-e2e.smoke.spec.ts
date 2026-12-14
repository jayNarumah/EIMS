/**
 * AUTH-E2E smoke slice: MFA login gates for platform + staff auth (mocked data sources).
 */
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { generateTotp, generateTotpSecret } from '../common/totp.util';
import type { PlatformAuditService } from './platform-audit.service';
import { PlatformAuthService } from './platform-auth.service';
import type { ControlDataSourceService } from '../control-plane/control-data-source.service';
import type { RateLimitService } from '../common/rate-limit.service';
import { StaffAuthService } from '../tenant-auth/staff-auth.service';
import type { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

describe('AUTH-E2E smoke (MFA gates)', () => {
  describe('PlatformAuthService', () => {
    it('returns mfaRequired after password when MFA is enabled', async () => {
      const service = createPlatformAuth({
        users: [
          {
            id: 'user-1',
            email: 'owner@pw.local',
            display_name: 'Owner',
            password_hash: '$pbkdf2$10000$aaaaaaaa$bbbbbbbbcccccccc:deadbeef',
            status: 'active',
            mfa_enabled: true,
          },
        ],
        settings: [],
      });
      const authModule = await import('./password.util');
      jest.spyOn(authModule, 'verifyPassword').mockReturnValue(true);

      const result = await service.login('owner@pw.local', 'secret');
      expect(result.mfaRequired).toBe(true);
      expect(result.mfaToken).toEqual(expect.any(String));
      expect(result.accessToken).toBeUndefined();
    });

    it('issues a session after verifyMfa with a valid TOTP code', async () => {
      const secret = generateTotpSecret();
      const service = createPlatformAuth({
        users: [
          {
            id: 'user-1',
            email: 'owner@pw.local',
            display_name: 'Owner',
            password_hash: 'hash',
            status: 'active',
            mfa_enabled: true,
            mfa_secret: secret,
          },
        ],
        settings: [],
      });
      const authModule = await import('./password.util');
      jest.spyOn(authModule, 'verifyPassword').mockReturnValue(true);
      const challenged = await service.login('owner@pw.local', 'secret');
      const code = generateTotp(secret);
      const session = await service.verifyMfa(challenged.mfaToken!, code);
      expect(session.accessToken).toEqual(expect.any(String));
      expect(session.user?.email).toBe('owner@pw.local');
    });

    it('blocks login when platform MFA is required but user is not enrolled', async () => {
      const service = createPlatformAuth({
        users: [
          {
            id: 'user-1',
            email: 'owner@pw.local',
            display_name: 'Owner',
            password_hash: 'hash',
            status: 'active',
            mfa_enabled: false,
          },
        ],
        settings: [{ value_json: true }],
      });
      const authModule = await import('./password.util');
      jest.spyOn(authModule, 'verifyPassword').mockReturnValue(true);
      await expect(service.login('owner@pw.local', 'secret')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('invokes Redis-backed rate limit on platform login', async () => {
      const { service, rateLimit } = createPlatformAuthDetailed({
        users: [
          {
            id: 'user-1',
            email: 'owner@pw.local',
            display_name: 'Owner',
            password_hash: 'hash',
            status: 'active',
            mfa_enabled: false,
          },
        ],
        settings: [],
      });
      const authModule = await import('./password.util');
      jest.spyOn(authModule, 'verifyPassword').mockReturnValue(true);
      await service.login('owner@pw.local', 'secret', { ip: '127.0.0.1' });
      expect(rateLimit.assertWithinLimit).toHaveBeenCalled();
    });

    it('rejects invalid platform passwords', async () => {
      const service = createPlatformAuth({
        users: [
          {
            id: 'user-1',
            email: 'owner@pw.local',
            display_name: 'Owner',
            password_hash: 'hash',
            status: 'active',
            mfa_enabled: false,
          },
        ],
        settings: [],
      });
      const authModule = await import('./password.util');
      jest.spyOn(authModule, 'verifyPassword').mockReturnValue(false);
      await expect(service.login('owner@pw.local', 'wrong')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('StaffAuthService', () => {
    it('returns mfaRequired when staff MFA is enabled', async () => {
      const service = createStaffAuth({
        users: [
          {
            id: 'staff-1',
            email: 'teacher@school.local',
            display_name: 'Teacher',
            password_hash: 'hash',
            status: 'active',
            mfa_enabled: true,
          },
        ],
      });
      const authModule = await import('./password.util');
      jest.spyOn(authModule, 'verifyPassword').mockReturnValue(true);
      const result = await service.login('tenant-1', 'teacher@school.local', 'secret');
      expect(result.mfaRequired).toBe(true);
      expect(result.mfaToken).toEqual(expect.any(String));
    });

    it('rejects verifyMfa with invalid code', async () => {
      const secret = generateTotpSecret();
      const service = createStaffAuth({
        users: [
          {
            id: 'staff-1',
            email: 'teacher@school.local',
            display_name: 'Teacher',
            password_hash: 'hash',
            status: 'active',
            mfa_enabled: true,
            mfa_secret: secret,
          },
        ],
      });
      const authModule = await import('./password.util');
      jest.spyOn(authModule, 'verifyPassword').mockReturnValue(true);
      const challenged = await service.login('tenant-1', 'teacher@school.local', 'secret');
      await expect(
        service.verifyMfa('tenant-1', challenged.mfaToken!, '000000'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});

function createPlatformAuthDetailed(input: {
  users: Array<Record<string, unknown>>;
  settings: Array<{ value_json: unknown }>;
}) {
  const ds = {
    query: jest.fn(async (sql: string) => {
      const text = sql.replace(/\s+/g, ' ');
      if (text.includes('FROM platform_users')) {
        if (text.includes('lower(email)')) {
          return input.users;
        }
        return input.users;
      }
      if (text.includes('FROM platform_settings')) {
        return input.settings;
      }
      if (text.includes('INSERT INTO platform_sessions')) {
        return [{ id: 'sess-1' }];
      }
      if (text.includes('platform_user_roles')) {
        return [];
      }
      if (text.includes('oversight_organisations')) {
        return [];
      }
      return [];
    }),
  };
  const controlDb = { getDataSource: async () => ds } as unknown as ControlDataSourceService;
  const audit = { record: jest.fn() } as unknown as PlatformAuditService;
  const rateLimit = {
    assertWithinLimit: jest.fn().mockResolvedValue(undefined),
  } as unknown as RateLimitService;
  const service = new PlatformAuthService(controlDb, audit, rateLimit);
  return { service, rateLimit };
}

function createPlatformAuth(input: {
  users: Array<Record<string, unknown>>;
  settings: Array<{ value_json: unknown }>;
}) {
  return createPlatformAuthDetailed(input).service;
}

function createStaffAuth(input: { users: Array<Record<string, unknown>> }) {
  const ds = {
    query: jest.fn(async (sql: string) => {
      const text = sql.replace(/\s+/g, ' ');
      if (text.includes('FROM staff_users')) {
        return input.users;
      }
      if (text.includes('INSERT INTO staff_sessions')) {
        return [{ id: 'staff-sess-1' }];
      }
      if (text.includes('staff_user_roles')) {
        return [];
      }
      return [];
    }),
  };
  const tenantRuntime = {
    getDataSource: async () => ds,
  } as unknown as TenantRuntimeService;
  const rateLimit = {
    assertWithinLimit: jest.fn().mockResolvedValue(undefined),
  } as unknown as RateLimitService;
  return new StaffAuthService(tenantRuntime, rateLimit);
}