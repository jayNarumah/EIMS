import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { TenantLifecycleAction, TenantSummary } from '@plentywise/contracts';
import { PlatformAuditService } from '../auth/platform-audit.service';
import { CacheService } from '../redis/cache.service';
import { ControlDataSourceService } from './control-data-source.service';
import { LandlordRegistryService } from './landlord-registry.service';

const TRANSITIONS: Record<TenantLifecycleAction, { from: string[]; to: string }> = {
  suspend: { from: ['active'], to: 'suspended' },
  restore: { from: ['suspended'], to: 'active' },
  archive: { from: ['suspended', 'failed'], to: 'archived' },
};

@Injectable()
export class TenantLifecycleService {
  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly registry: LandlordRegistryService,
    private readonly audit: PlatformAuditService,
    private readonly cache: CacheService,
  ) {}

  async transition(
    tenantId: string,
    action: TenantLifecycleAction,
    actorId: string,
    reason?: string,
  ): Promise<TenantSummary> {
    const rule = TRANSITIONS[action];
    const ds = await this.controlDb.getDataSource();
    const rows: Array<{ id: string; status: string }> = await ds.query(
      `SELECT id, status FROM tenants WHERE id = $1`,
      [tenantId],
    );
    const tenant = rows[0];
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    if (!rule.from.includes(tenant.status)) {
      throw new BadRequestException(
        `Cannot ${action} tenant in status '${tenant.status}'. Allowed from: ${rule.from.join(', ')}`,
      );
    }

    await ds.query(
      `UPDATE tenants SET status = $2, updated_at = NOW() WHERE id = $1`,
      [tenantId, rule.to],
    );

    await this.audit.record({
      actorId,
      action: `platform.tenants.${action}`,
      resourceType: 'tenant',
      resourceId: tenantId,
      payload: { from: tenant.status, to: rule.to, reason: reason ?? null },
    });

    await this.cache.invalidateTenant(tenantId);

    const summary = await this.registry.getTenant(tenantId);
    if (!summary) {
      throw new NotFoundException('Tenant not found after transition');
    }
    return summary;
  }
}
