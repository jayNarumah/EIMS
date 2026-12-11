import { z } from 'zod';

/** Money as integer minor units + ISO currency (API contract convention). */
export const MoneySchema = z.object({
  amountMinor: z.number().int(),
  currency: z.string().length(3),
});
export type Money = z.infer<typeof MoneySchema>;

export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.string(),
  timestamp: z.string().datetime(),
  checks: z
    .record(
      z.object({
        status: z.enum(['ok', 'error']),
        detail: z.string().optional(),
      }),
    )
    .optional(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const TenantStatusSchema = z.enum([
  'requested',
  'provisioning',
  'validating',
  'active',
  'failed',
  'suspended',
  'archived',
]);
export type TenantStatus = z.infer<typeof TenantStatusSchema>;

/** Ownership / registration category for a school tenant. */
export const SchoolTypeSchema = z.enum([
  'government',
  'private',
  'faith_based',
  'community',
  'other',
]);
export type SchoolType = z.infer<typeof SchoolTypeSchema>;

export const SCHOOL_TYPE_LABELS: Record<SchoolType, string> = {
  government: 'Government',
  private: 'Private',
  faith_based: 'Faith-based',
  community: 'Community',
  other: 'Other',
};

export const CreateTenantRequestSchema = z.object({
  slug: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'slug must be lowercase alphanumeric with hyphens'),
  displayName: z.string().min(2).max(255),
  /** Optional. When omitted, platform assigns `{slug}.{TENANT_BASE_DOMAIN}`. */
  primaryHostname: z.string().min(3).max(255).optional(),
  planCode: z.string().min(1).max(64).optional().default('starter'),
  schoolType: SchoolTypeSchema.optional().default('government'),
});
/** Input shape — `schoolType` may be omitted (defaults to government on parse). */
export type CreateTenantRequest = z.input<typeof CreateTenantRequestSchema>;

export const UpdateTenantSchoolTypeRequestSchema = z.object({
  schoolType: SchoolTypeSchema,
});
export type UpdateTenantSchoolTypeRequest = z.infer<typeof UpdateTenantSchoolTypeRequestSchema>;

export const TenantSummarySchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  displayName: z.string(),
  status: TenantStatusSchema,
  primaryHostname: z.string().nullable(),
  planCode: z.string().nullable(),
  schoolType: SchoolTypeSchema,
  schemaVersion: z.string().nullable(),
  createdAt: z.string().datetime(),
});
export type TenantSummary = z.infer<typeof TenantSummarySchema>;

export const TenantLifecycleActionSchema = z.enum(['suspend', 'restore', 'archive']);
export type TenantLifecycleAction = z.infer<typeof TenantLifecycleActionSchema>;

export const TenantLifecycleRequestSchema = z.object({
  action: TenantLifecycleActionSchema,
  reason: z.string().min(3).max(500).optional(),
});
export type TenantLifecycleRequest = z.infer<typeof TenantLifecycleRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(8).max(200),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const AuthUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string(),
  permissions: z.array(z.string()),
  /** Platform oversight desks this user may open (membership-scoped). */
  oversightSurfaces: z.array(z.enum(['government', 'ngo'])).default([]),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const LoginResponseSchema = z.object({
  accessToken: z.string().min(20).optional(),
  expiresAt: z.string().datetime().optional(),
  user: AuthUserSchema.optional(),
  mfaRequired: z.boolean().optional(),
  mfaToken: z.string().min(20).optional(),
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const PasskeyCredentialSummarySchema = z.object({
  id: z.string().uuid(),
  nickname: z.string().nullable(),
  deviceType: z.string().nullable(),
  backedUp: z.boolean(),
  createdAt: z.string().datetime(),
  lastUsedAt: z.string().datetime().nullable(),
});
export type PasskeyCredentialSummary = z.infer<typeof PasskeyCredentialSummarySchema>;

export const PasskeyRegisterVerifyRequestSchema = z.object({
  response: z.record(z.unknown()),
  nickname: z.string().max(80).optional(),
});
export type PasskeyRegisterVerifyRequest = z.infer<typeof PasskeyRegisterVerifyRequestSchema>;

export const PasskeyLoginOptionsRequestSchema = z.object({
  email: z.string().email().max(320).optional(),
});
export type PasskeyLoginOptionsRequest = z.infer<typeof PasskeyLoginOptionsRequestSchema>;

export const PasskeyLoginVerifyRequestSchema = z.object({
  response: z.record(z.unknown()),
});
export type PasskeyLoginVerifyRequest = z.infer<typeof PasskeyLoginVerifyRequestSchema>;

export const SettingValueSchema = z.object({
  id: z.string().uuid(),
  key: z.string(),
  scopeType: z.string(),
  scopeId: z.string().uuid().nullable(),
  value: z.unknown(),
  valueType: z.string(),
  revision: z.number().int(),
  schemaVersion: z.number().int(),
  isLocked: z.boolean(),
  updatedAt: z.string().datetime(),
});
export type SettingValue = z.infer<typeof SettingValueSchema>;

export const UpdateSettingRequestSchema = z.object({
  value: z.unknown(),
  valueType: z.enum(['object', 'string', 'number', 'boolean', 'array']).optional(),
  scopeType: z.enum(['tenant', 'branch', 'section', 'class_group', 'class', 'programme']).optional(),
  scopeId: z.string().uuid().nullable().optional(),
});
export type UpdateSettingRequest = z.infer<typeof UpdateSettingRequestSchema>;

export const BranchStatusSchema = z.enum(['active', 'inactive', 'archived']);
export type BranchStatus = z.infer<typeof BranchStatusSchema>;

export const CreateBranchRequestSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'code must be lowercase alphanumeric with hyphens'),
  name: z.string().min(2).max(255),
  addressLine: z.string().max(500).optional(),
  city: z.string().max(128).optional(),
  stateCode: z.string().max(64).optional(),
});
export type CreateBranchRequest = z.infer<typeof CreateBranchRequestSchema>;

