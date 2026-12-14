/** NAV-01: grant-driven school menu catalog (no privileged items without permissions). */

export type SchoolNavIcon =
  | 'home'
  | 'people'
  | 'heart'
  | 'book'
  | 'chart'
  | 'monitor'
  | 'card'
  | 'mail'
  | 'building';

export interface SchoolNavItem {
  path: string;
  label: string;
  icon: SchoolNavIcon;
  /** Any of these permissions unlocks the item. */
  permissions: string[];
  /** Optional institution module flag that must be true. */
  requireFlag?: 'lms' | 'cbt' | 'islamiyyah' | 'financeOps' | 'campusOps';
  /** When set with requireFlag, permission OR-groups still apply. */
  exact?: boolean;
}

export const SCHOOL_NAV_CATALOG: SchoolNavItem[] = [
  { path: '/', label: 'Dashboard', icon: 'home', permissions: [], exact: true },
  {
    path: '/people',
    label: 'Students',
    icon: 'people',
    permissions: ['students.records.view', 'students.admissions.view'],
  },
  { path: '/staff', label: 'Staff', icon: 'heart', permissions: ['hr.staff.view'] },
  {
    path: '/academics',
    label: 'Academics',
    icon: 'book',
    permissions: ['academics.structure.view', 'academics.classes.view'],
  },
  {
    path: '/assessments',
    label: 'Assessments',
    icon: 'chart',
    permissions: [
      'academics.assignments.view',
      'academics.assignments.manage',
      'exams.schemes.view',
      'exams.results.view',
      'exams.results.manage',
      'exams.results.approve',
      'exams.report_cards.view',
      'exams.report_cards.manage',
    ],
  },
  {
    path: '/learning',
    label: 'Learning',
    icon: 'monitor',
    permissions: [
      'exams.papers.view',
      'exams.results.view',
      'exams.results.manage',
      'exams.report_cards.view',
      'exams.report_cards.manage',
      'lms.courses.view',
      'lms.submissions.view',
      'lms.submissions.manage',
      'islamiyyah.records.view',
      'cbt.sessions.view',
      'cbt.sessions.manage',
      'cbt.attempt.take',
      'comms.send',
      'offline.sync',
    ],
  },
  {
    path: '/fees',
    label: 'Fees',
    icon: 'card',
    permissions: [
      'fees.invoices.view',
      'fees.structures.view',
      'fees.methods.view',
      'fees.checkout.initiate',
      'fees.payments.record',
    ],
  },
  {
    path: '/attendance',
    label: 'Attendance',
    icon: 'people',
    permissions: [
      'attendance.records.view',
      'attendance.students.record',
      'attendance.zones.configure',
      'attendance.self.checkin',
      'attendance.self.checkout',
    ],
  },
  {
    path: '/documents',
    label: 'Documents',
    icon: 'mail',
    permissions: ['documents.letters.view', 'documents.letters.manage'],
  },
  {
    path: '/operations',
    label: 'Operations',
    icon: 'building',
    permissions: [
      'expenses.claims.view',
      'accounting.journals.view',
      'payroll.runs.view',
      'payroll.payouts.execute',
      'ops.inventory.view',
      'ops.transport.view',
      'ops.transport.manage',
    ],
  },
  {
    path: '/campus',
    label: 'Campus',
    icon: 'building',
    permissions: [
      'ops.hostel.view',
      'ops.clinic.view',
      'ops.library.view',
      'ops.procurement.view',
      'ops.website.view',
    ],
    requireFlag: 'campusOps',
  },
  {
    path: '/reports',
    label: 'Reports',
    icon: 'chart',
    permissions: ['reports.catalog.view', 'reports.run'],
  },
  {
    path: '/branches',
    label: 'Branches',
    icon: 'building',
    permissions: ['organization.branches.view'],
  },
  {
    path: '/audit',
    label: 'Audit',
    icon: 'chart',
    permissions: ['settings.values.view', 'settings.values.update'],
  },
  {
    path: '/settings',
    label: 'Settings',
    icon: 'card',
    permissions: ['settings.values.view', 'settings.values.update'],
  },
];

export interface SchoolNavFlags {
  lms: boolean;
  cbt: boolean;
  islamiyyah: boolean;
  financeOps: boolean;
  campusOps: boolean;
}

export function filterSchoolNav(
  hasPermission: (permission: string) => boolean,
  flags: SchoolNavFlags,
): SchoolNavItem[] {
  return SCHOOL_NAV_CATALOG.filter((item) => {
    if (item.requireFlag && !flags[item.requireFlag]) {
      return false;
    }
    if (!item.permissions.length) {
      return true;
    }
    // Learning: module-gated permissions still need the matching flag when present.
    if (item.path === '/learning') {
      const base =
        hasPermission('exams.papers.view') ||
        hasPermission('exams.results.view') ||
        hasPermission('exams.results.manage') ||
        hasPermission('exams.report_cards.view') ||
        hasPermission('exams.report_cards.manage') ||
        hasPermission('comms.send') ||
        hasPermission('offline.sync');
      const lms =
        flags.lms &&
        (hasPermission('lms.courses.view') ||
          hasPermission('lms.submissions.view') ||
          hasPermission('lms.submissions.manage'));
      const islamiyyah = flags.islamiyyah && hasPermission('islamiyyah.records.view');
      const cbt =
        flags.cbt &&
        (hasPermission('cbt.sessions.view') ||
          hasPermission('cbt.sessions.manage') ||
          hasPermission('cbt.attempt.take'));
      return base || lms || islamiyyah || cbt;
    }
    if (item.path === '/operations') {
      const finance =
        flags.financeOps &&
        (hasPermission('expenses.claims.view') ||
          hasPermission('accounting.journals.view') ||
          hasPermission('payroll.runs.view') ||
          hasPermission('payroll.payouts.execute'));
      const ops =
        hasPermission('ops.inventory.view') ||
        hasPermission('ops.transport.view') ||
        hasPermission('ops.transport.manage');
      return finance || ops;
    }
    return item.permissions.some((permission) => hasPermission(permission));
  });
}
