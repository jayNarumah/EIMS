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
  OversightReportMetric,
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
import { reportToExcel } from './report-excel';
import { reportToPdf } from './report-pdf';

interface OversightSchoolSnapshot {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  jurisdictionCode: string | null;
  schoolType: string;
  students: number;
  staff: number;
  studentsWithDisability: number;
  staffWithDisability: number;
  branches: number;
  classes: number;
  enrollments: number;
  attendancePresent: number;
  attendanceLate: number;
  attendanceAbsent: number;
  attendanceTotal: number;
  feeInvoicedMinor: number;
  feeCollectedMinor: number;
  examResults: number;
  examLocked: number;
  lmsCourses: number;
  lmsAssignments: number;
  studentsFemale: number;
  studentsMale: number;
  fieldInspectionVisits: number;
  atRiskSchoolRate: number;
}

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
  ): Promise<
    ReportResult | { contentType: string; body: string | Buffer; filename: string }
  > {
    const definition = this.requireDefinition(reportKey, 'school');
    await this.assertCanRun(tenantId, grants, definition);
    if (query.format === 'csv' || query.format === 'pdf' || query.format === 'excel') {
      this.assertExport(grants, definition);
    }
    const result = await this.executeSchoolReport(tenantId, grants, definition, query);
    await this.audit.record({
      tenantId,
      actorId,
      action: 'reports.run',
      resource: `report:${reportKey}`,
      payload: { filters: query, totals: result.totals },
    });
    if (query.format === 'csv') {
      return {
        contentType: 'text/csv; charset=utf-8',
        body: reportToCsv(result),
        filename: `${reportKey}-${result.generatedAt.slice(0, 10)}.csv`,
      };
    }
    if (query.format === 'pdf') {
      return {
        contentType: 'application/pdf',
        body: await reportToPdf(result),
        filename: `${reportKey}-${result.generatedAt.slice(0, 10)}.pdf`,
      };
    }
    if (query.format === 'excel') {
      return {
        contentType: 'application/vnd.ms-excel; charset=utf-8',
        body: reportToExcel(result),
        filename: `${reportKey}-${result.generatedAt.slice(0, 10)}.xml`,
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
    if (query.format === 'excel') {
      if (!hasPermissionGrant(grants, PermissionKeys.PLATFORM_REPORTS_EXPORT)) {
        throw new ForbiddenException('Export permission required');
      }
      return {
        contentType: 'application/vnd.ms-excel; charset=utf-8',
        body: reportToExcel(result),
        filename: `${reportKey}-${result.generatedAt.slice(0, 10)}.xml`,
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
    if (query.format === 'excel') {
      if (!hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_REPORTS_EXPORT)) {
        throw new ForbiddenException('Export permission required');
      }
      return {
        contentType: 'application/vnd.ms-excel; charset=utf-8',
        body: reportToExcel(result),
        filename: `${reportKey}-${result.generatedAt.slice(0, 10)}.xml`,
      };
    }
    return result;
  }

  async oversightDashboard(
    grants: GrantTuple[],
    orgType: 'government' | 'ngo',
    actorId: string,
    query: { from?: string; to?: string; format?: 'json' | 'csv' } = {},
  ) {
    if (!hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_REPORTS_VIEW)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    if (query.format === 'csv' && !hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_REPORTS_EXPORT)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const snapshots = await this.collectOversightSnapshots(orgType, actorId, query);
    const organisations = await this.listOversightOrganisationsForActor(orgType, actorId);
    const actorScope = this.resolveActorDashboardScope(orgType, organisations);
    const attendanceEvents = snapshots.reduce((sum, row) => sum + row.attendanceTotal, 0);
    const attendancePresent = snapshots.reduce((sum, row) => sum + row.attendancePresent, 0);
    const attendanceLate = snapshots.reduce((sum, row) => sum + row.attendanceLate, 0);
    const attendanceAbsent = snapshots.reduce((sum, row) => sum + row.attendanceAbsent, 0);
    const feeInvoicedMinor = snapshots.reduce((sum, row) => sum + row.feeInvoicedMinor, 0);
    const feeCollectedMinor = snapshots.reduce((sum, row) => sum + row.feeCollectedMinor, 0);
    const students = snapshots.reduce((sum, row) => sum + row.students, 0);
    const staff = snapshots.reduce((sum, row) => sum + row.staff, 0);
    const examResults = snapshots.reduce((sum, row) => sum + row.examResults, 0);
    const examLocked = snapshots.reduce((sum, row) => sum + row.examLocked, 0);
    const lmsCourses = snapshots.reduce((sum, row) => sum + row.lmsCourses, 0);
    const lmsAssignments = snapshots.reduce((sum, row) => sum + row.lmsAssignments, 0);
    const governmentSchools = snapshots.filter((row) => row.schoolType === 'government').length;
    const privateSchools = snapshots.filter((row) => row.schoolType === 'private').length;
    const rate = (part: number, whole: number) =>
      whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
    // Oversight stakeholders get operational rates only — no absolute fee amounts (INV-13).
    const studentsWithDisability = snapshots.reduce(
      (sum, row) => sum + row.studentsWithDisability,
      0,
    );
    const staffWithDisability = snapshots.reduce((sum, row) => sum + row.staffWithDisability, 0);
    const metrics = {
      schools: snapshots.length,
      students,
      staff,
      studentsWithDisability,
      staffWithDisability,
      branches: snapshots.reduce((sum, row) => sum + row.branches, 0),
      classes: snapshots.reduce((sum, row) => sum + row.classes, 0),
      enrollments: snapshots.reduce((sum, row) => sum + row.enrollments, 0),
      attendanceEvents,
      attendancePresent,
      attendanceLate,
      attendanceAbsent,
      examResults,
      examLocked,
      lmsCourses,
      lmsAssignments,
      governmentSchools,
      privateSchools,
      presentRate: rate(attendancePresent, attendanceEvents),
      lateRate: rate(attendanceLate, attendanceEvents),
      absentRate: rate(attendanceAbsent, attendanceEvents),
      feeCollectionRate: rate(feeCollectedMinor, feeInvoicedMinor),
      pupilTeacherRatio:
        staff > 0 ? Math.round((students / staff) * 10) / 10 : null,
      avgStudentsPerSchool:
        snapshots.length > 0 ? Math.round((students / snapshots.length) * 10) / 10 : null,
    };
    const bySchool = snapshots
      .map((row) => ({
        schoolId: row.tenantId,
        schoolSlug: row.tenantSlug,
        schoolName: row.tenantName,
        jurisdictionCode: row.jurisdictionCode,
        schoolType: row.schoolType,
        students: row.students,
        staff: row.staff,
        studentsWithDisability: row.studentsWithDisability,
        staffWithDisability: row.staffWithDisability,
        branches: row.branches,
        classes: row.classes,
        enrollments: row.enrollments,
        attendanceEvents: row.attendanceTotal,
        attendancePresent: row.attendancePresent,
        attendanceLate: row.attendanceLate,
        attendanceAbsent: row.attendanceAbsent,
        presentRate:
          row.attendanceTotal > 0
            ? Math.round((row.attendancePresent / row.attendanceTotal) * 1000) / 10
            : 0,
        feeCollectionRate: rate(row.feeCollectedMinor, row.feeInvoicedMinor),
        examResults: row.examResults,
        examLocked: row.examLocked,
        lmsCourses: row.lmsCourses,
        lmsAssignments: row.lmsAssignments,
      }))
      .sort((a, b) => b.students - a.students);
    const byJurisdiction = this.rollupJurisdiction(snapshots, actorScope.level);
    const bySchoolType = this.rollupSchoolType(snapshots);
    const payload = {
      orgType,
      generatedAt: new Date().toISOString(),
      actorScope,
      organisations,
      metrics,
      bySchool,
      byJurisdiction,
      bySchoolType,
    };
    if (query.format === 'csv') {
      const body = this.oversightDashboardToCsv(payload);
      return {
        body,
        contentType: 'text/csv; charset=utf-8',
        filename: `oversight-${orgType}-dashboard-${payload.generatedAt.slice(0, 10)}.csv`,
      };
    }
    return payload;
  }

  private oversightDashboardToCsv(payload: {
    orgType: string;
    generatedAt: string;
    metrics: Record<string, number | null>;
    bySchool: Array<Record<string, unknown>>;
    byJurisdiction: Array<Record<string, unknown>>;
    bySchoolType: Array<Record<string, unknown>>;
  }) {
    const lines: string[] = [];
    const esc = (value: unknown) => {
      const text = value == null ? '' : String(value);
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    lines.push(`report,oversight.${payload.orgType}.dashboard`);
    lines.push(`title,${esc(`${payload.orgType} oversight dashboard`)}`);
    lines.push(`generatedAt,${esc(payload.generatedAt)}`);
    lines.push('');
    lines.push('section,metric,value');
    for (const [key, value] of Object.entries(payload.metrics)) {
      lines.push(`metrics,${esc(key)},${esc(value)}`);
    }
    const writeTable = (section: string, rows: Array<Record<string, unknown>>) => {
      if (!rows.length) {
        return;
      }
      lines.push('');
      const columns = Object.keys(rows[0] ?? {});
      lines.push(['section', ...columns].map(esc).join(','));
      for (const row of rows) {
        lines.push([section, ...columns.map((column) => esc(row[column]))].join(','));
      }
    };
    writeTable('bySchool', payload.bySchool);
    writeTable('byJurisdiction', payload.byJurisdiction);
    writeTable('bySchoolType', payload.bySchoolType);
    return `${lines.join('\n')}\n`;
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
    await this.assertOversightJurisdictionFilters(orgType, actorId, query);
    const snapshots = this.filterOversightSnapshots(
      await this.collectOversightSnapshots(orgType, actorId, query),
      query,
    );
    if (!snapshots.length) {
      return this.emptyResult(definition, query);
    }

    let result = this.buildOversightReportResult(definition, query, snapshots);

    if (definition.supportsComparison && query.compareFrom && query.compareTo) {
      const compareSnapshots = this.filterOversightSnapshots(
        await this.collectOversightSnapshots(orgType, actorId, {
          from: query.compareFrom,
          to: query.compareTo,
        }),
        query,
      );
      const compareQuery: ReportQuery = {
        ...query,
        from: query.compareFrom,
        to: query.compareTo,
        compareFrom: undefined,
        compareTo: undefined,
        format: 'json',
      };
      const compareResult = this.buildOversightReportResult(
        definition,
        compareQuery,
        compareSnapshots,
      );
      const deltas: Record<string, number> = {};
      for (const [key, value] of Object.entries(result.totals)) {
        deltas[key] = value - (compareResult.totals[key] ?? 0);
      }
      result = {
        ...result,
        comparison: {
          totals: compareResult.totals,
          series: compareResult.series,
          deltas,
        },
      };
    }

    return result;
  }

  private buildOversightReportResult(
    definition: ReportCatalogItem,
    query: ReportQuery,
    snapshots: OversightSchoolSnapshot[],
  ): ReportResult {
    if (!snapshots.length) {
      return this.emptyResult(definition, query);
    }
    switch (definition.key) {
      case 'government.jurisdiction.summary':
      case 'government.custom.composite':
      case 'ngo.programme.summary':
      case 'ngo.custom.composite': {
        const metrics = this.parseOversightMetrics(
          query.metrics,
          definition.key.includes('custom')
            ? undefined
            : [
                'schools',
                'students',
                'staff',
                'studentsWithDisability',
                'staffWithDisability',
                'attendanceEvents',
                'presentRate',
                'feeCollectionRate',
                'examResults',
                'lmsCourses',
              ],
        );
        return this.buildOversightComposite(definition, query, snapshots, metrics);
      }
      case 'government.jurisdiction.enrollment':
      case 'ngo.programme.reach':
        return this.buildOversightSimple(
          definition,
          query,
          snapshots,
          'students',
          (row) => row.students,
          (rows) => ({
            schools: rows.length,
            activeStudents: rows.reduce((sum, row) => sum + row.students, 0),
          }),
          (row) => ({
            schoolId: row.tenantId,
            schoolSlug: row.tenantSlug,
            schoolName: row.tenantName,
            jurisdictionCode: row.jurisdictionCode,
            schoolType: row.schoolType,
            students: row.students,
          }),
        );
      case 'government.jurisdiction.staff':
      case 'ngo.programme.staff':
        return this.buildOversightSimple(
          definition,
          query,
          snapshots,
          'staff',
          (row) => row.staff,
          (rows) => ({
            schools: rows.length,
            staff: rows.reduce((sum, row) => sum + row.staff, 0),
          }),
          (row) => ({
            schoolId: row.tenantId,
            schoolSlug: row.tenantSlug,
            schoolName: row.tenantName,
            jurisdictionCode: row.jurisdictionCode,
            schoolType: row.schoolType,
            staff: row.staff,
          }),
        );
      case 'government.jurisdiction.attendance':
      case 'ngo.programme.attendance':
        return this.buildOversightSimple(
          definition,
          query,
          snapshots,
          'attendancePresent',
          (row) => row.attendancePresent,
          (rows) => {
            const attendanceEvents = rows.reduce((sum, row) => sum + row.attendanceTotal, 0);
            const attendancePresent = rows.reduce((sum, row) => sum + row.attendancePresent, 0);
            return {
              schools: rows.length,
              attendanceEvents,
              attendancePresent,
              attendanceLate: rows.reduce((sum, row) => sum + row.attendanceLate, 0),
              attendanceAbsent: rows.reduce((sum, row) => sum + row.attendanceAbsent, 0),
              presentRate:
                attendanceEvents > 0
                  ? Math.round((attendancePresent / attendanceEvents) * 100)
                  : 0,
            };
          },
          (row) => ({
            schoolId: row.tenantId,
            schoolSlug: row.tenantSlug,
            schoolName: row.tenantName,
            jurisdictionCode: row.jurisdictionCode,
            schoolType: row.schoolType,
            present: row.attendancePresent,
            late: row.attendanceLate,
            absent: row.attendanceAbsent,
            events: row.attendanceTotal,
            presentRate:
              row.attendanceTotal > 0
                ? Math.round((row.attendancePresent / row.attendanceTotal) * 100)
                : 0,
          }),
        );
      case 'government.jurisdiction.structure':
      case 'ngo.programme.structure':
        return this.buildOversightSimple(
          definition,
          query,
          snapshots,
          'classes',
          (row) => row.classes,
          (rows) => ({
            schools: rows.length,
            branches: rows.reduce((sum, row) => sum + row.branches, 0),
            classes: rows.reduce((sum, row) => sum + row.classes, 0),
            enrollments: rows.reduce((sum, row) => sum + row.enrollments, 0),
          }),
          (row) => ({
            schoolId: row.tenantId,
            schoolSlug: row.tenantSlug,
            schoolName: row.tenantName,
            jurisdictionCode: row.jurisdictionCode,
            schoolType: row.schoolType,
            branches: row.branches,
            classes: row.classes,
            enrollments: row.enrollments,
          }),
        );
      case 'government.jurisdiction.fees':
        return this.buildOversightComposite(definition, query, snapshots, [
          'schools',
          'feeCollectionRate',
        ]);
      case 'government.jurisdiction.exams':
        return this.buildOversightSimple(
          definition,
          query,
          snapshots,
          'examResults',
          (row) => row.examResults,
          (rows) => ({
            schools: rows.length,
            examResults: rows.reduce((sum, row) => sum + row.examResults, 0),
            examLocked: rows.reduce((sum, row) => sum + row.examLocked, 0),
          }),
          (row) => ({
            schoolId: row.tenantId,
            schoolSlug: row.tenantSlug,
            schoolName: row.tenantName,
            jurisdictionCode: row.jurisdictionCode,
            schoolType: row.schoolType,
            examResults: row.examResults,
            examLocked: row.examLocked,
          }),
        );
      case 'ngo.programme.learning':
        return this.buildOversightSimple(
          definition,
          query,
          snapshots,
          'lmsCourses',
          (row) => row.lmsCourses + row.examResults,
          (rows) => ({
            schools: rows.length,
            lmsCourses: rows.reduce((sum, row) => sum + row.lmsCourses, 0),
            lmsAssignments: rows.reduce((sum, row) => sum + row.lmsAssignments, 0),
            examResults: rows.reduce((sum, row) => sum + row.examResults, 0),
          }),
          (row) => ({
            schoolId: row.tenantId,
            schoolSlug: row.tenantSlug,
            schoolName: row.tenantName,
            jurisdictionCode: row.jurisdictionCode,
            schoolType: row.schoolType,
            lmsCourses: row.lmsCourses,
            lmsAssignments: row.lmsAssignments,
            examResults: row.examResults,
          }),
        );
      case 'government.ube.enrolment':
        return this.buildOversightComposite(definition, query, snapshots, [
          'students',
          'studentsFemale',
          'studentsMale',
          'studentsWithDisability',
          'enrollments',
        ]);
      case 'government.at-risk-rates':
        return this.buildOversightComposite(definition, query, snapshots, [
          'schools',
          'presentRate',
          'atRiskSchoolRate',
          'attendanceAbsent',
        ]);
      case 'government.lga-compare':
        return this.buildOversightComposite(
          definition,
          { ...query, groupBy: query.groupBy ?? 'jurisdiction' },
          snapshots,
          ['schools', 'students', 'presentRate', 'feeCollectionRate'],
        );
      case 'ngo.programme.vs-attendance':
        return this.buildOversightComposite(definition, query, snapshots, [
          'schools',
          'students',
          'attendanceEvents',
          'presentRate',
          'lmsCourses',
        ]);
      default:
        throw new NotFoundException('Report not found');
    }
  }

  /** GEO-03: reject jurisdiction filters outside the actor oversight tree. */
  private async assertOversightJurisdictionFilters(
    orgType: 'government' | 'ngo',
    actorId: string | undefined,
    query: Pick<ReportQuery, 'jurisdictionCode'>,
  ) {
    const requested = this.parseCsvFilter(query.jurisdictionCode);
    if (!requested.length || !actorId) {
      return;
    }
    const orgs = await this.listOversightOrganisationsForActor(orgType, actorId);
    const rootCodes: string[] = [];
    for (const org of orgs) {
      const code = org.jurisdictionCode ? String(org.jurisdictionCode).trim() : '';
      if (code) {
        rootCodes.push(code);
      }
    }
    const roots = Array.from(new Set(rootCodes));
    if (!roots.length) {
      throw new BadRequestException('No jurisdiction scope for this oversight account');
    }
    for (const code of requested) {
      const inScope = roots.some(
        (root) =>
          code === root ||
          code.startsWith(`${root}-`) ||
          root.startsWith(`${code}-`),
      );
      if (!inScope) {
        throw new BadRequestException(`Jurisdiction ${code} is outside your oversight scope`);
      }
    }
  }

  private filterOversightSnapshots(
    snapshots: OversightSchoolSnapshot[],
    query: Pick<ReportQuery, 'jurisdictionCode' | 'schoolType'>,
  ) {
    const jurisdictions = this.parseCsvFilter(query.jurisdictionCode);
    const schoolTypes = this.parseCsvFilter(query.schoolType);
    return snapshots.filter((row) => {
      if (jurisdictions.length) {
        const code = row.jurisdictionCode || 'unknown';
        const match = jurisdictions.some(
          (wanted) => code === wanted || code.startsWith(`${wanted}-`) || wanted.startsWith(`${code}-`),
        );
        if (!match) {
          return false;
        }
      }
      if (schoolTypes.length && !schoolTypes.includes((row.schoolType || 'other').toLowerCase())) {
        return false;
      }
      return true;
    });
  }

  private parseCsvFilter(value?: string) {
    if (!value?.trim()) {
      return [] as string[];
    }
    return value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
  }

  private parseOversightMetrics(
    raw: string | undefined,
    fallback?: OversightReportMetric[],
  ): OversightReportMetric[] {
    // Absolute fee amounts are withheld from oversight surfaces; rate only (INV-13).
    const allowed: OversightReportMetric[] = [
      'schools',
      'students',
      'staff',
      'studentsWithDisability',
      'staffWithDisability',
      'branches',
      'classes',
      'enrollments',
      'attendanceEvents',
      'attendancePresent',
      'attendanceLate',
      'attendanceAbsent',
      'presentRate',
      'feeCollectionRate',
      'examResults',
      'examLocked',
      'lmsCourses',
      'lmsAssignments',
      'pupilTeacherRatio',
      'studentsFemale',
      'studentsMale',
      'atRiskSchoolRate',
      'fieldInspectionVisits',
    ];
    const requested = this.parseCsvFilter(raw).filter((key): key is OversightReportMetric =>
      (allowed as string[]).includes(key),
    );
    if (requested.length) {
      return requested;
    }
    return (
      fallback ??
      ([
        'schools',
        'students',
        'staff',
        'branches',
        'classes',
        'enrollments',
        'attendanceEvents',
        'presentRate',
        'feeCollectionRate',
        'examResults',
        'lmsCourses',
      ] as OversightReportMetric[])
    );
  }

  private buildOversightComposite(
    definition: ReportCatalogItem,
    query: ReportQuery,
    snapshots: OversightSchoolSnapshot[],
    metrics: OversightReportMetric[],
  ): ReportResult {
    const groups = this.groupOversightSnapshots(snapshots, query.groupBy ?? 'school');
    const seriesMetric = (query.seriesMetric && metrics.includes(query.seriesMetric)
      ? query.seriesMetric
      : metrics.find((metric) => metric !== 'schools') ?? metrics[0]) as OversightReportMetric;
    const rows: Array<Record<string, unknown>> = groups.map((group) => {
      const values = this.aggregateOversightMetrics(group.rows, metrics);
      return {
        groupKey: group.key,
        groupLabel: group.label,
        jurisdictionCode: group.jurisdictionCode,
        schoolType: group.schoolType,
        ...values,
      };
    });
    const series: ReportSeriesPoint[] = rows.map((row) => ({
      key: String(row['groupKey']),
      label: String(row['groupLabel']),
      value: Number(row[seriesMetric] ?? 0),
    }));
    const totals = this.aggregateOversightMetrics(snapshots, metrics);
    return this.finalize(definition, query, totals, series, rows);
  }

  private buildOversightSimple(
    definition: ReportCatalogItem,
    query: ReportQuery,
    snapshots: OversightSchoolSnapshot[],
    _seriesField: string,
    seriesValue: (row: OversightSchoolSnapshot) => number,
    totalsFor: (rows: OversightSchoolSnapshot[]) => Record<string, number>,
    rowMapper: (row: OversightSchoolSnapshot) => Record<string, unknown>,
  ): ReportResult {
    const groupBy = query.groupBy ?? 'school';
    if (groupBy === 'jurisdiction' || groupBy === 'schoolType') {
      const groups = this.groupOversightSnapshots(snapshots, groupBy);
      const series = groups.map((group) => ({
        key: group.key,
        label: group.label,
        value: group.rows.reduce((sum, row) => sum + seriesValue(row), 0),
      }));
      const rows = groups.map((group) => ({
        groupKey: group.key,
        groupLabel: group.label,
        ...totalsFor(group.rows),
      }));
      return this.finalize(definition, query, totalsFor(snapshots), series, rows);
    }
    const series = snapshots.map((row) => ({
      key: row.tenantSlug,
      label: row.tenantName,
      value: seriesValue(row),
    }));
    return this.finalize(
      definition,
      query,
      totalsFor(snapshots),
      series,
      snapshots.map(rowMapper),
    );
  }

  private groupOversightSnapshots(
    snapshots: OversightSchoolSnapshot[],
    groupBy: ReportQuery['groupBy'],
  ) {
    const labels: Record<string, string> = {
      NG: 'Federal (Nigeria)',
      'NG-ZA': 'Zamfara State',
      'NG-ZA-GUS': 'Gusau LGA',
      'NG-ZA-KNM': 'Kaura Namoda LGA',
      'NG-ZA-TMF': 'Talata Mafara LGA',
      'NG-KD': 'Kaduna State',
      'NG-KD-MET': 'Kaduna Metropolitan LGA',
      government: 'Government',
      private: 'Private',
      faith_based: 'Faith-based',
      community: 'Community',
      other: 'Other',
    };
    if (groupBy === 'jurisdiction') {
      const buckets = new Map<string, OversightSchoolSnapshot[]>();
      for (const row of snapshots) {
        const key = row.jurisdictionCode || 'unknown';
        const list = buckets.get(key) ?? [];
        list.push(row);
        buckets.set(key, list);
      }
      return [...buckets.entries()].map(([key, rows]) => ({
        key,
        label: labels[key] || key,
        jurisdictionCode: key,
        schoolType: null as string | null,
        rows,
      }));
    }
    if (groupBy === 'schoolType') {
      const buckets = new Map<string, OversightSchoolSnapshot[]>();
      for (const row of snapshots) {
        const key = row.schoolType || 'other';
        const list = buckets.get(key) ?? [];
        list.push(row);
        buckets.set(key, list);
      }
      return [...buckets.entries()].map(([key, rows]) => ({
        key,
        label: labels[key] || key,
        jurisdictionCode: null as string | null,
        schoolType: key,
        rows,
      }));
    }
    return snapshots.map((row) => ({
      key: row.tenantSlug,
      label: row.tenantName,
      jurisdictionCode: row.jurisdictionCode,
      schoolType: row.schoolType,
      rows: [row],
    }));
  }

  private aggregateOversightMetrics(
    snapshots: OversightSchoolSnapshot[],
    metrics: OversightReportMetric[],
  ): Record<string, number> {
    const students = snapshots.reduce((sum, row) => sum + row.students, 0);
    const staff = snapshots.reduce((sum, row) => sum + row.staff, 0);
    const attendanceEvents = snapshots.reduce((sum, row) => sum + row.attendanceTotal, 0);
    const attendancePresent = snapshots.reduce((sum, row) => sum + row.attendancePresent, 0);
    const attendanceLate = snapshots.reduce((sum, row) => sum + row.attendanceLate, 0);
    const attendanceAbsent = snapshots.reduce((sum, row) => sum + row.attendanceAbsent, 0);
    const feeInvoicedMinor = snapshots.reduce((sum, row) => sum + row.feeInvoicedMinor, 0);
    const feeCollectedMinor = snapshots.reduce((sum, row) => sum + row.feeCollectedMinor, 0);
    const feeOutstandingMinor = Math.max(feeInvoicedMinor - feeCollectedMinor, 0);
    const all: Record<OversightReportMetric, number> = {
      schools: snapshots.length,
      students,
      staff,
      studentsWithDisability: snapshots.reduce((sum, row) => sum + row.studentsWithDisability, 0),
      staffWithDisability: snapshots.reduce((sum, row) => sum + row.staffWithDisability, 0),
      branches: snapshots.reduce((sum, row) => sum + row.branches, 0),
      classes: snapshots.reduce((sum, row) => sum + row.classes, 0),
      enrollments: snapshots.reduce((sum, row) => sum + row.enrollments, 0),
      attendanceEvents,
      attendancePresent,
      attendanceLate,
      attendanceAbsent,
      presentRate:
        attendanceEvents > 0 ? Math.round((attendancePresent / attendanceEvents) * 1000) / 10 : 0,
      // SEC-B17 / INV-13: oversight aggregates expose rates only — not absolute NGN amounts.
      feeInvoicedMinor: 0,
      feeCollectedMinor: 0,
      feeOutstandingMinor: 0,
      feeCollectionRate:
        feeInvoicedMinor > 0
          ? Math.round((feeCollectedMinor / feeInvoicedMinor) * 1000) / 10
          : 0,
      examResults: snapshots.reduce((sum, row) => sum + row.examResults, 0),
      examLocked: snapshots.reduce((sum, row) => sum + row.examLocked, 0),
      lmsCourses: snapshots.reduce((sum, row) => sum + row.lmsCourses, 0),
      lmsAssignments: snapshots.reduce((sum, row) => sum + row.lmsAssignments, 0),
      pupilTeacherRatio: staff > 0 ? Math.round((students / staff) * 10) / 10 : 0,
      studentsFemale: snapshots.reduce((sum, row) => sum + row.studentsFemale, 0),
      studentsMale: snapshots.reduce((sum, row) => sum + row.studentsMale, 0),
      fieldInspectionVisits: snapshots.reduce((sum, row) => sum + row.fieldInspectionVisits, 0),
      atRiskSchoolRate:
        snapshots.length > 0
          ? Math.round(
              (snapshots.filter((row) => {
                const rate =
                  row.attendanceTotal > 0 ? row.attendancePresent / row.attendanceTotal : 1;
                return rate < 0.6;
              }).length /
                snapshots.length) *
                1000,
            ) / 10
          : 0,
    };
    const out: Record<string, number> = {};
    for (const metric of metrics) {
      out[metric] = all[metric];
    }
    return out;
  }

  private async listOversightOrganisationsForActor(
    orgType: 'government' | 'ngo',
    actorId: string,
  ) {
    const control = await this.controlDb.getDataSource();
    // Membership + descendants (State manages UBEC → ZSUBEB → LGEA).
    const rows = await control.query(
      `
      WITH RECURSIVE bound AS (
        SELECT o.id
        FROM oversight_organisations o
        INNER JOIN oversight_org_members m ON m.organisation_id = o.id
        WHERE o.org_type = $1 AND o.active = TRUE AND m.platform_user_id = $2
      ),
      tree AS (
        SELECT
          o.id,
          o.code,
          o.name,
          o.jurisdiction_code,
          o.programme_code,
          o.hierarchy_rank,
          o.agency_kind,
          o.parent_organisation_id,
          TRUE AS direct_member
        FROM oversight_organisations o
        INNER JOIN bound b ON b.id = o.id
        UNION
        SELECT
          child.id,
          child.code,
          child.name,
          child.jurisdiction_code,
          child.programme_code,
          child.hierarchy_rank,
          child.agency_kind,
          child.parent_organisation_id,
          FALSE AS direct_member
        FROM oversight_organisations child
        INNER JOIN tree parent ON child.parent_organisation_id = parent.id
        WHERE child.active = TRUE AND child.org_type = $1
      )
      SELECT DISTINCT ON (id)
        id, code, name, jurisdiction_code, programme_code, hierarchy_rank,
        agency_kind, parent_organisation_id, direct_member
      FROM tree
      ORDER BY id, direct_member DESC
      `,
      [orgType, actorId],
    );
    return rows
      .map((row: Record<string, unknown>) => ({
        id: String(row.id),
        code: String(row.code),
        name: String(row.name),
        jurisdictionCode: row.jurisdiction_code ? String(row.jurisdiction_code) : null,
        programmeCode: row.programme_code ? String(row.programme_code) : null,
        parentOrganisationId: row.parent_organisation_id
          ? String(row.parent_organisation_id)
          : null,
        hierarchyRank: Number(row.hierarchy_rank ?? 100),
        agencyKind: row.agency_kind ? String(row.agency_kind) : null,
        directMember: Boolean(row.direct_member),
      }))
      .sort(
        (
          a: { hierarchyRank: number; name: string },
          b: { hierarchyRank: number; name: string },
        ) => a.hierarchyRank - b.hierarchyRank || a.name.localeCompare(b.name),
      );
  }

  private async collectOversightSnapshots(
    orgType: 'government' | 'ngo',
    actorId: string | undefined,
    query: Pick<ReportQuery, 'from' | 'to'>,
  ): Promise<OversightSchoolSnapshot[]> {
    const control = await this.controlDb.getDataSource();
    // INV-13: membership orgs + descendants. School scopes cascade up the tree.
    const orgs = actorId
      ? await control.query(
          `
          WITH RECURSIVE bound AS (
            SELECT o.id
            FROM oversight_organisations o
            INNER JOIN oversight_org_members m ON m.organisation_id = o.id
            WHERE o.org_type = $1 AND o.active = TRUE AND m.platform_user_id = $2
          ),
          tree AS (
            SELECT id FROM bound
            UNION
            SELECT child.id
            FROM oversight_organisations child
            INNER JOIN tree parent ON child.parent_organisation_id = parent.id
            WHERE child.active = TRUE AND child.org_type = $1
          )
          SELECT id FROM tree
          `,
          [orgType, actorId],
        )
      : await control.query(
          `
          SELECT id
          FROM oversight_organisations
          WHERE org_type = $1 AND active = TRUE
          `,
          [orgType],
        );
    if (!orgs.length) {
      return [];
    }

    // Privacy-preserving: only counts from tenant DBs scoped to the managed subtree (INV-13).
    // Empty oversight_org_tenant_scopes ⇒ empty result — never fall back to all tenants.
    // Prefer the most specific scoping org jurisdiction (LGEA over State) for map rollups.
    const orgIds = orgs.map((org: { id: string }) => String(org.id));
    const links = (await control.query(
      `
      SELECT DISTINCT ON (s.tenant_id)
        s.tenant_id,
        o.jurisdiction_code,
        o.hierarchy_rank
      FROM oversight_org_tenant_scopes s
      INNER JOIN oversight_organisations o ON o.id = s.organisation_id
      WHERE s.organisation_id = ANY($1::uuid[])
      ORDER BY s.tenant_id, o.hierarchy_rank DESC NULLS LAST, length(COALESCE(o.jurisdiction_code, '')) DESC
      `,
      [orgIds],
    )) as Array<{ tenant_id: string; jurisdiction_code: string | null; hierarchy_rank: number }>;
    const scopedTenantIds = new Set<string>();
    const scopeJurisdictionByTenant = new Map<string, string>();
    for (const link of links) {
      const tenantId = String(link.tenant_id);
      scopedTenantIds.add(tenantId);
      if (link.jurisdiction_code) {
        scopeJurisdictionByTenant.set(tenantId, String(link.jurisdiction_code));
      }
    }

    const snapshots: OversightSchoolSnapshot[] = [];
    if (scopedTenantIds.size === 0 && orgIds.length) {
      this.logger.warn(
        `Oversight ${orgType} tree has ${orgIds.length} orgs but no tenant scopes — dashboard counts will be empty`,
      );
    }
    for (const tenantId of scopedTenantIds) {
      try {
        const ds = await this.tenantRuntime.getDataSource(tenantId);
        let slug = tenantId;
        let name = tenantId;
        let schoolType = 'government';
        try {
          const tenant = await control.query(
            `
            SELECT slug, display_name, COALESCE(school_type, 'government') AS school_type
            FROM tenants
            WHERE id = $1
            `,
            [tenantId],
          );
          slug = String(tenant[0]?.slug ?? tenantId);
          name = String(tenant[0]?.display_name ?? slug);
          schoolType = String(tenant[0]?.school_type ?? 'government');
        } catch {
          const tenant = await control.query(`SELECT slug, display_name FROM tenants WHERE id = $1`, [
            tenantId,
          ]);
          slug = String(tenant[0]?.slug ?? tenantId);
          name = String(tenant[0]?.display_name ?? slug);
        }
        let jurisdictionCode: string | null = scopeJurisdictionByTenant.get(tenantId) ?? null;
        try {
          const jurisdictionRows = (await ds.query(
            `
            SELECT value_json #>> '{}' AS code
            FROM settings
            WHERE key = 'organization.jurisdiction_code'
              AND scope_type = 'tenant'
              AND is_active
            ORDER BY revision DESC
            LIMIT 1
            `,
          )) as Array<{ code: string | null }>;
          const raw = jurisdictionRows[0]?.code ? String(jurisdictionRows[0].code).trim() : '';
          const settingCode = raw && raw !== '""' ? raw : null;
          // Prefer more specific LGEA code from the scoping org when the school only has state code.
          if (
            settingCode &&
            (!jurisdictionCode ||
              settingCode.length > jurisdictionCode.length ||
              (settingCode.startsWith(jurisdictionCode) && settingCode !== jurisdictionCode))
          ) {
            jurisdictionCode = settingCode;
          } else if (!jurisdictionCode) {
            jurisdictionCode = settingCode;
          }
        } catch {
          // keep scopeJurisdictionByTenant
        }
        if (!jurisdictionCode) {
          // Infer coarse area from slug when settings are unset (demo / early tenants).
          if (/gusau/i.test(slug) || /gusau/i.test(name)) {
            jurisdictionCode = 'NG-ZA-GUS';
          } else if (/kaura/i.test(slug) || /kaura/i.test(name)) {
            jurisdictionCode = 'NG-ZA-KNM';
          } else if (/talata|mafara/i.test(slug) || /talata|mafara/i.test(name)) {
            jurisdictionCode = 'NG-ZA-TMF';
          } else if (/zamfara|za-/i.test(slug)) {
            jurisdictionCode = 'NG-ZA';
          } else if (/kaduna|kd-/i.test(slug) || /kaduna|kd-/i.test(name)) {
            jurisdictionCode = 'NG-KD';
          }
        }
        const students = await this.countSql(
          ds,
          `SELECT COUNT(*)::text AS count FROM students WHERE status IN ('active', 'prospect')`,
        );
        const staff = await this.countSql(
          ds,
          `SELECT COUNT(*)::text AS count FROM staff_users WHERE status = 'active'`,
        );
        let studentsWithDisability = 0;
        let staffWithDisability = 0;
        try {
          studentsWithDisability = await this.countSql(
            ds,
            `SELECT COUNT(*)::text AS count FROM students WHERE status IN ('active', 'prospect') AND has_disability = TRUE`,
          );
          staffWithDisability = await this.countSql(
            ds,
            `SELECT COUNT(*)::text AS count FROM staff_users WHERE status = 'active' AND has_disability = TRUE`,
          );
        } catch {
          studentsWithDisability = 0;
          staffWithDisability = 0;
        }
        const branches = await this.countSql(ds, `SELECT COUNT(*)::text AS count FROM branches`);
        const classes = await this.countSql(
          ds,
          `SELECT COUNT(*)::text AS count FROM academic_classes WHERE status = 'active'`,
        );
        const enrollments = await this.countSql(
          ds,
          `SELECT COUNT(*)::text AS count FROM student_enrollments WHERE status = 'active'`,
        );

        const attendanceParams: unknown[] = [];
        const attendanceWhere: string[] = [];
        if (query.from) {
          attendanceParams.push(query.from);
          attendanceWhere.push(`occurred_at::date >= $${attendanceParams.length}::date`);
        }
        if (query.to) {
          attendanceParams.push(query.to);
          attendanceWhere.push(`occurred_at::date <= $${attendanceParams.length}::date`);
        }
        const attendanceWhereSql = attendanceWhere.length
          ? `WHERE ${attendanceWhere.join(' AND ')}`
          : '';
        const attendanceRows = (await ds.query(
          `
          SELECT event_type, COUNT(*)::text AS count
          FROM attendance_events
          ${attendanceWhereSql}
          GROUP BY event_type
          `,
          attendanceParams,
        )) as Array<{ event_type: string; count: string }>;
        const attendancePresent = Number(
          attendanceRows.find((row) => /present|check.?in/i.test(row.event_type))?.count ??
            attendanceRows.find((row) => row.event_type === 'present')?.count ??
            0,
        );
        const attendanceLate = Number(
          attendanceRows.find((row) => /late/i.test(row.event_type))?.count ?? 0,
        );
        const attendanceAbsent = Number(
          attendanceRows.find((row) => /absent/i.test(row.event_type))?.count ?? 0,
        );
        const attendanceTotal = attendanceRows.reduce((sum, row) => sum + Number(row.count), 0);

        const feeInvoiceParams: unknown[] = [];
        const feeInvoiceWhere: string[] = [];
        if (query.from) {
          feeInvoiceParams.push(query.from);
          feeInvoiceWhere.push(`issued_on >= $${feeInvoiceParams.length}::date`);
        }
        if (query.to) {
          feeInvoiceParams.push(query.to);
          feeInvoiceWhere.push(`issued_on <= $${feeInvoiceParams.length}::date`);
        }
        const feeInvoiceWhereSql = feeInvoiceWhere.length
          ? `WHERE ${feeInvoiceWhere.join(' AND ')}`
          : '';
        const feeInvoicedMinor = await this.countSql(
          ds,
          `SELECT COALESCE(SUM(amount_minor), 0)::text AS count FROM fee_invoices ${feeInvoiceWhereSql}`,
          feeInvoiceParams,
        );

        const feePaymentParams: unknown[] = [];
        const feePaymentWhere: string[] = [];
        if (query.from) {
          feePaymentParams.push(query.from);
          feePaymentWhere.push(`paid_at::date >= $${feePaymentParams.length}::date`);
        }
        if (query.to) {
          feePaymentParams.push(query.to);
          feePaymentWhere.push(`paid_at::date <= $${feePaymentParams.length}::date`);
        }
        const feePaymentWhereSql = feePaymentWhere.length
          ? `WHERE ${feePaymentWhere.join(' AND ')}`
          : '';
        const feeCollectedMinor = await this.countSql(
          ds,
          `SELECT COALESCE(SUM(amount_minor), 0)::text AS count FROM fee_payments ${feePaymentWhereSql}`,
          feePaymentParams,
        );

        const examResults = await this.countSql(
          ds,
          `SELECT COUNT(*)::text AS count FROM exam_results`,
        );
        const examLocked = await this.countSql(
          ds,
          `SELECT COUNT(*)::text AS count FROM exam_results WHERE locked = TRUE`,
        );
        const lmsCourses = await this.countSql(
          ds,
          `SELECT COUNT(*)::text AS count FROM lms_courses`,
        );
        const lmsAssignments = await this.countSql(
          ds,
          `SELECT COUNT(*)::text AS count FROM lms_assignments`,
        );
        let studentsFemale = 0;
        let studentsMale = 0;
        try {
          studentsFemale = await this.countSql(
            ds,
            `SELECT COUNT(*)::text AS count FROM students WHERE status IN ('active', 'prospect') AND gender = 'female'`,
          );
          studentsMale = await this.countSql(
            ds,
            `SELECT COUNT(*)::text AS count FROM students WHERE status IN ('active', 'prospect') AND gender = 'male'`,
          );
        } catch {
          studentsFemale = 0;
          studentsMale = 0;
        }
        let fieldInspectionVisits = 0;
        try {
          fieldInspectionVisits = await this.countSql(
            ds,
            `SELECT COUNT(*)::text AS count FROM field_inspection_visits`,
          );
        } catch {
          fieldInspectionVisits = 0;
        }
        const schoolPresentRate =
          attendanceTotal > 0 ? attendancePresent / attendanceTotal : 1;
        const atRiskSchoolRate = schoolPresentRate < 0.6 ? 100 : 0;

        snapshots.push({
          tenantId,
          tenantSlug: slug,
          tenantName: name,
          jurisdictionCode,
          schoolType,
          students,
          staff,
          studentsWithDisability,
          staffWithDisability,
          branches,
          classes,
          enrollments,
          attendancePresent,
          attendanceLate,
          attendanceAbsent,
          attendanceTotal,
          feeInvoicedMinor,
          feeCollectedMinor,
          examResults,
          examLocked,
          lmsCourses,
          lmsAssignments,
          studentsFemale,
          studentsMale,
          fieldInspectionVisits,
          atRiskSchoolRate,
        });
      } catch (error) {
        // Tenant DB unavailable or missing optional tables — skip without leaking school PII.
        this.logger.warn(
          `Oversight snapshot skipped for tenant ${tenantId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    return snapshots;
  }

  /**
   * Dashboard geography level from the actor's direct membership (not descendants).
   * FMO → federal (state rollups + Nigeria map); state/UBEC/SUBEB → LGA; LGEA → LGA.
   */
  private resolveActorDashboardScope(
    orgType: 'government' | 'ngo',
    organisations: Array<{
      jurisdictionCode: string | null;
      hierarchyRank: number;
      directMember: boolean;
    }>,
  ): {
    level: 'federal' | 'state' | 'lgea' | 'programme';
    primaryJurisdiction: string | null;
    mapVariant: 'nigeria' | 'zamfara' | 'state' | 'plane';
  } {
    if (orgType === 'ngo') {
      const member = organisations.find((org) => org.directMember) ?? organisations[0];
      const code = member?.jurisdictionCode?.trim().toUpperCase() || null;
      const state = code?.match(/^(NG-[A-Z]{2})(?:-|$)/)?.[1] ?? null;
      return {
        level: 'programme',
        primaryJurisdiction: code,
        mapVariant: state === 'NG-ZA' ? 'zamfara' : state ? 'state' : 'plane',
      };
    }
    const members = organisations.filter((org) => org.directMember);
    const rank = Math.min(
      ...members.map((org) => Number(org.hierarchyRank ?? 100)),
      100,
    );
    const member = members.sort(
      (a, b) => Number(a.hierarchyRank ?? 100) - Number(b.hierarchyRank ?? 100),
    )[0];
    const code = member?.jurisdictionCode?.trim().toUpperCase() || null;
    if (rank <= 10 || code === 'NG') {
      return { level: 'federal', primaryJurisdiction: 'NG', mapVariant: 'nigeria' };
    }
    const state = code?.match(/^(NG-[A-Z]{2})(?:-|$)/)?.[1] ?? null;
    if (rank <= 40) {
      return {
        level: 'state',
        primaryJurisdiction: state || code,
        mapVariant: state === 'NG-ZA' ? 'zamfara' : state ? 'state' : 'plane',
      };
    }
    return {
      level: 'lgea',
      primaryJurisdiction: code,
      mapVariant: state === 'NG-ZA' ? 'zamfara' : state ? 'state' : 'plane',
    };
  }

  private jurisdictionRollupCode(
    raw: string | null | undefined,
    level: 'federal' | 'state' | 'lgea' | 'programme',
  ) {
    const code = (raw || 'unknown').trim().toUpperCase() || 'unknown';
    if (level !== 'federal' || code === 'unknown' || code === 'NG') {
      return code;
    }
    const state = code.match(/^(NG-[A-Z]{2})(?:-|$)/)?.[1];
    return state || code;
  }

  private jurisdictionDisplayName(code: string) {
    const labels: Record<string, string> = {
      NG: 'Federal (Nigeria)',
      'NG-AB': 'Abia State',
      'NG-AD': 'Adamawa State',
      'NG-AK': 'Akwa Ibom State',
      'NG-AN': 'Anambra State',
      'NG-BA': 'Bauchi State',
      'NG-BY': 'Bayelsa State',
      'NG-BE': 'Benue State',
      'NG-BO': 'Borno State',
      'NG-CR': 'Cross River State',
      'NG-DE': 'Delta State',
      'NG-EB': 'Ebonyi State',
      'NG-ED': 'Edo State',
      'NG-EK': 'Ekiti State',
      'NG-EN': 'Enugu State',
      'NG-FC': 'FCT',
      'NG-GO': 'Gombe State',
      'NG-IM': 'Imo State',
      'NG-JI': 'Jigawa State',
      'NG-KD': 'Kaduna State',
      'NG-KN': 'Kano State',
      'NG-KT': 'Katsina State',
      'NG-KE': 'Kebbi State',
      'NG-KO': 'Kogi State',
      'NG-KW': 'Kwara State',
      'NG-LA': 'Lagos State',
      'NG-NA': 'Nasarawa State',
      'NG-NI': 'Niger State',
      'NG-OG': 'Ogun State',
      'NG-ON': 'Ondo State',
      'NG-OS': 'Osun State',
      'NG-OY': 'Oyo State',
      'NG-PL': 'Plateau State',
      'NG-RI': 'Rivers State',
      'NG-SO': 'Sokoto State',
      'NG-TA': 'Taraba State',
      'NG-YO': 'Yobe State',
      'NG-ZA': 'Zamfara State',
      'NG-ZA-GUS': 'Gusau LGA',
      'NG-ZA-KNM': 'Kaura Namoda LGA',
      'NG-ZA-TMF': 'Talata Mafara LGA',
      'NG-KD-MET': 'Kaduna Metropolitan LGA',
    };
    return labels[code] || code;
  }

  private rollupJurisdiction(
    snapshots: OversightSchoolSnapshot[],
    level: 'federal' | 'state' | 'lgea' | 'programme' = 'lgea',
  ) {
    const buckets = new Map<
      string,
      { code: string; name: string; schools: number; students: number; staff: number }
    >();
    for (const row of snapshots) {
      const code = this.jurisdictionRollupCode(row.jurisdictionCode, level);
      const existing = buckets.get(code) ?? {
        code,
        name: this.jurisdictionDisplayName(code),
        schools: 0,
        students: 0,
        staff: 0,
      };
      existing.schools += 1;
      existing.students += row.students;
      existing.staff += row.staff;
      buckets.set(code, existing);
    }
    return [...buckets.values()].sort((a, b) => b.students - a.students);
  }

  private rollupSchoolType(snapshots: OversightSchoolSnapshot[]) {
    const labels: Record<string, string> = {
      government: 'Government',
      private: 'Private',
      faith_based: 'Faith-based',
      community: 'Community',
      other: 'Other',
    };
    const buckets = new Map<
      string,
      { code: string; name: string; schools: number; students: number; staff: number }
    >();
    for (const row of snapshots) {
      const code = row.schoolType || 'other';
      const existing = buckets.get(code) ?? {
        code,
        name: labels[code] || code,
        schools: 0,
        students: 0,
        staff: 0,
      };
      existing.schools += 1;
      existing.students += row.students;
      existing.staff += row.staff;
      buckets.set(code, existing);
    }
    return [...buckets.values()].sort((a, b) => b.schools - a.schools || b.students - a.students);
  }

  private async countSql(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    sql: string,
    params: unknown[] = [],
  ) {
    try {
      const rows = (await ds.query(sql, params)) as Array<{ count: string }>;
      return Number(rows[0]?.count ?? 0);
    } catch {
      return 0;
    }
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
    const byGender = (await ds.query(
      `SELECT gender, COUNT(*)::text AS count FROM students ${whereSql} GROUP BY gender`,
      params,
    )) as Array<{ gender: string; count: string }>;
    const disabilityWhere = where.length
      ? `${whereSql} AND has_disability = TRUE`
      : `WHERE has_disability = TRUE`;
    let byDisability: Array<{ disability_category: string; count: string }> = [];
    try {
      byDisability = (await ds.query(
        `
        SELECT COALESCE(disability_category, 'unspecified') AS disability_category, COUNT(*)::text AS count
        FROM students
        ${disabilityWhere}
        GROUP BY disability_category
        `,
        params,
      )) as Array<{ disability_category: string; count: string }>;
    } catch {
      byDisability = [];
    }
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

    const series: ReportSeriesPoint[] = [
      ...byStatus.map((row) => ({
        key: `status:${row.status}`,
        label: `Status · ${row.status}`,
        value: Number(row.count),
      })),
      ...byGender.map((row) => ({
        key: `gender:${row.gender}`,
        label: `Gender · ${row.gender}`,
        value: Number(row.count),
      })),
      ...byDisability.map((row) => ({
        key: `disability:${row.disability_category}`,
        label: `Disability · ${row.disability_category}`,
        value: Number(row.count),
      })),
    ];
    const totals = {
      students: byStatus.reduce((sum, row) => sum + Number(row.count), 0),
      openAdmissions: Number(openAdmissions[0]?.count ?? 0),
      branches: byBranch.length,
      studentsWithDisability: byDisability.reduce((sum, row) => sum + Number(row.count), 0),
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
    const byGender = (await ds.query(
      `SELECT gender, COUNT(*)::text AS count FROM staff_users ${whereSql} GROUP BY gender`,
      params,
    )) as Array<{ gender: string; count: string }>;
    const byCategory = (await ds.query(
      `
      SELECT staff_category, COUNT(*)::text AS count
      FROM staff_users
      ${whereSql}
      GROUP BY staff_category
      `,
      params,
    )) as Array<{ staff_category: string; count: string }>;
    const disabilityWhere = where.length
      ? `${whereSql} AND has_disability = TRUE`
      : `WHERE has_disability = TRUE`;
    let byDisability: Array<{ disability_category: string; count: string }> = [];
    try {
      byDisability = (await ds.query(
        `
        SELECT COALESCE(disability_category, 'unspecified') AS disability_category, COUNT(*)::text AS count
        FROM staff_users
        ${disabilityWhere}
        GROUP BY disability_category
        `,
        params,
      )) as Array<{ disability_category: string; count: string }>;
    } catch {
      byDisability = [];
    }
    const series = [
      ...byStatus.map((row) => ({
        key: `status:${row.employment_status}`,
        label: `Status · ${row.employment_status}`,
        value: Number(row.count),
      })),
      ...byCategory.map((row) => ({
        key: `category:${row.staff_category}`,
        label: `Category · ${row.staff_category}`,
        value: Number(row.count),
      })),
      ...byGender.map((row) => ({
        key: `gender:${row.gender}`,
        label: `Gender · ${row.gender}`,
        value: Number(row.count),
      })),
      ...byDisability.map((row) => ({
        key: `disability:${row.disability_category}`,
        label: `Disability · ${row.disability_category}`,
        value: Number(row.count),
      })),
    ];
    const totals = {
      staff: byStatus.reduce((sum, row) => sum + Number(row.count), 0),
      staffWithDisability: byDisability.reduce((sum, row) => sum + Number(row.count), 0),
    };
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
      totals.attendancePresent ??
      totals.examResults ??
      totals.classes ??
      totals.feeCollectedMinor ??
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
        jurisdictionCode: query.jurisdictionCode ?? null,
        schoolType: query.schoolType ?? null,
        metrics: query.metrics ?? null,
        seriesMetric: query.seriesMetric ?? null,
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