export const BranchSummarySchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  status: BranchStatusSchema,
  addressLine: z.string().nullable(),
  city: z.string().nullable(),
  stateCode: z.string().nullable(),
  /** From the branch’s primary attendance geofence when configured. */
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  geofenceRadiusMeters: z.number().int().positive().nullable().optional(),
  createdAt: z.string().datetime(),
});
export type BranchSummary = z.infer<typeof BranchSummarySchema>;

/** Platform map pin for a school tenant (campus centroid). */
export const SchoolMapLocationSchema = z.object({
  tenantId: z.string().uuid(),
  slug: z.string(),
  displayName: z.string(),
  schoolType: z.string().nullable().optional(),
  status: z.string(),
  branchId: z.string().uuid().nullable().optional(),
  branchName: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  latitude: z.number(),
  longitude: z.number(),
  detail: z.string().optional(),
});
export type SchoolMapLocation = z.infer<typeof SchoolMapLocationSchema>;

export const TenantEntitlementsSchema = z.object({
  tenantId: z.string().uuid(),
  planCode: z.string(),
  subscriptionStatus: z.string(),
  modules: z.record(z.boolean()),
  limits: z.record(z.number().int().nullable()),
});
export type TenantEntitlements = z.infer<typeof TenantEntitlementsSchema>;

export const AcademicLifecycleStatusSchema = z.enum(['planned', 'active', 'closed', 'archived']);
export type AcademicLifecycleStatus = z.infer<typeof AcademicLifecycleStatusSchema>;

export const CreateAcademicSessionRequestSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'code must be lowercase alphanumeric with hyphens'),
  name: z.string().min(2).max(255),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: AcademicLifecycleStatusSchema.optional().default('planned'),
});
export type CreateAcademicSessionRequest = z.infer<typeof CreateAcademicSessionRequestSchema>;

export const AcademicSessionSummarySchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
  status: AcademicLifecycleStatusSchema,
  successorSessionId: z.string().uuid().nullable().optional(),
  createdAt: z.string().datetime(),
});
export type AcademicSessionSummary = z.infer<typeof AcademicSessionSummarySchema>;

export const UpdateAcademicSessionSuccessorRequestSchema = z.object({
  successorSessionId: z.string().uuid().nullable(),
});
export type UpdateAcademicSessionSuccessorRequest = z.infer<
  typeof UpdateAcademicSessionSuccessorRequestSchema
>;

export const CreateAcademicTermRequestSchema = z.object({
  sessionId: z.string().uuid(),
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'code must be lowercase alphanumeric with hyphens'),
  name: z.string().min(2).max(255),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['planned', 'active', 'closed']).optional().default('planned'),
});
export type CreateAcademicTermRequest = z.infer<typeof CreateAcademicTermRequestSchema>;

export const AcademicTermSummarySchema = z.object({
  id: z.string().uuid(),
  sessionId: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
  status: z.enum(['planned', 'active', 'closed']),
  createdAt: z.string().datetime(),
});
export type AcademicTermSummary = z.infer<typeof AcademicTermSummarySchema>;

export const CreateGeofenceZoneRequestSchema = z.object({
  branchId: z.string().uuid(),
  name: z.string().min(2).max(255),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radiusMeters: z.number().int().positive().max(50000),
});
export type CreateGeofenceZoneRequest = z.infer<typeof CreateGeofenceZoneRequestSchema>;

export const GeofenceZoneSummarySchema = z.object({
  id: z.string().uuid(),
  branchId: z.string().uuid(),
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  radiusMeters: z.number().int(),
  active: z.boolean(),
});
export type GeofenceZoneSummary = z.infer<typeof GeofenceZoneSummarySchema>;

export const CreateAcademicSectionRequestSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'code must be lowercase alphanumeric with hyphens'),
  name: z.string().min(2).max(255),
  sortOrder: z.number().int().optional().default(0),
});
export type CreateAcademicSectionRequest = z.infer<typeof CreateAcademicSectionRequestSchema>;

