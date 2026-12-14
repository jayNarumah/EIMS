/**
 * Permission keys and grant tuples shared by every portal and the API.
 * INV-03: grants remain bound to role-assignment scopes — never union independently.
 * Never authorize by role name.
 */

export const PermissionKeys = {
  PLATFORM_TENANTS_CREATE: 'platform.tenants.create',
  PLATFORM_TENANTS_VIEW: 'platform.tenants.view',
  PLATFORM_TENANTS_LIFECYCLE: 'platform.tenants.lifecycle',
  PLATFORM_TENANTS_IMPERSONATE: 'platform.tenants.impersonate',
  PLATFORM_DOMAINS_MANAGE: 'platform.domains.manage',
  PLATFORM_DOMAINS_SSL: 'platform.domains.ssl',
  PLATFORM_SETTINGS_VIEW: 'platform.settings.view',
  PLATFORM_SETTINGS_UPDATE: 'platform.settings.update',
  PLATFORM_AUDIT_VIEW: 'platform.audit.view',
  PLATFORM_REPORTS_VIEW: 'platform.reports.view',
  PLATFORM_REPORTS_EXPORT: 'platform.reports.export',
  OVERSIGHT_REPORTS_VIEW: 'oversight.reports.view',
  OVERSIGHT_REPORTS_EXPORT: 'oversight.reports.export',
  SETTINGS_VALUES_VIEW: 'settings.values.view',
  SETTINGS_VALUES_UPDATE: 'settings.values.update',
  ORGANIZATION_BRANCHES_VIEW: 'organization.branches.view',
  ORGANIZATION_BRANCHES_CREATE: 'organization.branches.create',
  ORGANIZATION_BRANCHES_UPDATE: 'organization.branches.update',
  ACADEMICS_STRUCTURE_VIEW: 'academics.structure.view',
  ACADEMICS_STRUCTURE_MANAGE: 'academics.structure.manage',
  ACADEMICS_CLASSES_VIEW: 'academics.classes.view',
  ACADEMICS_CLASSES_MANAGE: 'academics.classes.manage',
  ACADEMICS_PROMOTION_MANAGE: 'academics.promotion.manage',
  ACADEMICS_ASSIGNMENTS_VIEW: 'academics.assignments.view',
  ACADEMICS_ASSIGNMENTS_MANAGE: 'academics.assignments.manage',
  STUDENTS_RECORDS_VIEW: 'students.records.view',
  STUDENTS_RECORDS_MANAGE: 'students.records.manage',
  STUDENTS_ADMISSIONS_VIEW: 'students.admissions.view',
  STUDENTS_ADMISSIONS_MANAGE: 'students.admissions.manage',
  STUDENTS_REPORTS_EXPORT: 'students.reports.export',
  HR_STAFF_VIEW: 'hr.staff.view',
  HR_STAFF_MANAGE: 'hr.staff.manage',
  HR_ROLES_ASSIGN: 'hr.roles.assign',
  /** AUTH-02: create/edit custom role templates (permission subset of actor). */
  HR_ROLES_MANAGE: 'hr.roles.manage',
  HR_REPORTS_EXPORT: 'hr.reports.export',
  FAMILY_ACCESS_GRANT: 'family.access.grant',
  FAMILY_ACCESS_VIEW: 'family.access.view',
  REPORTS_CATALOG_VIEW: 'reports.catalog.view',
  REPORTS_RUN: 'reports.run',
  REPORTS_EXPORT: 'reports.export',
  REPORTS_SCHEDULE_MANAGE: 'reports.schedule.manage',
  /** INTG-01: school EMIS aggregate export (no pupil PII dumps). */
  INTEGRATIONS_EMIS_EXPORT: 'integrations.emis.export',
  ATTENDANCE_RECORDS_VIEW: 'attendance.records.view',
  ATTENDANCE_SELF_CHECKIN: 'attendance.self.checkin',
  ATTENDANCE_SELF_CHECKOUT: 'attendance.self.checkout',
  ATTENDANCE_STUDENTS_RECORD: 'attendance.students.record',
  ATTENDANCE_ZONES_CONFIGURE: 'attendance.zones.configure',
  ATTENDANCE_EXCEPTIONS_REVIEW: 'attendance.exceptions.review',
  ATTENDANCE_CORRECTIONS_APPROVE: 'attendance.corrections.approve',
  ATTENDANCE_REPORTS_EXPORT: 'attendance.reports.export',
  ATTENDANCE_CROSSBRANCH_VIEW: 'attendance.crossbranch.view',
  FEES_INVOICES_VIEW: 'fees.invoices.view',
  FEES_INVOICES_MANAGE: 'fees.invoices.manage',
  ACCOUNTING_JOURNALS_VIEW: 'accounting.journals.view',
  ACCOUNTING_JOURNALS_MANAGE: 'accounting.journals.manage',
  ACCOUNTING_BANK_RECON_VIEW: 'accounting.bank_recon.view',
  ACCOUNTING_BANK_RECON_MANAGE: 'accounting.bank_recon.manage',
  PAYROLL_RUNS_VIEW: 'payroll.runs.view',
  PAYROLL_RUNS_MANAGE: 'payroll.runs.manage',
  PAYROLL_RUNS_APPROVE: 'payroll.runs.approve',
  PAYROLL_PAYSLIPS_VIEW: 'payroll.payslips.view',
  PAYROLL_TAX_MANAGE: 'payroll.tax.manage',
  FEES_PAYMENTS_RECORD: 'fees.payments.record',
  FEES_CHECKOUT_INITIATE: 'fees.checkout.initiate',
  FEES_CHECKOUT_VERIFY: 'fees.checkout.verify',
  PAYROLL_PAYOUTS_EXECUTE: 'payroll.payouts.execute',
  OPS_INVENTORY_VIEW: 'ops.inventory.view',
  OPS_INVENTORY_MANAGE: 'ops.inventory.manage',
  OPS_TRANSPORT_VIEW: 'ops.transport.view',
  OPS_TRANSPORT_MANAGE: 'ops.transport.manage',
  OPS_HOSTEL_VIEW: 'ops.hostel.view',
  OPS_HOSTEL_MANAGE: 'ops.hostel.manage',
  OPS_CLINIC_VIEW: 'ops.clinic.view',
  OPS_CLINIC_MANAGE: 'ops.clinic.manage',
  OPS_LIBRARY_VIEW: 'ops.library.view',
  OPS_LIBRARY_MANAGE: 'ops.library.manage',
  OPS_PROCUREMENT_VIEW: 'ops.procurement.view',
  OPS_PROCUREMENT_MANAGE: 'ops.procurement.manage',
  OPS_PROCUREMENT_APPROVE: 'ops.procurement.approve',
  OPS_WEBSITE_VIEW: 'ops.website.view',
  OPS_WEBSITE_MANAGE: 'ops.website.manage',
  HR_RECRUITMENT_VIEW: 'hr.recruitment.view',
  HR_RECRUITMENT_MANAGE: 'hr.recruitment.manage',
  HR_EXIT_MANAGE: 'hr.exit.manage',
  ISLAMIYYAH_RECORDS_VIEW: 'islamiyyah.records.view',
  ISLAMIYYAH_RECORDS_MANAGE: 'islamiyyah.records.manage',
  EXAMS_PAPERS_VIEW: 'exams.papers.view',
  EXAMS_PAPERS_MANAGE: 'exams.papers.manage',
  EXAMS_RESULTS_VIEW: 'exams.results.view',
  EXAMS_RESULTS_MANAGE: 'exams.results.manage',
  EXAMS_RESULTS_APPROVE: 'exams.results.approve',
  EXAMS_SCHEMES_VIEW: 'exams.schemes.view',
  EXAMS_SCHEMES_MANAGE: 'exams.schemes.manage',
  EXAMS_REPORT_CARDS_VIEW: 'exams.report_cards.view',
  EXAMS_REPORT_CARDS_MANAGE: 'exams.report_cards.manage',
  CBT_SESSIONS_VIEW: 'cbt.sessions.view',
  CBT_SESSIONS_MANAGE: 'cbt.sessions.manage',
  CBT_ATTEMPT_TAKE: 'cbt.attempt.take',
  LMS_COURSES_VIEW: 'lms.courses.view',
  LMS_COURSES_MANAGE: 'lms.courses.manage',
  LMS_SUBMISSIONS_VIEW: 'lms.submissions.view',
  LMS_SUBMISSIONS_MANAGE: 'lms.submissions.manage',
  LMS_VIRTUAL_VIEW: 'lms.virtual.view',
  LMS_VIRTUAL_MANAGE: 'lms.virtual.manage',
  CBT_OFFLINE_MANAGE: 'cbt.offline.manage',
  FIELD_VISITS_VIEW: 'field.visits.view',
  FIELD_VISITS_MANAGE: 'field.visits.manage',
  STUDENTS_ADMISSIONS_FAMILY_REVIEW: 'students.admissions.family_review',
  FEES_STRUCTURES_VIEW: 'fees.structures.view',
  FEES_STRUCTURES_MANAGE: 'fees.structures.manage',
  FEES_METHODS_VIEW: 'fees.methods.view',
  FEES_METHODS_MANAGE: 'fees.methods.manage',
  EXPENSES_CLAIMS_VIEW: 'expenses.claims.view',
  EXPENSES_CLAIMS_MANAGE: 'expenses.claims.manage',
  EXPENSES_CLAIMS_APPROVE: 'expenses.claims.approve',
  COMMS_SEND: 'comms.send',
  OFFLINE_SYNC: 'offline.sync',
  FAMILY_NOTICES_VIEW: 'family.notices.view',
  FAMILY_NOTICES_PUBLISH: 'family.notices.publish',
  AUTH_MFA_MANAGE: 'auth.mfa.manage',
  OVERSIGHT_ORGS_MANAGE: 'oversight.orgs.manage',
  OVERSIGHT_ORGS_CREATE: 'oversight.orgs.create',
  DOCUMENTS_LETTERS_VIEW: 'documents.letters.view',
  DOCUMENTS_LETTERS_MANAGE: 'documents.letters.manage',
} as const;

