import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  PermissionKeys,
  hasPermissionGrant,
  type GrantTuple,
} from '@plentywise/authz';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

/**
 * INTG-01: configurable EMIS aggregate export.
 * Honest fail when adapter/settings disabled. Never dumps pupil PII.
 */
@Injectable()
export class EmisService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
  ) {}

  async exportAggregates(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    format: 'json' | 'csv' = 'json',
  ) {
    if (!hasPermissionGrant(grants, PermissionKeys.INTEGRATIONS_EMIS_EXPORT)) {
      throw new ForbiddenException('EMIS export permission required');
    }
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.reporting');

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const enabledRows = await ds.query(
      `
      SELECT value_json FROM settings
      WHERE key = 'integrations.emis.enabled'
        AND is_active = TRUE
        AND scope_type = 'tenant'
      LIMIT 1
      `,
    );
    const enabled = enabledRows[0]?.value_json === true || enabledRows[0]?.value_json === 'true';
    if (!enabled) {
      throw new ServiceUnavailableException(
        'EMIS export is disabled for this school. Enable integrations.emis.enabled in Settings when an adapter is configured.',
      );
    }

    const adapterRows = await ds.query(
      `
      SELECT value_json FROM settings
      WHERE key = 'integrations.emis.adapter'
        AND is_active = TRUE
        AND scope_type = 'tenant'
      LIMIT 1
      `,
    );
    const adapter = String(adapterRows[0]?.value_json ?? 'csv_local').replace(/^"|"$/g, '');

    const [students, staff, attendance, fees] = await Promise.all([
      ds.query(
        `SELECT COUNT(*)::int AS count FROM students WHERE status = 'active'`,
      ),
      ds.query(
        `SELECT COUNT(*)::int AS count FROM staff_users WHERE status = 'active'`,
      ),
      ds.query(
        `
        SELECT
          COUNT(*) FILTER (WHERE event_type = 'check_in')::int AS check_ins,
          COUNT(*) FILTER (WHERE event_type = 'check_out')::int AS check_outs
        FROM attendance_events
        WHERE occurred_at::date >= (CURRENT_DATE - INTERVAL '30 days')
        `,
      ).catch(() => [{ check_ins: 0, check_outs: 0 }]),
      ds.query(
        `
        SELECT
          COALESCE(SUM(amount_minor), 0)::bigint AS invoiced_minor,
          COALESCE(SUM(CASE WHEN status = 'paid' THEN amount_minor ELSE 0 END), 0)::bigint AS collected_minor
        FROM fee_invoices
        `,
      ).catch(() => [{ invoiced_minor: 0, collected_minor: 0 }]),
    ]);

    const payload = {
      adapter,
      generatedAt: new Date().toISOString(),
      tenantId,
      aggregates: {
        activeStudents: Number(students[0]?.count ?? 0),
        activeStaff: Number(staff[0]?.count ?? 0),
        attendanceCheckIns30d: Number(attendance[0]?.check_ins ?? 0),
        attendanceCheckOuts30d: Number(attendance[0]?.check_outs ?? 0),
        feeInvoicedMinor: Number(fees[0]?.invoiced_minor ?? 0),
        feeCollectedMinor: Number(fees[0]?.collected_minor ?? 0),
      },
      note: 'Aggregate-only EMIS payload — no pupil names or guardian contacts.',
    };

    await this.audit.record({
      tenantId,
      actorId,
      action: 'integrations.emis.export',
      resource: `adapter:${adapter}`,
      payload: { format, aggregates: payload.aggregates },
    });

    if (format === 'csv') {
      const lines = [
        'metric,value',
        ...Object.entries(payload.aggregates).map(([key, value]) => `${key},${value}`),
      ];
      return {
        contentType: 'text/csv; charset=utf-8',
        filename: `emis-aggregates-${payload.generatedAt.slice(0, 10)}.csv`,
        body: lines.join('\n'),
      };
    }

    return payload;
  }
}