export const AcademicSectionSummarySchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  sortOrder: z.number().int(),
  status: z.enum(['active', 'inactive', 'archived']),
  createdAt: z.string().datetime(),
});
export type AcademicSectionSummary = z.infer<typeof AcademicSectionSummarySchema>;

export const CreateAcademicClassGroupRequestSchema = z.object({
  sectionId: z.string().uuid(),
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'code must be lowercase alphanumeric with hyphens'),
  name: z.string().min(2).max(255),
  sortOrder: z.number().int().optional().default(0),
  successorGroupId: z.string().uuid().optional().nullable(),
});
export type CreateAcademicClassGroupRequest = z.infer<typeof CreateAcademicClassGroupRequestSchema>;

export const AcademicClassGroupSummarySchema = z.object({
  id: z.string().uuid(),
  sectionId: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  sortOrder: z.number().int(),
  status: z.enum(['active', 'inactive', 'archived']),
  successorGroupId: z.string().uuid().nullable().optional(),
  createdAt: z.string().datetime(),
});
export type AcademicClassGroupSummary = z.infer<typeof AcademicClassGroupSummarySchema>;

export const UpdateAcademicClassGroupSuccessorRequestSchema = z.object({
  successorGroupId: z.string().uuid().nullable(),
});
export type UpdateAcademicClassGroupSuccessorRequest = z.infer<
  typeof UpdateAcademicClassGroupSuccessorRequestSchema
>;

export const PromoteSessionEnrollmentsRequestSchema = z.object({
  toSessionId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  dryRun: z.boolean().optional().default(false),
});
export type PromoteSessionEnrollmentsRequest = z.infer<
  typeof PromoteSessionEnrollmentsRequestSchema
>;

export const PromoteSessionEnrollmentsResultSchema = z.object({
  fromSessionId: z.string().uuid(),
  toSessionId: z.string().uuid(),
  dryRun: z.boolean(),
  promoted: z.number().int().nonnegative(),
  graduated: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  classesCreated: z.number().int().nonnegative(),
  details: z.array(
    z.object({
      studentId: z.string().uuid(),
      outcome: z.enum(['promoted', 'graduated', 'skipped']),
      reason: z.string().optional(),
      fromClassId: z.string().uuid().optional(),
      toClassId: z.string().uuid().nullable().optional(),
    }),
  ),
});
export type PromoteSessionEnrollmentsResult = z.infer<
  typeof PromoteSessionEnrollmentsResultSchema
>;

export const CreateAcademicSubjectRequestSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'code must be lowercase alphanumeric with hyphens'),
  name: z.string().min(2).max(255),
});
export type CreateAcademicSubjectRequest = z.infer<typeof CreateAcademicSubjectRequestSchema>;

export const AcademicSubjectSummarySchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  status: z.enum(['active', 'inactive', 'archived']),
  createdAt: z.string().datetime(),
});
export type AcademicSubjectSummary = z.infer<typeof AcademicSubjectSummarySchema>;

export const CreateAcademicClassRequestSchema = z.object({
  branchId: z.string().uuid(),
  sectionId: z.string().uuid(),
  sessionId: z.string().uuid(),
  classGroupId: z.string().uuid().optional().nullable(),
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'code must be lowercase alphanumeric with hyphens'),
  name: z.string().min(2).max(255),
  capacity: z.number().int().positive().optional().nullable(),
});
export type CreateAcademicClassRequest = z.infer<typeof CreateAcademicClassRequestSchema>;

export const AcademicClassSummarySchema = z.object({
  id: z.string().uuid(),
  branchId: z.string().uuid(),
  sectionId: z.string().uuid(),
  classGroupId: z.string().uuid().nullable(),
  sessionId: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  capacity: z.number().int().nullable(),
  status: z.enum(['active', 'inactive', 'archived']),
  createdAt: z.string().datetime(),
});
export type AcademicClassSummary = z.infer<typeof AcademicClassSummarySchema>;

export const PersonGenderSchema = z.enum(['female', 'male', 'other', 'unspecified']);
export type PersonGender = z.infer<typeof PersonGenderSchema>;

export const StudentStatusSchema = z.enum([
  'prospect',
  'active',
  'alumni',
  'withdrawn',
  'transferred',
]);
export type StudentStatus = z.infer<typeof StudentStatusSchema>;

export const CreateStudentRequestSchema = z.object({
  homeBranchId: z.string().uuid(),
  firstName: z.string().min(1).max(128),
  lastName: z.string().min(1).max(128),
  otherNames: z.string().max(255).optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  gender: PersonGenderSchema.optional().default('unspecified'),
  admissionNumber: z.string().min(2).max(64).optional(),
  programmeCode: z.string().min(1).max(64).optional(),
  guardian: z
    .object({
      fullName: z.string().min(2).max(255),
      email: z.string().email().max(320).optional(),
      phone: z.string().max(64).optional(),
      relationship: z.string().min(2).max(64).optional().default('guardian'),
    })
    .optional(),
});
export type CreateStudentRequest = z.infer<typeof CreateStudentRequestSchema>;

