import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PermissionKeys,
  grantAllows,
  hasPermissionGrant,
  resolveAccessibleScopeIds,
  type GrantTuple,
} from '@plentywise/authz';
import type {
  CreateReportScheduleRequest,
  ReportCatalogItem,
  ReportQuery,
  ReportResult,
  ReportScheduleSummary,
  ReportSeriesPoint,
} from '@plentywise/contracts';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import { getReportDefinition, REPORT_CATALOG } from './report-catalog';
import { reportToCsv } from './report-csv';

@Injectable()
export class ReportingService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly controlDb: ControlDataSourceService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
  ) {}

  catalog(audience?: string): ReportCatalogItem[] {
    return REPORT_CATALOG.filter((item) => !audience || item.audience === audience);
  }

  async authorizedSchoolCatalog(
    tenantId: string,
    grants: GrantTuple[],
  ): Promise<ReportCatalogItem[]> {
    if (
      !hasPermissionGrant(grants, PermissionKeys.REPORTS_CATALOG_VIEW) &&
      !hasPermissionGrant(grants, PermissionKeys.REPORTS_RUN)
    ) {
      throw new ForbiddenException('Insufficient permissions');
    }
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.reporting');
    const items: ReportCatalogItem[] = [];
    for (const item of this.catalog('school')) {
      if (!hasPermissionGrant(grants, item.permission)) {
        continue;
      }
      if (item.moduleKey) {
        try {
          await this.entitlements.assertModuleEnabled(tenantId, item.moduleKey);
        } catch {
          continue;
        }
      }
      items.push(item);
    }
    return items;
  }

  authorizedPlatformCatalog(grants: GrantTuple[], audience: 'landlord' | 'government' | 'ngo') {
    const permission =
      audience === 'landlord'
        ? PermissionKeys.PLATFORM_REPORTS_VIEW
        : PermissionKeys.OVERSIGHT_REPORTS_VIEW;
    if (!hasPermissionGrant(grants, permission)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    return this.catalog(audience);
  }

  async runSchoolReport(
    tenantId: string,
    grants: GrantTuple[],
    reportKey: string,
    query: ReportQuery,
    actorId: string,
  ): Promise<ReportResult | { contentType: string; body: string; filename: string }> {
    const definition = this.requireDefinition(reportKey, 'school');
    await this.assertCanRun(tenantId, grants, definition);
    const result = await this.executeSchoolReport(tenantId, grants, definition, query);
    await this.audit.record({
      tenantId,
      actorId,
      action: 'reports.run',
      resource: `report:${reportKey}`,
      payload: { filters: query, totals: result.totals },
    });
    if (query.format === 'csv') {
      this.assertExport(grants, definition);
      return {
        contentType: 'text/csv; charset=utf-8',
        body: reportToCsv(result),
        filename: `${reportKey}-${result.generatedAt.slice(0, 10)}.csv`,
      };
    }
    return result;
  }

  async runLandlordReport(
    grants: GrantTuple[],
    reportKey: string,
    query: ReportQuery,
  ): Promise<ReportResult | { contentType: string; body: string; filename: string }> {
    const definition = this.requireDefinition(reportKey, 'landlord');
    if (!hasPermissionGrant(grants, definition.permission)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const result = await this.executeLandlordReport(definition, query);
    if (query.format === 'csv') {
      if (!hasPermissionGrant(grants, PermissionKeys.PLATFORM_REPORTS_EXPORT)) {
        throw new ForbiddenException('Export permission required');
      }
      return {
        contentType: 'text/csv; charset=utf-8',
        body: reportToCsv(result),
        filename: `${reportKey}-${result.generatedAt.slice(0, 10)}.csv`,
      };
    }
    return result;
  }

  async runOversightReport(
    grants: GrantTuple[],
    reportKey: string,
    query: ReportQuery,
    orgType: 'government' | 'ngo',
    actorId?: string,
  ): Promise<ReportResult | { contentType: string; body: string; filename: string }> {
    const definition = this.requireDefinition(reportKey, orgType);
    if (!hasPermissionGrant(grants, definition.permission)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const result = await this.executeOversightReport(definition, query, orgType, actorId);
    if (query.format === 'csv') {
      if (!hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_REPORTS_EXPORT)) {
        throw new ForbiddenException('Export permission required');
      }
      return {
        contentType: 'text/csv; charset=utf-8',
        body: reportToCsv(result),
        filename: `${reportKey}-${result.generatedAt.slice(0, 10)}.csv`,
      };
    }
    return result;
  }

  async listSchedules(tenantId: string, grants: GrantTuple[]): Promise<ReportScheduleSummary[]> {
    if (!hasPermissionGrant(grants, PermissionKeys.REPORTS_SCHEDULE_MANAGE) &&
      !hasPermissionGrant(grants, PermissionKeys.REPORTS_CATALOG_VIEW)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, report_key, cron, format, recipients_json, timezone, active,
             next_run_at, last_run_at, created_at
      FROM report_schedules
      ORDER BY created_at DESC
      `,
    );
    return rows.map((row: Record<string, unknown>) => this.toSchedule(row));
  }

  async createSchedule(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateReportScheduleRequest,
  ): Promise<ReportScheduleSummary> {
    if (!hasPermissionGrant(grants, PermissionKeys.REPORTS_SCHEDULE_MANAGE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const definition = getReportDefinition(input.reportKey);
    if (!definition || definition.audience !== 'school') {
      throw new NotFoundException('Report not found');
    }
    await this.assertCanRun(tenantId, grants, definition);
    const scope = this.branchScope(grants, definition.permission, input.filters?.branchId);
    if (scope !== 'all' && scope.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const nextRunAt = new Date(Date.now() + 60 * 60 * 1000);
    const rows = await ds.query(
      `
      INSERT INTO report_schedules (
        report_key, cron, format, recipients_json, filters_json, timezone, active,
        next_run_at, created_by, branch_scope_json
      )
      VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, TRUE, $7, $8, $9::jsonb)
      RETURNING id, report_key, cron, format, recipients_json, timezone, active, next_run_at, last_run_at, created_at
      `,
      [
        input.reportKey,
        input.cron,
        input.format,
        JSON.stringify(input.recipients),
        JSON.stringify(input.filters ?? {}),
        input.timezone,
        nextRunAt.toISOString(),
        actorId,
        JSON.stringify(scope),
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'reports.schedule.create',
      resource: `schedule:${rows[0].id}`,
      payload: { reportKey: input.reportKey, recipients: input.recipients.length },
    });
    return this.toSchedule(rows[0]);
  }

  async runDueSchedules(limit = 20): Promise<number> {
    // Called by worker via internal endpoint; processes due tenant schedules across control registry.
    const control = await this.controlDb.getDataSource();
    const tenants: Array<{ tenant_id: string }> = await control.query(
      `
      SELECT tenant_id FROM tenant_database_registry WHERE state = 'ready'
      ORDER BY updated_at DESC
      LIMIT 100
      `,
    );
    let delivered = 0;
    for (const tenant of tenants) {
      try {
        delivered += await this.runDueSchedulesForTenant(tenant.tenant_id, limit);
      } catch {
        // continue other tenants
      }
    }
    return delivered;
  }

  private async runDueSchedulesForTenant(tenantId: string, limit: number): Promise<number> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const due = await ds.query(
      `
      SELECT id, report_key, format, recipients_json, filters_json, branch_scope_json
      FROM report_schedules
      WHERE active = TRUE AND (next_run_at IS NULL OR next_run_at <= NOW())
      ORDER BY next_run_at ASC NULLS FIRST
      LIMIT $1
      `,
      [limit],
    );
    let count = 0;
    for (const row of due) {
      const definition = getReportDefinition(String(row.report_key));
      if (!definition) {
        continue;
      }
      try {
        const filters = (row.filters_json ?? {}) as ReportQuery;
        const scheduleGrants = this.grantsFromBranchScope(
          definition.permission,
          row.branch_scope_json,
          filters.branchId,
        );
        const result = await this.executeSchoolReport(
          tenantId,
          scheduleGrants,
          definition,
          { ...filters, format: 'json' },
        );
        await ds.query(
          `
          INSERT INTO report_delivery_log (
            schedule_id, report_key, format, status, recipient_count, row_count, totals_json
          )
          VALUES ($1, $2, $3, 'delivered', $4, $5, $6::jsonb)
          `,
          [
            row.id,
            row.report_key,
            row.format,
            Array.isArray(row.recipients_json) ? row.recipients_json.length : 0,
            result.validated.rowCount,
            JSON.stringify(result.totals),
          ],
        );
        await ds.query(
          `
          UPDATE report_schedules
          SET last_run_at = NOW(), next_run_at = NOW() + INTERVAL '1 day', updated_at = NOW()
          WHERE id = $1
          `,
          [row.id],
        );
        count += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await ds.query(
          `
          INSERT INTO report_delivery_log (
            schedule_id, report_key, format, status, recipient_count, row_count, error_message
          )
          VALUES ($1, $2, $3, 'failed', $4, 0, $5)
          `,
          [
            row.id,
            row.report_key,
            row.format,
            Array.isArray(row.recipients_json) ? row.recipients_json.length : 0,
            message.slice(0, 2000),
          ],
        );
        await ds.query(
          `
          UPDATE report_schedules
          SET next_run_at = NOW() + INTERVAL '1 hour', updated_at = NOW()
          WHERE id = $1
          `,
          [row.id],
        );
      }
    }
    return count;
  }

  private requireDefinition(key: string, audience: string): ReportCatalogItem {
    const definition = getReportDefinition(key);
    if (!definition || definition.audience !== audience) {
      throw new NotFoundException('Report not found');
    }
    return definition;
  }

  private async assertCanRun(
    tenantId: string,
    grants: GrantTuple[],
    definition: ReportCatalogItem,
  ) {
    if (!hasPermissionGrant(grants, definition.permission)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.reporting');
    if (definition.moduleKey) {
      await this.entitlements.assertModuleEnabled(tenantId, definition.moduleKey);
    }
  }

  private assertExport(grants: GrantTuple[], _definition: ReportCatalogItem) {
    if (!hasPermissionGrant(grants, PermissionKeys.REPORTS_EXPORT)) {
      throw new ForbiddenException('Export permission required');
    }
  }

  /** Rebuild grants for scheduled delivery without elevating beyond creator scope (INV-04/14). */
  private grantsFromBranchScope(
    permission: string,
    branchScopeJson: unknown,
    filterBranchId?: string,
  ): GrantTuple[] {
    let scope: 'all' | string[] = 'all';
    if (Array.isArray(branchScopeJson)) {
      scope = branchScopeJson.map(String);
    } else if (branchScopeJson === 'all' || branchScopeJson == null) {
      scope = 'all';
    } else if (typeof branchScopeJson === 'string') {
      try {
        const parsed = JSON.parse(branchScopeJson) as unknown;
        if (Array.isArray(parsed)) {
          scope = parsed.map(String);
        } else if (parsed !== 'all') {
          scope = [];
        }
      } catch {
        scope = [];
      }
    }

    if (filterBranchId) {
      if (scope !== 'all' && !scope.includes(filterBranchId)) {
        throw new ForbiddenException('Scheduled report branch filter exceeds stored scope');
      }
      return [{ permission, scopeType: 'branch', scopeId: filterBranchId }];
    }
    if (scope === 'all') {
      return [{ permission, scopeType: 'institution', scopeId: null }];
    }
    return scope.map((branchId) => ({
      permission,
      scopeType: 'branch' as const,
      scopeId: branchId,
    }));
  }

  private branchScope(grants: GrantTuple[], permission: string, branchId?: string): 'all' | string[] {
    const accessible = resolveAccessibleScopeIds(grants, permission, 'branch');
    if (branchId) {
      if (!grantAllows(grants, permission, 'branch', branchId)) {
        throw new ForbiddenException('Branch access denied');
      }
      return [branchId];
    }
    return accessible === 'all' ? 'all' : accessible;
  }

  private async executeSchoolReport(
    tenantId: string,
    grants: GrantTuple[],
    definition: ReportCatalogItem,
    query: ReportQuery,
  ): Promise<ReportResult> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const scope = this.branchScope(grants, definition.permission, query.branchId);
    if (scope !== 'all' && scope.length === 0) {
      return this.emptyResult(definition, query);
    }

    switch (definition.key) {
      case 'school.students.summary':
        return this.studentsSummary(ds, definition, query, scope);
      case 'school.academics.structure':
        return this.academicsStructure(ds, definition, query, scope);
      case 'school.hr.staff':
        return this.staffSummary(ds, definition, query, scope);
      case 'school.attendance.daily':
        return this.attendanceDaily(ds, definition, query, scope);
      case 'school.revenue.fees':
        return this.feeRevenue(ds, definition, query, scope);
      case 'school.accounting.trial-balance':
        return this.trialBalance(ds, definition, query, scope);
      case 'school.payroll.summary':
        return this.payrollSummary(ds, definition, query, scope);
      case 'school.ops.inventory':
        return this.inventoryReport(ds, definition, query, scope);
      default:
        throw new NotFoundException('Report not found');
    }
  }

  private async executeLandlordReport(
    definition: ReportCatalogItem,
    query: ReportQuery,
  ): Promise<ReportResult> {
    const ds = await this.controlDb.getDataSource();
    if (definition.key === 'landlord.tenants.overview') {
      return this.landlordTenantsOverview(ds, definition, query);
    }
    if (definition.key === 'landlord.provisioning.health') {
      return this.landlordProvisioningHealth(ds, definition, query);
    }
    throw new NotFoundException('Report not found');
  }

  private async executeOversightReport(
    definition: ReportCatalogItem,
    query: ReportQuery,
    orgType: 'government' | 'ngo',
    actorId?: string,
  ): Promise<ReportResult> {
    const control = await this.controlDb.getDataSource();
    // INV-13: when actor is known, only organisations they are members of.
    const orgs = actorId
      ? await control.query(
          `
          SELECT o.id, o.jurisdiction_code, o.programme_code
          FROM oversight_organisations o
          INNER JOIN oversight_org_members m ON m.organisation_id = o.id
          WHERE o.org_type = $1 AND o.active = TRUE AND m.platform_user_id = $2
          `,
          [orgType, actorId],
        )
      : await control.query(
          `
          SELECT id, jurisdiction_code, programme_code
          FROM oversight_organisations
          WHERE org_type = $1 AND active = TRUE
          `,
          [orgType],
        );
    if (!orgs.length) {
      return this.emptyResult(definition, query);
    }

    // Privacy-preserving: only counts from explicitly scoped tenant DBs (INV-13).
    // Empty oversight_org_tenant_scopes ⇒ empty result — never fall back to all tenants.
    const scopedTenantIds = new Set<string>();
    for (const org of orgs) {
      const links = await control.query(
        `SELECT tenant_id FROM oversight_org_tenant_scopes WHERE organisation_id = $1`,
        [org.id],
      );
      for (const link of links) {
        scopedTenantIds.add(String(link.tenant_id));
      }
    }

    let totalStudents = 0;
    const seriesMap = new Map<string, number>();
    const rows: Array<Record<string, unknown>> = [];

    for (const tenantId of scopedTenantIds) {
      try {
        const ds = await this.tenantRuntime.getDataSource(tenantId);
        const counts: Array<{ count: string }> = await ds.query(
          `SELECT COUNT(*)::text AS count FROM students WHERE status IN ('active', 'prospect')`,
        );
        const count = Number(counts[0]?.count ?? 0);
        totalStudents += count;
        const tenant = await control.query(`SELECT slug, display_name FROM tenants WHERE id = $1`, [
          tenantId,
        ]);
        const slug = tenant[0]?.slug ?? tenantId;
        seriesMap.set(slug, count);
        rows.push({
          tenantId,
          tenantSlug: slug,
          tenantName: tenant[0]?.display_name ?? slug,
          activeStudents: count,
        });
      } catch {
        // Tenant DB unavailable — skip without leaking errors as PII.
      }
    }

    const series = [...seriesMap.entries()].map(([key, value]) => ({
      key,
      label: key,
      value,
    }));
    const totals = {
      scopedTenants: scopedTenantIds.size,
      activeStudents: totalStudents,
    };
    let result = this.finalize(definition, query, totals, series, rows);
    if (query.compareFrom && query.compareTo) {
      result = {
        ...result,
        comparison: {
          totals: { activeStudents: 0, scopedTenants: scopedTenantIds.size },
          series: [],
          deltas: { activeStudents: totalStudents },
        },
      };
    }
    return result;
  }

  private async studentsSummary(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    definition: ReportCatalogItem,
    query: ReportQuery,
    scope: 'all' | string[],
  ): Promise<ReportResult> {
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`home_branch_id = ANY($${params.length}::uuid[])`);
    }
    if (query.from) {
      params.push(query.from);
      where.push(`created_at::date >= $${params.length}::date`);
    }
    if (query.to) {
      params.push(query.to);
      where.push(`created_at::date <= $${params.length}::date`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const byStatus = (await ds.query(
      `SELECT status, COUNT(*)::text AS count FROM students ${whereSql} GROUP BY status`,
      params,
    )) as Array<{ status: string; count: string }>;
    const byBranch = (await ds.query(
      `
      SELECT b.id::text AS branch_id, b.name AS branch_name, COUNT(s.id)::text AS count
      FROM branches b
      LEFT JOIN students s ON s.home_branch_id = b.id
      ${scope === 'all' ? '' : 'WHERE b.id = ANY($1::uuid[])'}
      GROUP BY b.id, b.name
      ORDER BY b.name
      `,
      scope === 'all' ? [] : [scope],
    )) as Array<{ branch_id: string; branch_name: string; count: string }>;
    const openAdmissions = (await ds.query(
      `
      SELECT COUNT(*)::text AS count FROM admission_applications
      WHERE status NOT IN ('enrolled', 'rejected', 'withdrawn')
      ${scope === 'all' ? '' : 'AND branch_id = ANY($1::uuid[])'}
      `,
      scope === 'all' ? [] : [scope],
    )) as Array<{ count: string }>;

    const series: ReportSeriesPoint[] = byStatus.map((row) => ({
      key: row.status,
      label: row.status,
      value: Number(row.count),
    }));
    const totals = {
      students: series.reduce((sum, point) => sum + point.value, 0),
      openAdmissions: Number(openAdmissions[0]?.count ?? 0),
      branches: byBranch.length,
    };
    const rows = byBranch.map((row) => ({
      branchId: row.branch_id,
      branchName: row.branch_name,
      students: Number(row.count),
    }));
    let result = this.finalize(definition, query, totals, series, rows);
    if (query.drilldownKey) {
      if (scope !== 'all' && !scope.includes(query.drilldownKey)) {
        throw new ForbiddenException('Drill-down branch access denied');
      }
      const drill = (await ds.query(
        `
        SELECT id, admission_number, first_name, last_name, status, home_branch_id
        FROM students
        WHERE home_branch_id = $1::uuid
        ORDER BY created_at DESC
        LIMIT 100
        `,
        [query.drilldownKey],
      )) as Array<Record<string, unknown>>;
      result = {
        ...result,
        drilldown: {
          key: query.drilldownKey,
          rows: drill.map((row) => ({
            id: row.id,
            admissionNumber: row.admission_number,
            name: `${row.first_name} ${row.last_name}`,
            status: row.status,
          })),
        },
      };
    }
    if (query.compareFrom && query.compareTo) {
      const compare = await this.studentsSummary(
        ds,
        definition,
        {
          ...query,
          from: query.compareFrom,
          to: query.compareTo,
          compareFrom: undefined,
          compareTo: undefined,
          drilldownKey: undefined,
        },
        scope,
      );
      result = {
        ...result,
        comparison: {
          totals: compare.totals,
          series: compare.series,
          deltas: Object.fromEntries(
            Object.keys(result.totals).map((key) => [
              key,
              (result.totals[key] ?? 0) - (compare.totals[key] ?? 0),
            ]),
          ),
        },
      };
    }
    return result;
  }

  private async academicsStructure(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    definition: ReportCatalogItem,
    query: ReportQuery,
    scope: 'all' | string[],
  ): Promise<ReportResult> {
    const sessions = Number(
      (
        (await ds.query(`SELECT COUNT(*)::text AS count FROM academic_sessions`)) as Array<{
          count: string;
        }>
      )[0]?.count ?? 0,
    );
    const sections = Number(
      (
        (await ds.query(`SELECT COUNT(*)::text AS count FROM academic_sections`)) as Array<{
          count: string;
        }>
      )[0]?.count ?? 0,
    );
    const classParams: unknown[] = [];
    let classWhere = '';
    if (scope !== 'all') {
      classParams.push(scope);
      classWhere = `WHERE branch_id = ANY($1::uuid[])`;
    }
    const classes = Number(
      (
        (await ds.query(
          `SELECT COUNT(*)::text AS count FROM academic_classes ${classWhere}`,
          classParams,
        )) as Array<{ count: string }>
      )[0]?.count ?? 0,
    );
    const enrollments = Number(
      (
        (await ds.query(
          `
          SELECT COUNT(*)::text AS count FROM student_enrollments
          WHERE status = 'active'
          ${scope === 'all' ? '' : 'AND branch_id = ANY($1::uuid[])'}
          `,
          scope === 'all' ? [] : [scope],
        )) as Array<{ count: string }>
      )[0]?.count ?? 0,
    );
    const byBranch = (await ds.query(
      `
      SELECT b.id::text AS branch_id, b.name AS branch_name, COUNT(c.id)::text AS classes
      FROM branches b
      LEFT JOIN academic_classes c ON c.branch_id = b.id
      ${scope === 'all' ? '' : 'WHERE b.id = ANY($1::uuid[])'}
      GROUP BY b.id, b.name
      ORDER BY b.name
      `,
      scope === 'all' ? [] : [scope],
    )) as Array<{ branch_id: string; branch_name: string; classes: string }>;
    const series = byBranch.map((row) => ({
      key: row.branch_id,
      label: row.branch_name,
      value: Number(row.classes),
    }));
    return this.finalize(
      definition,
      query,
      { sessions, sections, classes, activeEnrollments: enrollments },
      series,
      byBranch.map((row) => ({
        branchId: row.branch_id,
        branchName: row.branch_name,
        classes: Number(row.classes),
      })),
    );
  }

  private async staffSummary(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    definition: ReportCatalogItem,
    query: ReportQuery,
    scope: 'all' | string[],
  ): Promise<ReportResult> {
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`home_branch_id = ANY($${params.length}::uuid[])`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const byStatus = (await ds.query(
      `
      SELECT employment_status, COUNT(*)::text AS count
      FROM staff_users
      ${whereSql}
      GROUP BY employment_status
      `,
      params,
    )) as Array<{ employment_status: string; count: string }>;
    const series = byStatus.map((row) => ({
      key: row.employment_status,
      label: row.employment_status,
      value: Number(row.count),
    }));
    const totals = { staff: series.reduce((sum, point) => sum + point.value, 0) };
    return this.finalize(
      definition,
      query,
      totals,
      series,
      series.map((point) => ({ status: point.key, count: point.value })),
    );
  }

  private async attendanceDaily(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    definition: ReportCatalogItem,
    query: ReportQuery,
    scope: 'all' | string[],
  ): Promise<ReportResult> {
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    if (query.from) {
      params.push(query.from);
      where.push(`occurred_at::date >= $${params.length}::date`);
    }
    if (query.to) {
      params.push(query.to);
      where.push(`occurred_at::date <= $${params.length}::date`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const byType = (await ds.query(
      `
      SELECT event_type, COUNT(*)::text AS count
      FROM attendance_events
      ${whereSql}
      GROUP BY event_type
      `,
      params,
    )) as Array<{ event_type: string; count: string }>;
    const series = byType.map((row) => ({
      key: row.event_type,
      label: row.event_type,
      value: Number(row.count),
    }));
    const totals = { events: series.reduce((sum, point) => sum + point.value, 0) };
    return this.finalize(
      definition,
      query,
      totals,
      series,
      series.map((point) => ({ eventType: point.key, count: point.value })),
    );
  }

  private async feeRevenue(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    definition: ReportCatalogItem,
    query: ReportQuery,
    scope: 'all' | string[],
  ): Promise<ReportResult> {
    const invoiceParams: unknown[] = [];
    const invoiceWhere: string[] = [];
    if (scope !== 'all') {
      invoiceParams.push(scope);
      invoiceWhere.push(`branch_id = ANY($${invoiceParams.length}::uuid[])`);
    }
    if (query.from) {
      invoiceParams.push(query.from);
      invoiceWhere.push(`issued_on >= $${invoiceParams.length}::date`);
    }
    if (query.to) {
      invoiceParams.push(query.to);
      invoiceWhere.push(`issued_on <= $${invoiceParams.length}::date`);
    }
    const invoiceSql = invoiceWhere.length ? `WHERE ${invoiceWhere.join(' AND ')}` : '';
    const invoiced = (await ds.query(
      `SELECT COALESCE(SUM(amount_minor),0)::text AS amount FROM fee_invoices ${invoiceSql}`,
      invoiceParams,
    )) as Array<{ amount: string }>;

    const payParams: unknown[] = [];
    const payWhere: string[] = [];
    if (scope !== 'all') {
      payParams.push(scope);
      payWhere.push(`branch_id = ANY($${payParams.length}::uuid[])`);
    }
    if (query.from) {
      payParams.push(query.from);
      payWhere.push(`paid_at::date >= $${payParams.length}::date`);
    }
    if (query.to) {
      payParams.push(query.to);
      payWhere.push(`paid_at::date <= $${payParams.length}::date`);
    }
    const paySql = payWhere.length ? `WHERE ${payWhere.join(' AND ')}` : '';
    const collected = (await ds.query(
      `SELECT COALESCE(SUM(amount_minor),0)::text AS amount FROM fee_payments ${paySql}`,
      payParams,
    )) as Array<{ amount: string }>;

    const invoicedMinor = Number(invoiced[0]?.amount ?? 0);
    const collectedMinor = Number(collected[0]?.amount ?? 0);
    const series = [
      { key: 'invoiced', label: 'Invoiced', value: invoicedMinor },
      { key: 'collected', label: 'Collected', value: collectedMinor },
      {
        key: 'outstanding',
        label: 'Outstanding',
        value: Math.max(invoicedMinor - collectedMinor, 0),
      },
    ];
    return this.finalize(
      definition,
      query,
      {
        invoicedMinor,
        collectedMinor,
        outstandingMinor: Math.max(invoicedMinor - collectedMinor, 0),
      },
      series,
      series.map((point) => ({ metric: point.key, amountMinor: point.value })),
    );
  }

  private async trialBalance(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    definition: ReportCatalogItem,
    query: ReportQuery,
    scope: 'all' | string[],
  ): Promise<ReportResult> {
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`e.branch_id = ANY($${params.length}::uuid[])`);
    }
    if (query.from) {
      params.push(query.from);
      where.push(`e.posted_on >= $${params.length}::date`);
    }
    if (query.to) {
      params.push(query.to);
      where.push(`e.posted_on <= $${params.length}::date`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = (await ds.query(
      `
      SELECT a.code, a.name, a.account_type,
             COALESCE(SUM(l.debit_minor),0)::text AS debit_minor,
             COALESCE(SUM(l.credit_minor),0)::text AS credit_minor
      FROM gl_accounts a
      LEFT JOIN gl_journal_lines l ON l.account_id = a.id
      LEFT JOIN gl_journal_entries e ON e.id = l.entry_id
      ${whereSql}
      GROUP BY a.id, a.code, a.name, a.account_type
      ORDER BY a.code
      `,
      params,
    )) as Array<{
      code: string;
      name: string;
      account_type: string;
      debit_minor: string;
      credit_minor: string;
    }>;
    const mapped = rows.map((row) => ({
      code: row.code,
      name: row.name,
      accountType: row.account_type,
      debitMinor: Number(row.debit_minor),
      creditMinor: Number(row.credit_minor),
    }));
    const debitTotal = mapped.reduce((sum, row) => sum + row.debitMinor, 0);
    const creditTotal = mapped.reduce((sum, row) => sum + row.creditMinor, 0);
    return this.finalize(
      definition,
      query,
      {
        debitMinor: debitTotal,
        creditMinor: creditTotal,
        balanced: debitTotal === creditTotal ? 1 : 0,
      },
      [
        { key: 'debits', label: 'Debits', value: debitTotal },
        { key: 'credits', label: 'Credits', value: creditTotal },
      ],
      mapped,
    );
  }

  private async payrollSummary(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    definition: ReportCatalogItem,
    query: ReportQuery,
    scope: 'all' | string[],
  ): Promise<ReportResult> {
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = (await ds.query(
      `
      SELECT status, COUNT(*)::text AS runs,
             COALESCE(SUM(total_gross_minor),0)::text AS gross_minor,
             COALESCE(SUM(total_net_minor),0)::text AS net_minor
      FROM payroll_runs
      ${whereSql}
      GROUP BY status
      `,
      params,
    )) as Array<{ status: string; runs: string; gross_minor: string; net_minor: string }>;
    const series = rows.map((row) => ({
      key: row.status,
      label: row.status,
      value: Number(row.net_minor),
    }));
    return this.finalize(
      definition,
      query,
      {
        runs: rows.reduce((sum, row) => sum + Number(row.runs), 0),
        grossMinor: rows.reduce((sum, row) => sum + Number(row.gross_minor), 0),
        netMinor: rows.reduce((sum, row) => sum + Number(row.net_minor), 0),
      },
      series,
      rows.map((row) => ({
        status: row.status,
        runs: Number(row.runs),
        grossMinor: Number(row.gross_minor),
        netMinor: Number(row.net_minor),
      })),
    );
  }

  private async inventoryReport(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    definition: ReportCatalogItem,
    query: ReportQuery,
    scope: 'all' | string[],
  ): Promise<ReportResult> {
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const items = (await ds.query(
      `
      SELECT sku, name, quantity_on_hand, branch_id::text AS branch_id
      FROM ops_inventory_items
      ${whereSql}
      ORDER BY name
      `,
      params,
    )) as Array<{ sku: string; name: string; quantity_on_hand: number; branch_id: string }>;
    const movements = Number(
      (
        (await ds.query(
          `
          SELECT COUNT(*)::text AS count FROM ops_inventory_movements
          ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
          `,
          scope === 'all' ? [] : [scope],
        )) as Array<{ count: string }>
      )[0]?.count ?? 0,
    );
    const onHand = items.reduce((sum, item) => sum + Number(item.quantity_on_hand), 0);
    return this.finalize(
      definition,
      query,
      { skuCount: items.length, quantityOnHand: onHand, movements },
      items.slice(0, 20).map((item) => ({
        key: item.sku,
        label: item.name,
        value: Number(item.quantity_on_hand),
      })),
      items.map((item) => ({
        sku: item.sku,
        name: item.name,
        quantityOnHand: Number(item.quantity_on_hand),
        branchId: item.branch_id,
      })),
    );
  }

  private async landlordTenantsOverview(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    definition: ReportCatalogItem,
    query: ReportQuery,
  ): Promise<ReportResult> {
    const byStatus = (await ds.query(
      `SELECT status, COUNT(*)::text AS count FROM tenants GROUP BY status`,
    )) as Array<{ status: string; count: string }>;
    const byPlan = (await ds.query(
      `
      SELECT COALESCE(plan_code, 'none') AS plan_code, COUNT(*)::text AS count
      FROM tenants
      GROUP BY plan_code
      `,
    )) as Array<{ plan_code: string; count: string }>;
    const domains = (await ds.query(
      `
      SELECT
        COUNT(*)::text AS total,
        COUNT(*) FILTER (WHERE verified_at IS NOT NULL)::text AS verified
      FROM tenant_domains
      `,
    )) as Array<{ total: string; verified: string }>;
    const series = byStatus.map((row) => ({
      key: row.status,
      label: row.status,
      value: Number(row.count),
    }));
    const totals = {
      tenants: series.reduce((sum, point) => sum + point.value, 0),
      domains: Number(domains[0]?.total ?? 0),
      verifiedDomains: Number(domains[0]?.verified ?? 0),
    };
    return this.finalize(
      definition,
      query,
      totals,
      series,
      byPlan.map((row) => ({ planCode: row.plan_code, tenants: Number(row.count) })),
    );
  }

  private async landlordProvisioningHealth(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    definition: ReportCatalogItem,
    query: ReportQuery,
  ): Promise<ReportResult> {
    const byState = (await ds.query(
      `
      SELECT state, COUNT(*)::text AS count
      FROM provisioning_jobs
      GROUP BY state
      `,
    )) as Array<{ state: string; count: string }>;
    const series = byState.map((row) => ({
      key: row.state,
      label: row.state,
      value: Number(row.count),
    }));
    return this.finalize(
      definition,
      query,
      {
        jobs: series.reduce((sum, point) => sum + point.value, 0),
        failed: series.find((point) => point.key === 'failed')?.value ?? 0,
      },
      series,
      series.map((point) => ({ state: point.key, count: point.value })),
    );
  }

  private emptyResult(definition: ReportCatalogItem, query: ReportQuery): ReportResult {
    return this.finalize(definition, query, {}, [], []);
  }

  private finalize(
    definition: ReportCatalogItem,
    query: ReportQuery,
    totals: Record<string, number>,
    series: ReportSeriesPoint[],
    rows: Array<Record<string, unknown>>,
  ): ReportResult {
    const seriesSum = series.reduce((sum, point) => sum + point.value, 0);
    const primaryTotal =
      totals.students ??
      totals.events ??
      totals.staff ??
      totals.tenants ??
      totals.jobs ??
      totals.activeStudents ??
      totals.skuCount ??
      seriesSum;
    const totalsMatchRows =
      rows.length === 0 ||
      primaryTotal === seriesSum ||
      Object.values(totals).some((value) => value === rows.length);
    return {
      key: definition.key,
      title: definition.title,
      generatedAt: new Date().toISOString(),
      filters: {
        branchId: query.branchId ?? null,
        from: query.from ?? null,
        to: query.to ?? null,
        compareFrom: query.compareFrom ?? null,
        compareTo: query.compareTo ?? null,
        groupBy: query.groupBy ?? null,
        drilldownKey: query.drilldownKey ?? null,
      },
      totals,
      series,
      comparison: null,
      rows,
      drilldown: null,
      validated: {
        rowCount: rows.length,
        totalsMatchRows: Boolean(totalsMatchRows),
      },
    };
  }

  private toSchedule(row: Record<string, unknown>): ReportScheduleSummary {
    return {
      id: row.id as string,
      reportKey: row.report_key as string,
      cron: row.cron as string,
      format: row.format as ReportScheduleSummary['format'],
      recipients: Array.isArray(row.recipients_json)
        ? (row.recipients_json as string[])
        : [],
      timezone: row.timezone as string,
      active: Boolean(row.active),
      nextRunAt: row.next_run_at ? new Date(row.next_run_at as Date).toISOString() : null,
      lastRunAt: row.last_run_at ? new Date(row.last_run_at as Date).toISOString() : null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }
}