export type PermissionKey = (typeof PermissionKeys)[keyof typeof PermissionKeys];

export type ScopeType =
  | 'institution'
  | 'branch'
  | 'section'
  | 'class_group'
  | 'class'
  | 'own_record'
  | 'jurisdiction'
  | 'programme';

export interface GrantTuple {
  permission: PermissionKey | string;
  scopeType: ScopeType;
  scopeId: string | null;
  constraints?: Record<string, unknown>;
  validFrom?: string;
  validTo?: string | null;
}

export interface PermissionRequirement {
  permission: PermissionKey | string;
  scopeType?: ScopeType;
  scopeId?: string | null;
}

function isGrantCurrentlyValid(grant: GrantTuple, now: Date): boolean {
  if (grant.validFrom) {
    const from = new Date(grant.validFrom);
    if (!Number.isNaN(from.getTime()) && from > now) {
      return false;
    }
  }
  if (grant.validTo) {
    const to = new Date(grant.validTo);
    if (!Number.isNaN(to.getTime()) && to <= now) {
      return false;
    }
  }
  return true;
}

/** Evaluate whether any single grant covers the requested permission + scope. */
export function grantAllows(
  grants: GrantTuple[],
  permission: string,
  resourceScopeType: ScopeType,
  resourceScopeId: string | null,
  now: Date = new Date(),
): boolean {
  return grants.some((grant) => {
    if (grant.permission !== permission) {
      return false;
    }
    if (!isGrantCurrentlyValid(grant, now)) {
      return false;
    }
    if (grant.scopeType === 'institution') {
      return true;
    }
    if (grant.scopeType !== resourceScopeType) {
      return false;
    }
    if (grant.scopeId == null) {
      return resourceScopeId == null;
    }
    return grant.scopeId === resourceScopeId;
  });
}

/** Coarse gate: actor holds the permission under any currently valid grant. */
export function hasPermissionGrant(
  grants: GrantTuple[],
  permission: string,
  now: Date = new Date(),
): boolean {
  return grants.some(
    (grant) => grant.permission === permission && isGrantCurrentlyValid(grant, now),
  );
}

/**
 * Resolve accessible IDs for a scope type.
 * Returns `'all'` when an institution-wide grant exists for the permission.
 */
export function resolveAccessibleScopeIds(
  grants: GrantTuple[],
  permission: string,
  scopeType: ScopeType,
  now: Date = new Date(),
): 'all' | string[] {
  const matching = grants.filter(
    (grant) => grant.permission === permission && isGrantCurrentlyValid(grant, now),
  );
  if (matching.some((grant) => grant.scopeType === 'institution')) {
    return 'all';
  }
  return matching
    .filter((grant) => grant.scopeType === scopeType && grant.scopeId != null)
    .map((grant) => grant.scopeId as string);
}

export function requirePermission(
  permission: PermissionKey | string,
  scopeType: ScopeType = 'institution',
  scopeId: string | null = null,
): PermissionRequirement {
  return { permission, scopeType, scopeId };
}