export const StudentSummarySchema = z.object({
  id: z.string().uuid(),
  admissionNumber: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  otherNames: z.string().nullable(),
  dateOfBirth: z.string().nullable(),
  gender: PersonGenderSchema,
  homeBranchId: z.string().uuid(),
  status: StudentStatusSchema,
  programmeCode: z.string().nullable(),
  className: z.string().nullable().optional(),
  classId: z.string().uuid().nullable().optional(),
  createdAt: z.string().datetime(),
});
export type StudentSummary = z.infer<typeof StudentSummarySchema>;

export const StudentGuardianSchema = z.object({
  id: z.string().uuid(),
  fullName: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  relationship: z.string(),
  isPrimary: z.boolean(),
});
export type StudentGuardian = z.infer<typeof StudentGuardianSchema>;

export const StudentDetailSchema = StudentSummarySchema.extend({
  currentClass: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
      code: z.string(),
    })
    .nullable(),
  guardians: z.array(StudentGuardianSchema),
});
export type StudentDetail = z.infer<typeof StudentDetailSchema>;

export const CreateEnrollmentRequestSchema = z.object({
  classId: z.string().uuid(),
  programmeCode: z.string().min(1).max(64).optional(),
});
export type CreateEnrollmentRequest = z.infer<typeof CreateEnrollmentRequestSchema>;

export const EnrollmentSummarySchema = z.object({
  id: z.string().uuid(),
  studentId: z.string().uuid(),
  classId: z.string().uuid(),
  sessionId: z.string().uuid(),
  branchId: z.string().uuid(),
  status: z.enum(['active', 'completed', 'transferred', 'withdrawn']),
  programmeCode: z.string().nullable(),
  enrolledAt: z.string().datetime(),
});
export type EnrollmentSummary = z.infer<typeof EnrollmentSummarySchema>;

export const AdmissionStatusSchema = z.enum([
  'draft',
  'submitted',
  'under_review',
  'offered',
  'accepted',
  'enrolled',
  'rejected',
  'withdrawn',
]);
export type AdmissionStatus = z.infer<typeof AdmissionStatusSchema>;

export const CreateAdmissionRequestSchema = z.object({
  branchId: z.string().uuid(),
  firstName: z.string().min(1).max(128),
  lastName: z.string().min(1).max(128),
  otherNames: z.string().max(255).optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  gender: PersonGenderSchema.optional().default('unspecified'),
  guardianName: z.string().min(2).max(255).optional(),
  guardianEmail: z.string().email().max(320).optional(),
  guardianPhone: z.string().max(64).optional(),
  guardianRelationship: z.string().min(2).max(64).optional(),
  targetSessionId: z.string().uuid().optional(),
  targetClassId: z.string().uuid().optional(),
  submit: z.boolean().optional().default(false),
});
export type CreateAdmissionRequest = z.infer<typeof CreateAdmissionRequestSchema>;

export const AdmissionSummarySchema = z.object({
  id: z.string().uuid(),
  applicationNumber: z.string(),
  branchId: z.string().uuid(),
  studentId: z.string().uuid().nullable(),
  firstName: z.string(),
  lastName: z.string(),
  otherNames: z.string().nullable(),
  dateOfBirth: z.string().nullable(),
  gender: PersonGenderSchema,
  guardianName: z.string().nullable(),
  status: AdmissionStatusSchema,
  targetSessionId: z.string().uuid().nullable(),
  targetClassId: z.string().uuid().nullable(),
  decisionNotes: z.string().nullable(),
  createdAt: z.string().datetime(),
});
export type AdmissionSummary = z.infer<typeof AdmissionSummarySchema>;

export const AdmissionTransitionRequestSchema = z.object({
  action: z.enum([
    'submit',
    'start_review',
    'offer',
    'accept',
    'enroll',
    'reject',
    'withdraw',
  ]),
  notes: z.string().max(2000).optional(),
  classId: z.string().uuid().optional(),
  admissionNumber: z.string().min(2).max(64).optional(),
});
export type AdmissionTransitionRequest = z.infer<typeof AdmissionTransitionRequestSchema>;

export const StudentReportSummarySchema = z.object({
  generatedAt: z.string().datetime(),
  totalStudents: z.number().int(),
  byStatus: z.record(z.number().int()),
  byBranch: z.array(
    z.object({
      branchId: z.string().uuid(),
      branchName: z.string(),
      count: z.number().int(),
    }),
  ),
  openAdmissions: z.number().int(),
});
export type StudentReportSummary = z.infer<typeof StudentReportSummarySchema>;

export const EmploymentStatusSchema = z.enum(['active', 'on_leave', 'terminated']);
export type EmploymentStatus = z.infer<typeof EmploymentStatusSchema>;

