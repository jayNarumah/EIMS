import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { TenantEntitlements } from '@plentywise/contracts';
import {
  FEATURE_TO_PLAN_MODULE,
  OPTIONAL_PLAN_MODULES,
  PolicyFeatureKeys,
  isTruthySetting,
  policyPackFor,
} from '@plentywise/contracts';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import { CacheKeys, CacheService, CacheTtlMs } from '../redis/cache.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

@Injectable()
export class EntitlementService {
  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly cache: CacheService,
    @Optional() private readonly tenantRuntime?: TenantRuntimeService,
  ) {}

  async resolve(tenantId: string): Promise<TenantEntitlements> {
    return this.cache.getOrSet(CacheKeys.entitlements(tenantId), CacheTtlMs.entitlements, () =>
      this.resolveUncached(tenantId),
    );
  }

  private async resolveUncached(tenantId: string): Promise<TenantEntitlements> {
    const ds = await this.controlDb.getDataSource();
    const tenants: Array<{ id: string; plan_code: string | null; school_type: string | null }> =
      await ds.query(`SELECT id, plan_code, school_type FROM tenants WHERE id = $1`, [tenantId]);
    const tenant = tenants[0];
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    const planCode = tenant.plan_code ?? 'starter';
    const pack = policyPackFor(tenant.school_type);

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

    const overlays = await this.loadSettingOverlays(tenantId);
    const features: Record<string, boolean | number | string> = { ...pack.features };
    for (const [key, value] of Object.entries(overlays)) {
      features[key] = value;
    }

    for (const moduleKey of OPTIONAL_PLAN_MODULES) {
      if (!modules[moduleKey]) {
        continue;
      }
      const featureKey = Object.entries(FEATURE_TO_PLAN_MODULE).find(([, plan]) => plan === moduleKey)?.[0];
      if (!featureKey) {
        continue;
      }
      const flag = features[featureKey];
      if (flag === false || flag === 'false') {
        modules[moduleKey] = false;
      }
    }

    return {
      tenantId,
      planCode,
      subscriptionStatus,
      schoolType: pack.schoolType,
      packLabel: pack.label,
      modules,
      features,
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

  async assertFeatureEnabled(tenantId: string, featureKey: string): Promise<void> {
    const entitlements = await this.resolve(tenantId);
    if (this.isSubscriptionBlocked(entitlements.subscriptionStatus)) {
      throw new ForbiddenException(`Subscription inactive: ${entitlements.subscriptionStatus}`);
    }
    const planModule = FEATURE_TO_PLAN_MODULE[featureKey];
    if (planModule && !entitlements.modules[planModule]) {
      throw new ForbiddenException(`Module not entitled: ${planModule}`);
    }
    if (!isTruthySetting(entitlements.features[featureKey])) {
      throw new ForbiddenException(`Not enabled for this institution: ${featureKey}`);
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

  private async loadSettingOverlays(tenantId: string): Promise<Record<string, boolean | number | string>> {
    if (!this.tenantRuntime) {
      return {};
    }
    try {
      const ds = await this.tenantRuntime.getDataSource(tenantId);
      const rows: Array<{ key: string; value_json: unknown }> = await ds.query(
        `
        SELECT key, value_json
        FROM settings
        WHERE scope_type = 'tenant'
          AND is_active
          AND (
            key LIKE 'modules.%'
            OR key = $1
            OR key = $2
            OR key = $3
          )
        `,
        [PolicyFeatureKeys.tvet, PolicyFeatureKeys.inspectionCadence, PolicyFeatureKeys.feeDisclosure],
      );
      const out: Record<string, boolean | number | string> = {};
      for (const row of rows) {
        const value = this.normalizeJson(row.value_json);
        if (value !== undefined) {
          out[row.key] = value;
        }
      }
      return out;
    } catch {
      return {};
    }
  }

  private normalizeJson(value: unknown): boolean | number | string | undefined {
    if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
      return value;
    }
    if (value === 'true') {
      return true;
    }
    if (value === 'false') {
      return false;
    }
    return undefined;
  }

  private isSubscriptionBlocked(status: string): boolean {
    return status === 'suspended' || status === 'cancelled' || status === 'expired';
  }
}
