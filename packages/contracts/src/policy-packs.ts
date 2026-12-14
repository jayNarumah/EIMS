/** Optional features a school type may hide by default (staff can opt in via Settings). */
export const PolicyFeatureKeys = {
  islamiyyah: 'modules.islamiyyah.enabled',
  hostel: 'modules.ops.hostel.enabled',
  clinic: 'modules.ops.clinic.enabled',
  library: 'modules.ops.library.enabled',
  procurement: 'modules.ops.procurement.enabled',
  website: 'modules.ops.website.enabled',
  payroll: 'modules.payroll.enabled',
  accounting: 'modules.accounting.enabled',
  expenses: 'modules.expenses.enabled',
  lms: 'modules.lms.enabled',
  cbt: 'modules.cbt.enabled',
  tvet: 'academics.tvet.enabled',
  inspectionCadence: 'policies.inspection.cadence_days',
  feeDisclosure: 'policies.fee.disclosure',
} as const;

export type PolicyFeatureKey = (typeof PolicyFeatureKeys)[keyof typeof PolicyFeatureKeys];

export type PolicySchoolType = 'government' | 'private' | 'faith_based' | 'community' | 'other';

/** Plan module keys that a pack may withhold even when the subscription includes them. */
export const OPTIONAL_PLAN_MODULES = [
  'modules.islamiyyah',
  'modules.lms',
  'modules.cbt',
  'modules.expenses',
  'modules.accounting',
  'modules.payroll',
] as const;

export const FEATURE_TO_PLAN_MODULE: Partial<Record<string, string>> = {
  [PolicyFeatureKeys.islamiyyah]: 'modules.islamiyyah',
  [PolicyFeatureKeys.lms]: 'modules.lms',
  [PolicyFeatureKeys.cbt]: 'modules.cbt',
  [PolicyFeatureKeys.expenses]: 'modules.expenses',
  [PolicyFeatureKeys.accounting]: 'modules.accounting',
  [PolicyFeatureKeys.payroll]: 'modules.payroll',
};

export interface SchoolTypePolicyPack {
  schoolType: PolicySchoolType;
  label: string;
  summary: string;
  /** Defaults for optional domains. History is never deleted when these flip. */
  features: Record<string, boolean | number | string>;
}

const CORE_CAMPUS_OFF = {
  [PolicyFeatureKeys.hostel]: false,
  [PolicyFeatureKeys.clinic]: false,
  [PolicyFeatureKeys.library]: false,
  [PolicyFeatureKeys.procurement]: false,
  [PolicyFeatureKeys.website]: false,
};

export const SCHOOL_TYPE_POLICY_PACKS: Record<PolicySchoolType, SchoolTypePolicyPack> = {
  government: {
    schoolType: 'government',
    label: 'Government school',
    summary: 'Enrolment, attendance, exams and statutory fees. Boarding, clinic and public site stay off until you enable them.',
    features: {
      [PolicyFeatureKeys.islamiyyah]: false,
      ...CORE_CAMPUS_OFF,
      [PolicyFeatureKeys.library]: true,
      [PolicyFeatureKeys.payroll]: true,
      [PolicyFeatureKeys.accounting]: true,
      [PolicyFeatureKeys.expenses]: true,
      [PolicyFeatureKeys.lms]: true,
      [PolicyFeatureKeys.cbt]: true,
      [PolicyFeatureKeys.tvet]: false,
      [PolicyFeatureKeys.inspectionCadence]: 30,
      [PolicyFeatureKeys.feeDisclosure]: 'statutory',
    },
  },
  private: {
    schoolType: 'private',
    label: 'Private school',
    summary: 'Full campus operations, fees and learning. Islamiyyah stays optional.',
    features: {
      [PolicyFeatureKeys.islamiyyah]: false,
      [PolicyFeatureKeys.hostel]: true,
      [PolicyFeatureKeys.clinic]: true,
      [PolicyFeatureKeys.library]: true,
      [PolicyFeatureKeys.procurement]: true,
      [PolicyFeatureKeys.website]: true,
      [PolicyFeatureKeys.payroll]: true,
      [PolicyFeatureKeys.accounting]: true,
      [PolicyFeatureKeys.expenses]: true,
      [PolicyFeatureKeys.lms]: true,
      [PolicyFeatureKeys.cbt]: true,
      [PolicyFeatureKeys.tvet]: false,
      [PolicyFeatureKeys.inspectionCadence]: 90,
      [PolicyFeatureKeys.feeDisclosure]: 'itemised',
    },
  },
  faith_based: {
    schoolType: 'faith_based',
    label: 'Faith-based school',
    summary: 'Islamiyyah and boarding on. Procurement stays off unless you need it.',
    features: {
      [PolicyFeatureKeys.islamiyyah]: true,
      [PolicyFeatureKeys.hostel]: true,
      [PolicyFeatureKeys.clinic]: true,
      [PolicyFeatureKeys.library]: true,
      [PolicyFeatureKeys.procurement]: false,
      [PolicyFeatureKeys.website]: true,
      [PolicyFeatureKeys.payroll]: true,
      [PolicyFeatureKeys.accounting]: true,
      [PolicyFeatureKeys.expenses]: true,
      [PolicyFeatureKeys.lms]: true,
      [PolicyFeatureKeys.cbt]: true,
      [PolicyFeatureKeys.tvet]: false,
      [PolicyFeatureKeys.inspectionCadence]: 60,
      [PolicyFeatureKeys.feeDisclosure]: 'itemised',
    },
  },
  community: {
    schoolType: 'community',
    label: 'Community school',
    summary: 'Directory, attendance and fees. Payroll, LMS and campus extras stay off until needed.',
    features: {
      [PolicyFeatureKeys.islamiyyah]: false,
      ...CORE_CAMPUS_OFF,
      [PolicyFeatureKeys.library]: true,
      [PolicyFeatureKeys.payroll]: false,
      [PolicyFeatureKeys.accounting]: false,
      [PolicyFeatureKeys.expenses]: false,
      [PolicyFeatureKeys.lms]: false,
      [PolicyFeatureKeys.cbt]: false,
      [PolicyFeatureKeys.tvet]: false,
      [PolicyFeatureKeys.inspectionCadence]: 45,
      [PolicyFeatureKeys.feeDisclosure]: 'summary',
    },
  },
  other: {
    schoolType: 'other',
    label: 'Other institution',
    summary: 'Core school operations. Enable extras only when the campus uses them.',
    features: {
      [PolicyFeatureKeys.islamiyyah]: false,
      ...CORE_CAMPUS_OFF,
      [PolicyFeatureKeys.library]: true,
      [PolicyFeatureKeys.payroll]: true,
      [PolicyFeatureKeys.accounting]: true,
      [PolicyFeatureKeys.expenses]: true,
      [PolicyFeatureKeys.lms]: true,
      [PolicyFeatureKeys.cbt]: true,
      [PolicyFeatureKeys.tvet]: false,
      [PolicyFeatureKeys.inspectionCadence]: 60,
      [PolicyFeatureKeys.feeDisclosure]: 'summary',
    },
  },
};

export function policyPackFor(schoolType: string | null | undefined): SchoolTypePolicyPack {
  const key = (schoolType || 'government') as PolicySchoolType;
  return SCHOOL_TYPE_POLICY_PACKS[key] ?? SCHOOL_TYPE_POLICY_PACKS.government;
}

export function isTruthySetting(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}