export const CreateStaffRequestSchema = z.object({
  email: z.string().email().max(320),
  displayName: z.string().min(2).max(255),
  password: z.string().min(8).max(200),
  employeeCode: z.string().min(2).max(64).optional(),
  phone: z.string().max(64).optional(),
  hireDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  homeBranchId: z.string().uuid().optional().nullable(),
  roleAssignments: z
    .array(
      z.object({
        roleCode: z.string().min(2).max(64),
        scopeType: z.enum(['institution', 'branch']).default('institution'),
        scopeId: z.string().uuid().nullable().optional(),
      }),
    )
    .optional()
    .default([]),
});
export type CreateStaffRequest = z.infer<typeof CreateStaffRequestSchema>;

export const StaffMemberSummarySchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string(),
  employeeCode: z.string().nullable(),
  phone: z.string().nullable(),
  hireDate: z.string().nullable(),
  employmentStatus: EmploymentStatusSchema,
  homeBranchId: z.string().uuid().nullable(),
  status: z.enum(['active', 'disabled']),
  createdAt: z.string().datetime(),
});
export type StaffMemberSummary = z.infer<typeof StaffMemberSummarySchema>;

export const StaffRoleAssignmentSchema = z.object({
  id: z.string().uuid(),
  roleId: z.string().uuid(),
  roleCode: z.string(),
  roleName: z.string(),
  scopeType: z.string(),
  scopeId: z.string().uuid().nullable(),
  validFrom: z.string().datetime(),
  validTo: z.string().datetime().nullable(),
});
export type StaffRoleAssignment = z.infer<typeof StaffRoleAssignmentSchema>;

export const AssignStaffRoleRequestSchema = z.object({
  roleCode: z.string().min(2).max(64),
  scopeType: z.enum(['institution', 'branch']).default('institution'),
  scopeId: z.string().uuid().nullable().optional(),
});
export type AssignStaffRoleRequest = z.infer<typeof AssignStaffRoleRequestSchema>;

export const RoleTemplateSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
});
export type RoleTemplate = z.infer<typeof RoleTemplateSchema>;

export const StaffReportSummarySchema = z.object({
  generatedAt: z.string().datetime(),
  totalStaff: z.number().int(),
  byEmploymentStatus: z.record(z.number().int()),
  byBranch: z.array(
    z.object({
      branchId: z.string().uuid().nullable(),
      branchName: z.string(),
      count: z.number().int(),
    }),
  ),
  roleAssignmentCount: z.number().int(),
});
export type StaffReportSummary = z.infer<typeof StaffReportSummarySchema>;

export const DomainKindSchema = z.enum(['subdomain', 'custom']);
export type DomainKind = z.infer<typeof DomainKindSchema>;

export const DomainSummarySchema = z.object({
  id: z.string().uuid(),
  hostname: z.string(),
  kind: DomainKindSchema,
  isPrimary: z.boolean(),
  verifiedAt: z.string().datetime().nullable(),
  verificationToken: z.string().nullable(),
  verificationMethod: z.string(),
  dnsRecordName: z.string().nullable(),
  dnsRecordValue: z.string().nullable(),
  lastCheckedAt: z.string().datetime().nullable(),
  sslStatus: z.enum(['none', 'pending', 'issued', 'failed', 'expired']).optional().default('none'),
  sslIssuedAt: z.string().datetime().nullable().optional(),
  sslExpiresAt: z.string().datetime().nullable().optional(),
  sslProvider: z.string().nullable().optional(),
  sslError: z.string().nullable().optional(),
});
export type DomainSummary = z.infer<typeof DomainSummarySchema>;

export const CreateDomainRequestSchema = z.object({
  hostname: z.string().min(3).max(255),
  /** Custom domains only; platform subdomain is assigned at provision time. */
  isPrimary: z.boolean().optional().default(false),
});
export type CreateDomainRequest = z.infer<typeof CreateDomainRequestSchema>;

export const SetPrimaryDomainRequestSchema = z.object({
  domainId: z.string().uuid(),
});
export type SetPrimaryDomainRequest = z.infer<typeof SetPrimaryDomainRequestSchema>;

export const GrantFamilyAccessRequestSchema = z.object({
  studentId: z.string().uuid(),
  email: z.string().email().max(320),
  displayName: z.string().min(2).max(255),
  password: z.string().min(8).max(200),
  relationship: z.string().min(2).max(64).optional().default('guardian'),
});
export type GrantFamilyAccessRequest = z.infer<typeof GrantFamilyAccessRequestSchema>;

export const FamilyChildSummarySchema = z.object({
  studentId: z.string().uuid(),
  admissionNumber: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  status: z.string(),
  homeBranchId: z.string().uuid(),
  relationship: z.string(),
  verifiedAt: z.string().datetime(),
});
export type FamilyChildSummary = z.infer<typeof FamilyChildSummarySchema>;

