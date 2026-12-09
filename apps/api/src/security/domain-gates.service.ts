import { ForbiddenException, Injectable } from '@nestjs/common';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

/**
 * Central gates for optional domains and payout boundaries (INV-07, INV-12).
 */
@Injectable()
export class DomainGatesService {
  constructor(
    private readonly entitlements: EntitlementService,
    private readonly tenantRuntime: TenantRuntimeService,
  ) {}

  async assertIslamiyyahEnabled(tenantId: string): Promise<void> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.islamiyyah');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT value_json
      FROM settings
      WHERE key = 'modules.islamiyyah.enabled' AND scope_type = 'tenant' AND is_active
      ORDER BY updated_at DESC
      LIMIT 1
      `,
    );
    const enabled = rows[0]?.value_json === true || rows[0]?.value_json === 'true';
    if (!enabled) {
      throw new ForbiddenException('Islamiyyah module is disabled for this tenant');
    }
  }

  denyUnbackedPayout(): never {
    throw new ForbiddenException(
      'Payout execution requires an approved payroll run and a real payment provider (INV-12)',
    );
  }
}
