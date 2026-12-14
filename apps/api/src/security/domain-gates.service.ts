import { ForbiddenException, Injectable } from '@nestjs/common';
import { PolicyFeatureKeys } from '@plentywise/contracts';
import { EntitlementService } from '../entitlements/entitlement.service';

/**
 * Central gates for optional domains and payout boundaries (INV-07, INV-12, TYP-01).
 */
@Injectable()
export class DomainGatesService {
  constructor(private readonly entitlements: EntitlementService) {}

  async assertIslamiyyahEnabled(tenantId: string): Promise<void> {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.islamiyyah);
  }

  async assertTvetEnabled(tenantId: string): Promise<void> {
    await this.entitlements.assertFeatureEnabled(tenantId, PolicyFeatureKeys.tvet);
  }

  async assertCampusFeature(
    tenantId: string,
    feature:
      | typeof PolicyFeatureKeys.hostel
      | typeof PolicyFeatureKeys.clinic
      | typeof PolicyFeatureKeys.library
      | typeof PolicyFeatureKeys.procurement
      | typeof PolicyFeatureKeys.website,
  ): Promise<void> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    await this.entitlements.assertFeatureEnabled(tenantId, feature);
  }

  denyUnbackedPayout(): never {
    throw new ForbiddenException(
      'Payout execution requires an approved payroll run and a real payment provider (INV-12)',
    );
  }
}
