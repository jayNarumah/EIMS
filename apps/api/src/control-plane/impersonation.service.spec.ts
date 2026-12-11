import { ForbiddenException } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { ImpersonationService } from './impersonation.service';

describe('ImpersonationService', () => {
  const controlDb = { getDataSource: jest.fn() };
  const registry = { getTenant: jest.fn() };
  const tenantRuntime = { getDataSource: jest.fn() };
  const audit = { record: jest.fn() };

  it('requires platform.tenants.impersonate', async () => {
    const service = new ImpersonationService(
      controlDb as never,
      registry as never,
      tenantRuntime as never,
      audit as never,
    );
    await expect(
      service.start('tenant', 'actor', [], { reason: 'Support ticket #1' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('denies inactive tenants', async () => {
    registry.getTenant.mockResolvedValue({
      id: 'tenant',
      status: 'suspended',
      slug: 'acme',
      primaryHostname: 'acme.school.plentywise.local',
    });
    const service = new ImpersonationService(
      controlDb as never,
      registry as never,
      tenantRuntime as never,
      audit as never,
    );
    await expect(
      service.start(
        'tenant',
        'actor',
        [{ permission: PermissionKeys.PLATFORM_TENANTS_IMPERSONATE, scopeType: 'institution', scopeId: null }],
        { reason: 'Support ticket #1' },
      ),
    ).rejects.toThrow(/active tenants/i);
  });
});
