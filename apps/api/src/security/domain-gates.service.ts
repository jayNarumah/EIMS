import { ForbiddenException, Injectable, NotImplementedException } from '@nestjs/common';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

/**
 * Central gates for optional / not-yet-shipped domains (INV-07, INV-09, INV-10).
 * Call sites must deny rather than silently succeed.
 */
@Injectable()
export class DomainGatesService {
  constructor(
    private readonly entitlements: EntitlementService,
    private readonly tenantRuntime: TenantRuntimeService,
  ) {}

  async assertIslamiyyahEnabled(tenantId: string): Promise<void> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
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

  denyExamApis(): never {
    throw new NotImplementedException(
      'Exam APIs are not enabled; server-authoritative timers and answer isolation are required (INV-09)',
    );
  }

  denyOfflineSync(): never {
    throw new NotImplementedException(
      'Offline sync is not enabled; sync must re-validate authz and reject irreversible finance offline (INV-10)',
    );
  }

  denyUnbackedPayout(): never {
    throw new ForbiddenException(
      'Payout execution requires an approved payroll run and a real payment provider (INV-12)',
    );
  }
}