export const PublishFamilyNoticeRequestSchema = z.object({
  branchId: z.string().uuid().optional(),
  title: z.string().min(2).max(255),
  bodyText: z.string().min(1).max(10000),
});
export type PublishFamilyNoticeRequest = z.infer<typeof PublishFamilyNoticeRequestSchema>;

export const AutosaveCbtAttemptRequestSchema = z.object({
  answers: z.record(z.string()),
});
export type AutosaveCbtAttemptRequest = z.infer<typeof AutosaveCbtAttemptRequestSchema>;

export const MfaVerifyRequestSchema = z.object({
  mfaToken: z.string().min(10).max(200),
  code: z.string().regex(/^\d{6}$/),
});
export type MfaVerifyRequest = z.infer<typeof MfaVerifyRequestSchema>;

export const BindOversightMemberRequestSchema = z.object({
  organisationId: z.string().uuid(),
  platformUserId: z.string().uuid(),
});
export type BindOversightMemberRequest = z.infer<typeof BindOversightMemberRequestSchema>;

export const InitiateFeeCheckoutRequestSchema = z.object({
  invoiceId: z.string().uuid(),
  payerEmail: z.string().email().max(320),
  callbackUrl: z.string().url().optional(),
});
export type InitiateFeeCheckoutRequest = z.infer<typeof InitiateFeeCheckoutRequestSchema>;

export const VerifyFeeCheckoutRequestSchema = z.object({
  reference: z.string().min(8).max(128),
});
export type VerifyFeeCheckoutRequest = z.infer<typeof VerifyFeeCheckoutRequestSchema>;

export const ExecutePayrollPayoutRequestSchema = z.object({
  runId: z.string().uuid(),
});
export type ExecutePayrollPayoutRequest = z.infer<typeof ExecutePayrollPayoutRequestSchema>;

export const ImpersonateTenantRequestSchema = z.object({
  reason: z.string().min(5).max(500),
  staffEmail: z.string().email().max(320).optional(),
});
export type ImpersonateTenantRequest = z.infer<typeof ImpersonateTenantRequestSchema>;

export const ReportAudienceSchema = z.enum([
  'landlord',
  'school',
  'government',
  'ngo',
]);
export type ReportAudience = z.infer<typeof ReportAudienceSchema>;

export const ReportFormatSchema = z.enum(['json', 'csv']);
export type ReportFormat = z.infer<typeof ReportFormatSchema>;

export const ReportGroupBySchema = z.enum([
  'day',
  'week',
  'month',
  'branch',
  'status',
  'plan',
  'section',
  'jurisdiction',
  'schoolType',
  'school',
]);
export type ReportGroupBy = z.infer<typeof ReportGroupBySchema>;

/** Privacy-preserving aggregate metrics available on oversight custom/composite reports. */
export const OversightReportMetricSchema = z.enum([
  'schools',
  'students',
  'staff',
  'branches',
  'classes',
  'enrollments',
  'attendanceEvents',
  'attendancePresent',
  'attendanceLate',
  'attendanceAbsent',
  'presentRate',
  'feeInvoicedMinor',
  'feeCollectedMinor',
  'feeOutstandingMinor',
  'feeCollectionRate',
  'examResults',
  'examLocked',
  'lmsCourses',
  'lmsAssignments',
  'pupilTeacherRatio',
]);
export type OversightReportMetric = z.infer<typeof OversightReportMetricSchema>;

export const ReportQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  compareFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  compareTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  groupBy: ReportGroupBySchema.optional(),
  drilldownKey: z.string().max(128).optional(),
  /** Comma-separated jurisdiction codes (e.g. NG-ZA-GUS,NG-ZA-KNM). */
  jurisdictionCode: z.string().max(512).optional(),
  /** Comma-separated school types (government,private,…). */
  schoolType: z.string().max(128).optional(),
  /** Comma-separated oversight metric keys for composite reports. */
  metrics: z.string().max(512).optional(),
  /** Metric used for the primary chart series on composite reports. */
  seriesMetric: OversightReportMetricSchema.optional(),
  format: ReportFormatSchema.optional().default('json'),
});
export type ReportQuery = z.infer<typeof ReportQuerySchema>;

export const ReportCatalogItemSchema = z.object({
  key: z.string(),
  title: z.string(),
  description: z.string(),
  audience: ReportAudienceSchema,
  category: z.string(),
  permission: z.string(),
  moduleKey: z.string().nullable(),
  supportsComparison: z.boolean(),
  supportsDrilldown: z.boolean(),
  exportFormats: z.array(ReportFormatSchema),
});
export type ReportCatalogItem = z.infer<typeof ReportCatalogItemSchema>;

export const ReportSeriesPointSchema = z.object({
  key: z.string(),
  label: z.string(),
  value: z.number(),
});
export type ReportSeriesPoint = z.infer<typeof ReportSeriesPointSchema>;

