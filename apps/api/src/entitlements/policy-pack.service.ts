import { Injectable, Logger } from '@nestjs/common';
import { policyPackFor, type PolicySchoolType } from '@plentywise/contracts';
import { TenantSettingsService } from '../settings/tenant-settings.service';

@Injectable()
export class PolicyPackService {
  private readonly logger = new Logger(PolicyPackService.name);

  constructor(private readonly settings: TenantSettingsService) {}

  async applyToTenant(
    tenantId: string,
    schoolType: PolicySchoolType | string,
    actorId: string | null = null,
  ): Promise<void> {
    const pack = policyPackFor(schoolType);
    await this.upsert(
      tenantId,
      'organization.school_type',
      pack.schoolType,
      'string',
      actorId,
    );
    for (const [key, raw] of Object.entries(pack.features)) {
      const valueType = typeof raw === 'boolean' ? 'boolean' : typeof raw === 'number' ? 'number' : 'string';
      await this.upsert(tenantId, key, raw, valueType, actorId);
    }
    this.logger.log(`Applied ${pack.label} pack to tenant ${tenantId} (settings only; records kept)`);
  }

  private async upsert(
    tenantId: string,
    key: string,
    value: unknown,
    valueType: string,
    actorId: string | null,
  ) {
    try {
      await this.settings.update(tenantId, key, value, actorId, {
        valueType,
        scopeType: 'tenant',
      });
    } catch (err) {
      this.logger.warn(`Skipped pack key ${key}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
