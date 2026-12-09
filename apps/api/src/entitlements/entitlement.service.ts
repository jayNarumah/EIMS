import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { TenantEntitlements } from '@plentywise/contracts';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';

@Injectable()
export class EntitlementService {
  constructor(private readonly controlDb: ControlDataSourceService) {}

  async resolve(tenantId: string): Promise<TenantEntitlements> {
    const ds = await this.controlDb.getDataSource();
    const tenants: Array<{ id: string; plan_code: string | null }> = await ds.query(
      `SELECT id, plan_code FROM tenants WHERE id = $1`,
      [tenantId],
    );
    const tenant = tenants[0];
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    const planCode = tenant.plan_code ?? 'starter';

    const subs: Array<{ status: string }> = await ds.query(
      `
      SELECT status
      FROM subscriptions
      WHERE tenant_id = $1
      ORDER BY created_at DESC
      LIMIT 1
      `,
      [tenantId],
    );
    const subscriptionStatus = subs[0]?.status ?? 'pending';

    const rows: Array<{ feature_key: string; limit_value: number | null }> = await ds.query(
      `
      SELECT pe.feature_key, pe.limit_value
      FROM plans p
      INNER JOIN plan_entitlements pe ON pe.plan_id = p.id
      WHERE p.code = $1
      `,
      [planCode],
    );

    const modules: Record<string, boolean> = {};
    const limits: Record<string, number | null> = {};
    for (const row of rows) {
      if (row.feature_key.startsWith('modules.')) {
        modules[row.feature_key] = true;
      } else if (row.feature_key.startsWith('limits.')) {
        limits[row.feature_key] = row.limit_value;
      }
    }
    if (!Object.keys(modules).length) {
      modules['modules.core'] = true;
    }

    return {
      tenantId,
      planCode,
      subscriptionStatus,
      modules,
      limits,
    };
  }

  async assertModuleEnabled(tenantId: string, moduleKey: string): Promise<void> {
    const entitlements = await this.resolve(tenantId);
    if (this.isSubscriptionBlocked(entitlements.subscriptionStatus)) {
      throw new ForbiddenException(`Subscription inactive: ${entitlements.subscriptionStatus}`);
    }
    if (!entitlements.modules[moduleKey]) {
      throw new ForbiddenException(`Module not entitled: ${moduleKey}`);
    }
  }

  async assertWithinLimit(
    tenantId: string,
    limitKey: string,
    currentCount: number,
    increment = 1,
  ): Promise<void> {
    const entitlements = await this.resolve(tenantId);
    if (this.isSubscriptionBlocked(entitlements.subscriptionStatus)) {
      throw new ForbiddenException(`Subscription inactive: ${entitlements.subscriptionStatus}`);
    }
    const limit = entitlements.limits[limitKey];
    if (limit == null) {
      return;
    }
    if (currentCount + increment > limit) {
      throw new ForbiddenException(
        `Plan limit exceeded for ${limitKey}: ${currentCount + increment} > ${limit}`,
      );
    }
  }

  private isSubscriptionBlocked(status: string): boolean {
    return status === 'suspended' || status === 'cancelled' || status === 'expired';
  }
}