export const ReportResultSchema = z.object({
  key: z.string(),
  title: z.string(),
  generatedAt: z.string().datetime(),
  filters: z.record(z.unknown()),
  totals: z.record(z.number()),
  series: z.array(ReportSeriesPointSchema),
  comparison: z
    .object({
      totals: z.record(z.number()),
      series: z.array(ReportSeriesPointSchema),
      deltas: z.record(z.number()),
    })
    .nullable(),
  rows: z.array(z.record(z.unknown())),
  drilldown: z
    .object({
      key: z.string(),
      rows: z.array(z.record(z.unknown())),
    })
    .nullable(),
  validated: z.object({
    rowCount: z.number().int(),
    totalsMatchRows: z.boolean(),
  }),
});
export type ReportResult = z.infer<typeof ReportResultSchema>;

export const CreateReportScheduleRequestSchema = z.object({
  reportKey: z.string().min(2).max(128),
  cron: z.string().min(5).max(64),
  format: ReportFormatSchema.optional().default('csv'),
  recipients: z.array(z.string().email()).min(1).max(20),
  filters: ReportQuerySchema.omit({ format: true }).optional(),
  timezone: z.string().min(2).max(64).optional().default('Africa/Lagos'),
});
export type CreateReportScheduleRequest = z.infer<typeof CreateReportScheduleRequestSchema>;

export const ReportScheduleSummarySchema = z.object({
  id: z.string().uuid(),
  reportKey: z.string(),
  cron: z.string(),
  format: ReportFormatSchema,
  recipients: z.array(z.string()),
  timezone: z.string(),
  active: z.boolean(),
  nextRunAt: z.string().datetime().nullable(),
  lastRunAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});
export type ReportScheduleSummary = z.infer<typeof ReportScheduleSummarySchema>;

export const RecordAttendanceEventRequestSchema = z.object({
  branchId: z.string().uuid(),
  subjectType: z.enum(['student', 'staff']),
  subjectId: z.string().uuid(),
  eventType: z.enum(['check_in', 'check_out', 'absent', 'late']),
  occurredAt: z.string().datetime().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  withinGeofence: z.boolean().optional(),
});
export type RecordAttendanceEventRequest = z.infer<typeof RecordAttendanceEventRequestSchema>;

export const CreateFeeInvoiceRequestSchema = z.object({
  branchId: z.string().uuid(),
  studentId: z.string().uuid().optional(),
  invoiceNumber: z.string().min(2).max(64),
  description: z.string().min(2).max(500),
  amountMinor: z.number().int().nonnegative(),
  currency: z.string().length(3).optional().default('NGN'),
  issuedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dueOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export type CreateFeeInvoiceRequest = z.infer<typeof CreateFeeInvoiceRequestSchema>;

export const RecordFeePaymentRequestSchema = z.object({
  invoiceId: z.string().uuid(),
  branchId: z.string().uuid(),
  amountMinor: z.number().int().positive(),
  currency: z.string().length(3).optional().default('NGN'),
  method: z.string().min(2).max(32).optional().default('cash'),
  paidAt: z.string().datetime().optional(),
});
export type RecordFeePaymentRequest = z.infer<typeof RecordFeePaymentRequestSchema>;

export const CreateJournalEntryRequestSchema = z.object({
  branchId: z.string().uuid(),
  entryNumber: z.string().min(2).max(64),
  memo: z.string().max(500).optional(),
  postedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  lines: z
    .array(
      z.object({
        accountCode: z.string().min(1).max(64),
        debitMinor: z.number().int().nonnegative().optional().default(0),
        creditMinor: z.number().int().nonnegative().optional().default(0),
      }),
    )
    .min(2),
});
export type CreateJournalEntryRequest = z.infer<typeof CreateJournalEntryRequestSchema>;

export const CreatePayrollRunRequestSchema = z.object({
  branchId: z.string().uuid(),
  periodLabel: z.string().min(2).max(64),
  items: z
    .array(
      z.object({
        staffUserId: z.string().uuid(),
        grossMinor: z.number().int().nonnegative(),
        netMinor: z.number().int().nonnegative(),
      }),
    )
    .min(1),
  currency: z.string().length(3).optional().default('NGN'),
});
export type CreatePayrollRunRequest = z.infer<typeof CreatePayrollRunRequestSchema>;

export const UpsertInventoryItemRequestSchema = z.object({
  branchId: z.string().uuid(),
  sku: z.string().min(1).max(64),
  name: z.string().min(1).max(255),
  quantityOnHand: z.number().int().nonnegative().optional().default(0),
});
export type UpsertInventoryItemRequest = z.infer<typeof UpsertInventoryItemRequestSchema>;

export const RecordInventoryMovementRequestSchema = z.object({
  itemId: z.string().uuid(),
  branchId: z.string().uuid(),
  movementType: z.enum(['in', 'out', 'adjust']),
  quantity: z.number().int().refine((value) => value !== 0, 'quantity must be non-zero'),
});
export type RecordInventoryMovementRequest = z.infer<typeof RecordInventoryMovementRequestSchema>;

export const CreateHifzRecordRequestSchema = z.object({
  branchId: z.string().uuid(),
  studentId: z.string().uuid(),
  surahNumber: z.number().int().min(1).max(114),
  ayahFrom: z.number().int().positive(),
  ayahTo: z.number().int().positive(),
  status: z.enum(['in_progress', 'memorized', 'revised']).optional().default('in_progress'),
  notes: z.string().max(2000).optional(),
});
export type CreateHifzRecordRequest = z.infer<typeof CreateHifzRecordRequestSchema>;

export const CreateExamPaperRequestSchema = z.object({
  branchId: z.string().uuid(),
  subjectId: z.string().uuid().optional(),
  title: z.string().min(2).max(255),
  totalMarks: z.number().int().positive(),
  durationMinutes: z.number().int().positive(),
  questions: z
    .array(
      z.object({
        prompt: z.string().min(2),
        marks: z.number().int().positive().optional().default(1),
        correctAnswer: z.string().min(1),
      }),
    )
    .min(1),
});
export type CreateExamPaperRequest = z.infer<typeof CreateExamPaperRequestSchema>;

export const PublishExamPaperRequestSchema = z.object({
  lock: z.boolean().optional().default(false),
});
export type PublishExamPaperRequest = z.infer<typeof PublishExamPaperRequestSchema>;

export const RecordExamResultRequestSchema = z.object({
  paperId: z.string().uuid(),
  studentId: z.string().uuid(),
  scoreMarks: z.number().int().nonnegative(),
  lock: z.boolean().optional().default(false),
});
export type RecordExamResultRequest = z.infer<typeof RecordExamResultRequestSchema>;

export const CreateCbtSessionRequestSchema = z.object({
  paperId: z.string().uuid(),
  branchId: z.string().uuid(),
  opensAt: z.string().datetime(),
  closesAt: z.string().datetime(),
  durationMinutes: z.number().int().positive(),
});
export type CreateCbtSessionRequest = z.infer<typeof CreateCbtSessionRequestSchema>;

export const StartCbtAttemptRequestSchema = z.object({
  sessionId: z.string().uuid(),
  studentId: z.string().uuid(),
});
export type StartCbtAttemptRequest = z.infer<typeof StartCbtAttemptRequestSchema>;

export const SubmitCbtAttemptRequestSchema = z.object({
  answers: z.record(z.string()),
});
export type SubmitCbtAttemptRequest = z.infer<typeof SubmitCbtAttemptRequestSchema>;

export const CreateLmsCourseRequestSchema = z.object({
  branchId: z.string().uuid(),
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/),
  title: z.string().min(2).max(255),
  description: z.string().max(2000).optional(),
});
export type CreateLmsCourseRequest = z.infer<typeof CreateLmsCourseRequestSchema>;

export const CreateLmsAssignmentRequestSchema = z.object({
  courseId: z.string().uuid(),
  title: z.string().min(2).max(255),
  dueAt: z.string().datetime().optional(),
});
export type CreateLmsAssignmentRequest = z.infer<typeof CreateLmsAssignmentRequestSchema>;

export const CreateFeeStructureRequestSchema = z.object({
  branchId: z.string().uuid(),
  code: z.string().min(2).max(64),
  name: z.string().min(2).max(255),
  amountMinor: z.number().int().nonnegative(),
  currency: z.string().length(3).optional().default('NGN'),
  frequency: z.enum(['once', 'term', 'session', 'month']).optional().default('term'),
});
export type CreateFeeStructureRequest = z.infer<typeof CreateFeeStructureRequestSchema>;

export const CreateExpenseClaimRequestSchema = z.object({
  branchId: z.string().uuid(),
  description: z.string().min(2).max(500),
  amountMinor: z.number().int().positive(),
  currency: z.string().length(3).optional().default('NGN'),
});
export type CreateExpenseClaimRequest = z.infer<typeof CreateExpenseClaimRequestSchema>;

export const SendCommunicationRequestSchema = z.object({
  channel: z.enum(['email', 'sms']).optional().default('email'),
  recipient: z.string().min(3).max(320),
  subject: z.string().min(2).max(255),
  bodyText: z.string().min(1).max(10000),
});
export type SendCommunicationRequest = z.infer<typeof SendCommunicationRequestSchema>;

export const OfflineSyncRequestSchema = z.object({
  deviceId: z.string().min(2).max(128),
  records: z
    .array(
      z.object({
        type: z.enum(['attendance', 'note']),
        payload: z.record(z.unknown()),
        clientRecordId: z.string().max(128).optional(),
      }),
    )
    .min(1)
    .max(500),
});
export type OfflineSyncRequest = z.infer<typeof OfflineSyncRequestSchema>;

export const ApiErrorSchema = z.object({
  statusCode: z.number().int(),
  error: z.string(),
  message: z.string(),
  correlationId: z.string().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
