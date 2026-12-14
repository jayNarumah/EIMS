import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PermissionKeys,
  grantAllows,
  resolveAccessibleScopeIds,
  type GrantTuple,
} from '@plentywise/authz';
import type {
  AdmissionSummary,
  AdmissionTransitionRequest,
  CreateAdmissionRequest,
  CreateEnrollmentRequest,
  CreateStudentRequest,
  EnrollmentSummary,
  FamilyAdmissionApplication,
  ReviewFamilyAdmissionRequest,
  StudentDetail,
  StudentReportSummary,
  StudentSummary,
  TransferStudentRequest,
  UpdateStudentRequest,
} from '@plentywise/contracts';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { DomainGatesService } from '../security/domain-gates.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import {
  assertAdmissionNumberFormat,
  buildSequenceScopeKey,
  expandAdmissionNumberPattern,
  parseAdmissionPattern,
  parseAdmissionPrefix,
  parseAdmissionSequenceScope,
  type AdmissionNumberPolicy,
} from './admission-number';

const ADMISSION_TRANSITIONS: Record<string, string[]> = {
  draft: ['submitted', 'withdrawn'],
  submitted: ['under_review', 'withdrawn', 'rejected'],
  under_review: ['offered', 'rejected', 'withdrawn'],
  offered: ['accepted', 'rejected', 'withdrawn'],
  accepted: ['enrolled', 'withdrawn'],
  enrolled: [],
  rejected: [],
  withdrawn: [],
};

const ACTION_TO_STATUS: Record<string, string> = {
  submit: 'submitted',
  start_review: 'under_review',
  offer: 'offered',
  accept: 'accepted',
  enroll: 'enrolled',
  reject: 'rejected',
  withdraw: 'withdrawn',
};

@Injectable()
export class StudentsService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
    private readonly gates: DomainGatesService,
  ) {}

  async listStudents(
    tenantId: string,
    grants: GrantTuple[],
    filters?: { branchId?: string; status?: string },
  ): Promise<StudentSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const accessible = this.accessibleBranches(grants, PermissionKeys.STUDENTS_RECORDS_VIEW);
    if (accessible !== 'all' && accessible.length === 0) {
      return [];
    }
    if (filters?.branchId) {
      this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_VIEW, filters.branchId);
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const listParams: unknown[] = [];
    const aliasedWhere: string[] = [];
    if (accessible !== 'all') {
      listParams.push(accessible);
      aliasedWhere.push(`s.home_branch_id = ANY($${listParams.length}::uuid[])`);
    }
    if (filters?.branchId) {
      listParams.push(filters.branchId);
      aliasedWhere.push(`s.home_branch_id = $${listParams.length}`);
    }
    if (filters?.status) {
      listParams.push(filters.status);
      aliasedWhere.push(`s.status = $${listParams.length}`);
    }

    const rows = await ds.query(
      `
      SELECT s.id, s.admission_number, s.first_name, s.last_name, s.other_names, s.date_of_birth::text,
             s.gender, s.home_branch_id, s.status, s.programme_code, s.created_at,
             s.nationality, s.state_of_origin_code, s.lga_of_origin, s.address_line, s.religion,
             s.blood_group, s.has_disability, s.disability_category, s.disability_notes,
             c.id AS class_id, c.name AS class_name
      FROM students s
      LEFT JOIN LATERAL (
        SELECT ac.id, ac.name
        FROM student_enrollments e
        INNER JOIN academic_classes ac ON ac.id = e.class_id
        WHERE e.student_id = s.id AND e.status = 'active'
        ORDER BY e.enrolled_at DESC
        LIMIT 1
      ) c ON TRUE
      ${aliasedWhere.length ? `WHERE ${aliasedWhere.join(' AND ')}` : ''}
      ORDER BY s.created_at DESC
      `,
      listParams,
    );
    return rows.map((row: Record<string, unknown>) => this.toStudent(row));
  }

  async getStudent(
    tenantId: string,
    grants: GrantTuple[],
    studentId: string,
  ): Promise<StudentDetail> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT s.id, s.admission_number, s.first_name, s.last_name, s.other_names, s.date_of_birth::text,
             s.gender, s.home_branch_id, s.status, s.programme_code, s.created_at,
             s.nationality, s.state_of_origin_code, s.lga_of_origin, s.address_line, s.religion,
             s.blood_group, s.has_disability, s.disability_category, s.disability_notes,
             c.id AS class_id, c.name AS class_name, c.code AS class_code
      FROM students s
      LEFT JOIN LATERAL (
        SELECT ac.id, ac.name, ac.code
        FROM student_enrollments e
        INNER JOIN academic_classes ac ON ac.id = e.class_id
        WHERE e.student_id = s.id AND e.status = 'active'
        ORDER BY e.enrolled_at DESC
        LIMIT 1
      ) c ON TRUE
      WHERE s.id = $1
      `,
      [studentId],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundException('Student not found');
    }
    this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_VIEW, String(row.home_branch_id));

    const guardians = await ds.query(
      `
      SELECT g.id, g.full_name, g.email, g.phone, g.address_line, sg.relationship, sg.is_primary
      FROM student_guardians sg
      INNER JOIN guardians g ON g.id = sg.guardian_id
      WHERE sg.student_id = $1
      ORDER BY sg.is_primary DESC, g.full_name ASC
      `,
      [studentId],
    );

    const summary = this.toStudent(row);
    return {
      ...summary,
      currentClass:
        row.class_id && row.class_name && row.class_code
          ? {
              id: String(row.class_id),
              name: String(row.class_name),
              code: String(row.class_code),
            }
          : null,
      guardians: guardians.map((g: Record<string, unknown>) => ({
        id: String(g.id),
        fullName: String(g.full_name),
        email: (g.email as string | null) ?? null,
        phone: (g.phone as string | null) ?? null,
        relationship: String(g.relationship ?? 'guardian'),
        isPrimary: Boolean(g.is_primary),
        addressLine: (g.address_line as string | null) ?? null,
      })),
    };
  }

  async createStudent(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateStudentRequest,
  ): Promise<StudentSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_MANAGE, input.homeBranchId);

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertBranchExists(ds, input.homeBranchId);

    const requireGuardian = await this.settingBool(ds, 'admissions.require_guardian', true);
    if (requireGuardian && !input.guardian) {
      throw new BadRequestException('Guardian details are required by school policy');
    }

    const current = await this.countActiveStudents(ds);
    await this.entitlements.assertWithinLimit(tenantId, 'limits.students', current, 1);

    const admissionNumber = await this.resolveAdmissionNumber(ds, {
      branchId: input.homeBranchId,
      provided: input.admissionNumber,
    });

    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const hasDisability = Boolean(input.hasDisability);
      const rows = await queryRunner.query(
        `
        INSERT INTO students (
          admission_number, first_name, last_name, other_names, date_of_birth, gender,
          home_branch_id, status, programme_code,
          nationality, state_of_origin_code, lga_of_origin, address_line, religion, blood_group,
          has_disability, disability_category, disability_notes
        )
        VALUES (
          $1, $2, $3, $4, $5::date, $6, $7, 'active', $8,
          $9, $10, $11, $12, $13, $14, $15, $16, $17
        )
        RETURNING id, admission_number, first_name, last_name, other_names, date_of_birth::text,
                  gender, home_branch_id, status, programme_code, created_at,
                  nationality, state_of_origin_code, lga_of_origin, address_line, religion, blood_group,
                  has_disability, disability_category, disability_notes
        `,
        [
          admissionNumber,
          input.firstName,
          input.lastName,
          input.otherNames ?? null,
          input.dateOfBirth ?? null,
          input.gender,
          input.homeBranchId,
          input.programmeCode ?? null,
          input.nationality ?? 'Nigerian',
          input.stateOfOriginCode ?? null,
          input.lgaOfOrigin ?? null,
          input.addressLine ?? null,
          input.religion ?? null,
          input.bloodGroup ?? null,
          hasDisability,
          hasDisability ? (input.disabilityCategory ?? 'unspecified') : null,
          hasDisability ? (input.disabilityNotes ?? null) : null,
        ],
      );
      const student = this.toStudent(rows[0]);

      if (input.guardian) {
        const guardians = await queryRunner.query(
          `
          INSERT INTO guardians (full_name, email, phone, address_line)
          VALUES ($1, $2, $3, $4)
          RETURNING id
          `,
          [
            input.guardian.fullName,
            input.guardian.email ?? null,
            input.guardian.phone ?? null,
            input.guardian.addressLine ?? null,
          ],
        );
        await queryRunner.query(
          `
          INSERT INTO student_guardians (student_id, guardian_id, relationship, is_primary)
          VALUES ($1, $2, $3, TRUE)
          `,
          [student.id, guardians[0].id, input.guardian.relationship ?? 'guardian'],
        );
      }

      await queryRunner.commitTransaction();
      await this.audit.record({
        tenantId,
        actorId,
        action: 'students.create',
        resource: `student:${student.id}`,
        scope: `branch:${input.homeBranchId}`,
        payload: { admissionNumber: student.admissionNumber },
      });
      return student;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw this.mapConflict(error, 'Admission number already exists');
    } finally {
      await queryRunner.release();
    }
  }

  async updateStudent(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    studentId: string,
    input: UpdateStudentRequest,
  ): Promise<StudentSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const current = await this.getStudent(tenantId, grants, studentId);
    this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_MANAGE, current.homeBranchId);
    if (input.homeBranchId && input.homeBranchId !== current.homeBranchId) {
      this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_MANAGE, input.homeBranchId);
    }

    const hasDisability =
      input.hasDisability === undefined ? Boolean(current.hasDisability) : Boolean(input.hasDisability);
    const disabilityCategory = hasDisability
      ? (input.disabilityCategory ?? current.disabilityCategory ?? 'unspecified')
      : null;
    const disabilityNotes = hasDisability
      ? (input.disabilityNotes !== undefined ? input.disabilityNotes : current.disabilityNotes ?? null)
      : null;

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    if (input.homeBranchId) {
      await this.assertBranchExists(ds, input.homeBranchId);
    }

    const rows = await ds.query(
      `
      UPDATE students SET
        first_name = COALESCE($2, first_name),
        last_name = COALESCE($3, last_name),
        other_names = CASE WHEN $4::boolean THEN $5 ELSE other_names END,
        date_of_birth = CASE WHEN $6::boolean THEN $7::date ELSE date_of_birth END,
        gender = COALESCE($8, gender),
        home_branch_id = COALESCE($9::uuid, home_branch_id),
        status = COALESCE($10, status),
        programme_code = CASE WHEN $11::boolean THEN $12 ELSE programme_code END,
        nationality = CASE WHEN $13::boolean THEN $14 ELSE nationality END,
        state_of_origin_code = CASE WHEN $15::boolean THEN $16 ELSE state_of_origin_code END,
        lga_of_origin = CASE WHEN $17::boolean THEN $18 ELSE lga_of_origin END,
        address_line = CASE WHEN $19::boolean THEN $20 ELSE address_line END,
        religion = CASE WHEN $21::boolean THEN $22 ELSE religion END,
        blood_group = CASE WHEN $23::boolean THEN $24 ELSE blood_group END,
        has_disability = $25,
        disability_category = $26,
        disability_notes = $27,
        updated_at = NOW()
      WHERE id = $1::uuid
      RETURNING id, admission_number, first_name, last_name, other_names, date_of_birth::text,
                gender, home_branch_id, status, programme_code, created_at,
                nationality, state_of_origin_code, lga_of_origin, address_line, religion, blood_group,
                has_disability, disability_category, disability_notes
      `,
      [
        studentId,
        input.firstName ?? null,
        input.lastName ?? null,
        input.otherNames !== undefined,
        input.otherNames ?? null,
        input.dateOfBirth !== undefined,
        input.dateOfBirth ?? null,
        input.gender ?? null,
        input.homeBranchId ?? null,
        input.status ?? null,
        input.programmeCode !== undefined,
        input.programmeCode ?? null,
        input.nationality !== undefined,
        input.nationality ?? null,
        input.stateOfOriginCode !== undefined,
        input.stateOfOriginCode ?? null,
        input.lgaOfOrigin !== undefined,
        input.lgaOfOrigin ?? null,
        input.addressLine !== undefined,
        input.addressLine ?? null,
        input.religion !== undefined,
        input.religion ?? null,
        input.bloodGroup !== undefined,
        input.bloodGroup ?? null,
        hasDisability,
        disabilityCategory,
        disabilityNotes,
      ],
    );
    const updated = this.toStudent(rows[0]);
    await this.audit.record({
      tenantId,
      actorId,
      action: 'students.update',
      resource: `student:${studentId}`,
      scope: `branch:${updated.homeBranchId}`,
      payload: { hasDisability: updated.hasDisability },
    });
    return updated;
  }

  async listEnrollments(
    tenantId: string,
    grants: GrantTuple[],
    studentId: string,
  ): Promise<
    Array<
      EnrollmentSummary & {
        className: string;
        classCode: string;
        sessionName: string;
        branchName: string;
      }
    >
  > {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const students = await ds.query(
      `SELECT id, home_branch_id FROM students WHERE id = $1`,
      [studentId],
    );
    const student = students[0];
    if (!student) {
      throw new NotFoundException('Student not found');
    }
    this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_VIEW, student.home_branch_id);

    const rows = await ds.query(
      `
      SELECT e.id, e.student_id, e.class_id, e.session_id, e.branch_id, e.status,
             e.programme_code, e.enrolled_at,
             c.name AS class_name, c.code AS class_code,
             s.name AS session_name, b.name AS branch_name
      FROM student_enrollments e
      INNER JOIN academic_classes c ON c.id = e.class_id
      INNER JOIN academic_sessions s ON s.id = e.session_id
      INNER JOIN branches b ON b.id = e.branch_id
      WHERE e.student_id = $1
      ORDER BY e.enrolled_at DESC
      `,
      [studentId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      ...this.toEnrollment(row),
      className: String(row.class_name),
      classCode: String(row.class_code),
      sessionName: String(row.session_name),
      branchName: String(row.branch_name),
    }));
  }

  async enrollStudent(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    studentId: string,
    input: CreateEnrollmentRequest,
  ): Promise<EnrollmentSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const students = await ds.query(
      `SELECT id, home_branch_id, status FROM students WHERE id = $1`,
      [studentId],
    );
    const student = students[0];
    if (!student) {
      throw new NotFoundException('Student not found');
    }
    this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_MANAGE, student.home_branch_id);

    const classes = await ds.query(
      `
      SELECT id, branch_id, session_id, status
      FROM academic_classes
      WHERE id = $1
      `,
      [input.classId],
    );
    const klass = classes[0];
    if (!klass || klass.status === 'archived') {
      throw new NotFoundException('Class not found');
    }
    this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_MANAGE, klass.branch_id);

    const programme = (input.programmeCode ?? '').trim().toLowerCase();
    if (programme === 'islamiyyah' || programme === 'tahfiz' || programme === 'hifz') {
      await this.gates.assertIslamiyyahEnabled(tenantId);
    }
    if (programme === 'tvet' || programme === 'non-formal' || programme === 'non_formal') {
      await this.gates.assertTvetEnabled(tenantId);
    }

    try {
      const rows = await ds.query(
        `
        INSERT INTO student_enrollments (
          student_id, class_id, session_id, branch_id, status, programme_code
        )
        VALUES ($1, $2, $3, $4, 'active', $5)
        RETURNING id, student_id, class_id, session_id, branch_id, status, programme_code, enrolled_at
        `,
        [
          studentId,
          input.classId,
          klass.session_id,
          klass.branch_id,
          input.programmeCode ?? null,
        ],
      );
      const enrollment = this.toEnrollment(rows[0]);
      await this.audit.record({
        tenantId,
        actorId,
        action: 'students.enroll',
        resource: `enrollment:${enrollment.id}`,
        scope: `branch:${enrollment.branchId}`,
        payload: { studentId, classId: input.classId },
      });
      return enrollment;
    } catch (error) {
      throw this.mapConflict(
        error,
        'Student already has an active enrollment for this session and programme',
      );
    }
  }

  async listTransfers(tenantId: string, grants: GrantTuple[], studentId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const students = await ds.query(
      `SELECT id, home_branch_id FROM students WHERE id = $1`,
      [studentId],
    );
    const student = students[0];
    if (!student) {
      throw new NotFoundException('Student not found');
    }
    this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_VIEW, student.home_branch_id);
    const rows = await ds.query(
      `
      SELECT t.id, t.student_id, t.from_branch_id, t.to_branch_id, t.reason, t.effective_on::text,
             t.created_at, fb.name AS from_branch_name, tb.name AS to_branch_name
      FROM student_transfers t
      INNER JOIN branches fb ON fb.id = t.from_branch_id
      INNER JOIN branches tb ON tb.id = t.to_branch_id
      WHERE t.student_id = $1
      ORDER BY t.created_at DESC
      `,
      [studentId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      studentId: row.student_id,
      fromBranchId: row.from_branch_id,
      toBranchId: row.to_branch_id,
      fromBranchName: row.from_branch_name,
      toBranchName: row.to_branch_name,
      reason: row.reason,
      effectiveOn: row.effective_on,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async transferStudent(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    studentId: string,
    input: TransferStudentRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const students = await ds.query(
      `SELECT id, home_branch_id, status FROM students WHERE id = $1`,
      [studentId],
    );
    const student = students[0];
    if (!student) {
      throw new NotFoundException('Student not found');
    }
    this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_MANAGE, student.home_branch_id);
    this.assertBranch(grants, PermissionKeys.STUDENTS_RECORDS_MANAGE, input.toBranchId);
    if (student.home_branch_id === input.toBranchId) {
      throw new BadRequestException('Student is already on the destination branch');
    }

    const classes = await ds.query(
      `
      SELECT id, branch_id, session_id, status
      FROM academic_classes
      WHERE id = $1
      `,
      [input.toClassId],
    );
    const klass = classes[0];
    if (!klass || klass.status === 'archived') {
      throw new NotFoundException('Class not found');
    }
    if (klass.branch_id !== input.toBranchId) {
      throw new BadRequestException('Destination class must belong to the destination branch');
    }

    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const active = await queryRunner.query(
        `
        SELECT id, programme_code FROM student_enrollments
        WHERE student_id = $1 AND status = 'active'
        ORDER BY enrolled_at DESC
        `,
        [studentId],
      );
      let toEnrollmentId: string | null = null;
      let fromEnrollmentId: string | null = active[0]?.id ?? null;
      for (const row of active) {
        await queryRunner.query(
          `
          UPDATE student_enrollments
          SET status = 'transferred', left_at = NOW(), updated_at = NOW()
          WHERE id = $1
          `,
          [row.id],
        );
      }
      const programme = active[0]?.programme_code ?? null;
      const enrolled = await queryRunner.query(
        `
        INSERT INTO student_enrollments (
          student_id, class_id, session_id, branch_id, status, programme_code
        )
        VALUES ($1, $2, $3, $4, 'active', $5)
        RETURNING id
        `,
        [studentId, input.toClassId, klass.session_id, input.toBranchId, programme],
      );
      toEnrollmentId = enrolled[0].id;
      await queryRunner.query(
        `
        UPDATE students
        SET home_branch_id = $2, updated_at = NOW()
        WHERE id = $1
        `,
        [studentId, input.toBranchId],
      );
      const transferRows = await queryRunner.query(
        `
        INSERT INTO student_transfers (
          student_id, from_branch_id, to_branch_id, from_enrollment_id, to_enrollment_id,
          reason, effective_on, created_by
        )
        VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::date, CURRENT_DATE), $8)
        RETURNING id, student_id, from_branch_id, to_branch_id, reason, effective_on::text, created_at
        `,
        [
          studentId,
          student.home_branch_id,
          input.toBranchId,
          fromEnrollmentId,
          toEnrollmentId,
          input.reason ?? null,
          input.effectiveOn ?? null,
          actorId,
        ],
      );
      await queryRunner.commitTransaction();
      await this.audit.record({
        tenantId,
        actorId,
        action: 'students.transfer',
        resource: `student:${studentId}`,
        scope: `branch:${input.toBranchId}`,
        payload: { fromBranchId: student.home_branch_id, toBranchId: input.toBranchId },
      });
      return {
        id: transferRows[0].id,
        studentId: transferRows[0].student_id,
        fromBranchId: transferRows[0].from_branch_id,
        toBranchId: transferRows[0].to_branch_id,
        reason: transferRows[0].reason,
        effectiveOn: transferRows[0].effective_on,
        createdAt: new Date(transferRows[0].created_at as Date).toISOString(),
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw this.mapConflict(error, 'Transfer conflicts with an existing enrolment');
    } finally {
      await queryRunner.release();
    }
  }

  async listAdmissions(
    tenantId: string,
    grants: GrantTuple[],
    filters?: { branchId?: string; status?: string },
  ): Promise<AdmissionSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const accessible = this.accessibleBranches(grants, PermissionKeys.STUDENTS_ADMISSIONS_VIEW);
    if (accessible !== 'all' && accessible.length === 0) {
      return [];
    }
    if (filters?.branchId) {
      this.assertBranch(grants, PermissionKeys.STUDENTS_ADMISSIONS_VIEW, filters.branchId);
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (accessible !== 'all') {
      params.push(accessible);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    if (filters?.branchId) {
      params.push(filters.branchId);
      where.push(`branch_id = $${params.length}`);
    }
    if (filters?.status) {
      params.push(filters.status);
      where.push(`status = $${params.length}`);
    }

    const rows = await ds.query(
      `
      SELECT id, application_number, branch_id, student_id, first_name, last_name, other_names,
             date_of_birth::text, gender, guardian_name, status, target_session_id, target_class_id,
             decision_notes, created_at::text AS created_at
      FROM admission_applications
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY created_at DESC
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => this.toAdmission(row));
  }

  async listFamilyAdmissionApplications(
    tenantId: string,
    grants: GrantTuple[],
    filters?: { branchId?: string; status?: string },
  ): Promise<FamilyAdmissionApplication[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const accessible = this.accessibleBranches(grants, PermissionKeys.STUDENTS_ADMISSIONS_FAMILY_REVIEW);
    if (accessible !== 'all' && !accessible.length) {
      throw new ForbiddenException('Insufficient permissions');
    }
    if (filters?.branchId) {
      this.assertBranch(grants, PermissionKeys.STUDENTS_ADMISSIONS_FAMILY_REVIEW, filters.branchId);
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (accessible !== 'all') {
      params.push(accessible);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    if (filters?.branchId) {
      params.push(filters.branchId);
      where.push(`branch_id = $${params.length}`);
    }
    if (filters?.status) {
      params.push(filters.status);
      where.push(`status = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT id, branch_id, applicant_first_name, applicant_last_name, date_of_birth::text,
             guardian_name, guardian_email, guardian_phone, notes, status,
             admission_application_id, reviewed_at, created_at
      FROM family_admission_applications
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY created_at DESC
      LIMIT 200
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => this.toFamilyAdmission(row));
  }

  async reviewFamilyAdmissionApplication(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    applicationId: string,
    input: ReviewFamilyAdmissionRequest,
  ): Promise<FamilyAdmissionApplication> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, applicant_first_name, applicant_last_name, date_of_birth::text,
             guardian_name, guardian_email, guardian_phone, notes, status,
             admission_application_id, reviewed_at, created_at
      FROM family_admission_applications
      WHERE id = $1
      `,
      [applicationId],
    );
    const current = rows[0] as Record<string, unknown> | undefined;
    if (!current) {
      throw new NotFoundException('Family admission application not found');
    }
    this.assertBranch(
      grants,
      PermissionKeys.STUDENTS_ADMISSIONS_FAMILY_REVIEW,
      String(current.branch_id),
    );
    if (current.status !== 'submitted') {
      throw new BadRequestException('Only submitted family applications can be reviewed');
    }

    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      let admissionApplicationId = current.admission_application_id as string | null;
      if (input.decision === 'accepted') {
        const applicationNumber = await this.nextApplicationNumber(
          queryRunner as unknown as {
            query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
          },
          String(current.branch_id),
        );
        const inserted = await queryRunner.query(
          `
          INSERT INTO admission_applications (
            application_number, branch_id, first_name, last_name, date_of_birth, gender,
            guardian_name, guardian_email, guardian_phone, status, submitted_at, created_by
          )
          VALUES ($1, $2::uuid, $3, $4, $5::date, 'unspecified', $6, $7, $8, 'submitted', NOW(), $9::uuid)
          RETURNING id
          `,
          [
            applicationNumber,
            current.branch_id,
            current.applicant_first_name,
            current.applicant_last_name,
            current.date_of_birth,
            current.guardian_name,
            current.guardian_email,
            current.guardian_phone,
            actorId,
          ],
        );
        admissionApplicationId = String(inserted[0].id);
      }

      const nextStatus = input.decision === 'accepted' ? 'accepted' : 'rejected';
      const updated = await queryRunner.query(
        `
        UPDATE family_admission_applications
        SET status = $2,
            admission_application_id = COALESCE($3::uuid, admission_application_id),
            reviewed_by = $4,
            reviewed_at = NOW()
        WHERE id = $1
        RETURNING id, branch_id, applicant_first_name, applicant_last_name, date_of_birth::text,
                  guardian_name, guardian_email, guardian_phone, notes, status,
                  admission_application_id, reviewed_at, created_at
        `,
        [applicationId, nextStatus, admissionApplicationId, actorId],
      );
      await queryRunner.commitTransaction();
      const app = this.toFamilyAdmission(updated[0] as Record<string, unknown>);
      await this.audit.record({
        tenantId,
        actorId,
        action: `family.admissions.${input.decision}`,
        resource: `family_admission:${applicationId}`,
        scope: `branch:${app.branchId}`,
        payload: { admissionApplicationId: app.admissionApplicationId },
      });
      return app;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  private toFamilyAdmission(row: Record<string, unknown>): FamilyAdmissionApplication {
    return {
      id: String(row.id),
      branchId: String(row.branch_id),
      applicantFirstName: String(row.applicant_first_name),
      applicantLastName: String(row.applicant_last_name),
      dateOfBirth: row.date_of_birth ? String(row.date_of_birth).slice(0, 10) : null,
      guardianName: String(row.guardian_name),
      guardianEmail: String(row.guardian_email),
      guardianPhone: row.guardian_phone ? String(row.guardian_phone) : null,
      notes: row.notes ? String(row.notes) : null,
      status: row.status as FamilyAdmissionApplication['status'],
      admissionApplicationId: row.admission_application_id ? String(row.admission_application_id) : null,
      reviewedAt: row.reviewed_at ? new Date(row.reviewed_at as Date).toISOString() : null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }

  async createAdmission(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateAdmissionRequest,
  ): Promise<AdmissionSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    this.assertBranch(grants, PermissionKeys.STUDENTS_ADMISSIONS_MANAGE, input.branchId);

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertBranchExists(ds, input.branchId);
    if (input.targetClassId) {
      await this.assertClassOnBranch(ds, input.targetClassId, input.branchId);
    }

    const requireGuardian = await this.settingBool(ds, 'admissions.require_guardian', true);
    if (requireGuardian && !input.guardianName) {
      throw new BadRequestException('Guardian name is required by school policy');
    }

    const status = input.submit ? 'submitted' : 'draft';
    const applicationNumber = await this.nextApplicationNumber(ds, input.branchId);

    try {
      const rows = await ds.query(
        `
        INSERT INTO admission_applications (
          application_number, branch_id, first_name, last_name, other_names, date_of_birth, gender,
          guardian_name, guardian_email, guardian_phone, guardian_relationship,
          target_session_id, target_class_id, status, submitted_at, created_by
        )
        VALUES (
          $1, $2::uuid, $3, $4, $5, $6::date, $7, $8, $9, $10, $11,
          $12::uuid, $13::uuid, $14::text,
          CASE WHEN $15::boolean THEN NOW() ELSE NULL END,
          $16::uuid
        )
        RETURNING id, application_number, branch_id, student_id, first_name, last_name, other_names,
                  date_of_birth::text, gender, guardian_name, status, target_session_id, target_class_id,
                  decision_notes, created_at::text AS created_at
        `,
        [
          applicationNumber,
          input.branchId,
          input.firstName,
          input.lastName,
          input.otherNames ?? null,
          input.dateOfBirth ?? null,
          input.gender,
          input.guardianName ?? null,
          input.guardianEmail ?? null,
          input.guardianPhone ?? null,
          input.guardianRelationship ?? null,
          input.targetSessionId ?? null,
          input.targetClassId ?? null,
          status,
          status === 'submitted',
          actorId,
        ],
      );
      const admission = this.toAdmission(rows[0]);
      await this.audit.record({
        tenantId,
        actorId,
        action: 'admissions.create',
        resource: `admission:${admission.id}`,
        scope: `branch:${input.branchId}`,
        payload: { applicationNumber, status },
      });
      return admission;
    } catch (error) {
      throw this.mapConflict(error, 'Application number already exists');
    }
  }

  async transitionAdmission(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    admissionId: string,
    input: AdmissionTransitionRequest,
  ): Promise<AdmissionSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, application_number, branch_id, student_id, first_name, last_name, other_names,
             date_of_birth::text, gender, guardian_name, guardian_email, guardian_phone,
             guardian_relationship, status, target_session_id, target_class_id, decision_notes,
             created_at::text AS created_at
      FROM admission_applications
      WHERE id = $1::uuid
      `,
      [admissionId],
    );
    const current = rows[0];
    if (!current) {
      throw new NotFoundException('Admission application not found');
    }
    this.assertBranch(grants, PermissionKeys.STUDENTS_ADMISSIONS_MANAGE, current.branch_id);

    const nextStatus = ACTION_TO_STATUS[input.action];
    if (!nextStatus) {
      throw new BadRequestException(`Unknown action: ${input.action}`);
    }
    const allowed = ADMISSION_TRANSITIONS[current.status] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new BadRequestException(
        `Cannot transition admission from ${current.status} via ${input.action}`,
      );
    }

    if (input.action === 'enroll') {
      return this.enrollFromAdmission(tenantId, actorId, grants, current, input);
    }

    await ds.query(
      `
      UPDATE admission_applications
      SET status = $2::text,
          decision_notes = COALESCE($3::text, decision_notes),
          submitted_at = CASE WHEN $4::boolean THEN COALESCE(submitted_at, NOW()) ELSE submitted_at END,
          decided_at = CASE WHEN $5::boolean THEN NOW() ELSE decided_at END,
          updated_at = NOW()
      WHERE id = $1::uuid
      `,
      [
        admissionId,
        nextStatus,
        input.notes ?? null,
        nextStatus === 'submitted',
        ['offered', 'accepted', 'rejected', 'withdrawn'].includes(nextStatus),
      ],
    );
    const admission = await this.getAdmission(ds, admissionId);
    await this.audit.record({
      tenantId,
      actorId,
      action: `admissions.${input.action}`,
      resource: `admission:${admission.id}`,
      scope: `branch:${admission.branchId}`,
      payload: { from: current.status, to: nextStatus },
    });
    return admission;
  }

  private async getAdmission(
    ds: { query: (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]> },
    admissionId: string,
  ): Promise<AdmissionSummary> {
    const rows = await ds.query(
      `
      SELECT id, application_number, branch_id, student_id, first_name, last_name, other_names,
             date_of_birth::text, gender, guardian_name, status, target_session_id, target_class_id,
             decision_notes, created_at
      FROM admission_applications
      WHERE id = $1::uuid
      `,
      [admissionId],
    );
    if (!rows[0]) {
      throw new NotFoundException('Admission application not found');
    }
    return this.toAdmission(rows[0]);
  }

  async studentReport(
    tenantId: string,
    grants: GrantTuple[],
  ): Promise<StudentReportSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const accessible = this.accessibleBranches(grants, PermissionKeys.STUDENTS_REPORTS_EXPORT);
    if (accessible !== 'all' && accessible.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const branchFilter =
      accessible === 'all' ? '' : 'WHERE s.home_branch_id = ANY($1::uuid[])';
    const params = accessible === 'all' ? [] : [accessible];

    const totals: Array<{ status: string; count: string }> = await ds.query(
      `
      SELECT status, COUNT(*)::text AS count
      FROM students s
      ${branchFilter}
      GROUP BY status
      `,
      params,
    );
    const byBranch: Array<{ branch_id: string; branch_name: string; count: string }> =
      await ds.query(
        `
        SELECT b.id AS branch_id, b.name AS branch_name, COUNT(s.id)::text AS count
        FROM branches b
        LEFT JOIN students s ON s.home_branch_id = b.id
        ${
          accessible === 'all'
            ? ''
            : 'WHERE b.id = ANY($1::uuid[])'
        }
        GROUP BY b.id, b.name
        ORDER BY b.name ASC
        `,
        params,
      );

    const openParams = [...params];
    const openFilter =
      accessible === 'all'
        ? `WHERE status NOT IN ('enrolled', 'rejected', 'withdrawn')`
        : `WHERE branch_id = ANY($1::uuid[]) AND status NOT IN ('enrolled', 'rejected', 'withdrawn')`;
    const openRows: Array<{ count: string }> = await ds.query(
      `SELECT COUNT(*)::text AS count FROM admission_applications ${openFilter}`,
      openParams,
    );

    const byStatus: Record<string, number> = {};
    let totalStudents = 0;
    for (const row of totals) {
      const count = Number(row.count);
      byStatus[row.status] = count;
      totalStudents += count;
    }

    const genderRows: Array<{ gender: string; count: string }> = await ds.query(
      `
      SELECT gender, COUNT(*)::text AS count
      FROM students s
      ${branchFilter}
      GROUP BY gender
      `,
      params,
    );
    const disabilityRows: Array<{ disability_category: string | null; count: string }> =
      await ds.query(
        `
        SELECT disability_category, COUNT(*)::text AS count
        FROM students s
        ${
          accessible === 'all'
            ? 'WHERE has_disability = TRUE'
            : 'WHERE s.home_branch_id = ANY($1::uuid[]) AND has_disability = TRUE'
        }
        GROUP BY disability_category
        `,
        params,
      );
    const withDisabilityRows: Array<{ count: string }> = await ds.query(
      `
      SELECT COUNT(*)::text AS count
      FROM students s
      ${
        accessible === 'all'
          ? 'WHERE has_disability = TRUE'
          : 'WHERE s.home_branch_id = ANY($1::uuid[]) AND has_disability = TRUE'
      }
      `,
      params,
    );

    const byGender: Record<string, number> = {};
    for (const row of genderRows) {
      byGender[row.gender] = Number(row.count);
    }
    const byDisability: Record<string, number> = {};
    for (const row of disabilityRows) {
      byDisability[row.disability_category ?? 'unspecified'] = Number(row.count);
    }

    return {
      generatedAt: new Date().toISOString(),
      totalStudents,
      byStatus,
      byGender,
      byDisability,
      studentsWithDisability: Number(withDisabilityRows[0]?.count ?? 0),
      byBranch: byBranch.map((row) => ({
        branchId: row.branch_id,
        branchName: row.branch_name,
        count: Number(row.count),
      })),
      openAdmissions: Number(openRows[0]?.count ?? 0),
    };
  }

  private async enrollFromAdmission(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    current: Record<string, unknown>,
    input: AdmissionTransitionRequest,
  ): Promise<AdmissionSummary> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const classId = input.classId ?? (current.target_class_id as string | null);
    if (!classId) {
      throw new BadRequestException('classId is required to enroll an admission');
    }
    await this.assertClassOnBranch(ds, classId, current.branch_id as string);

    const currentCount = await this.countActiveStudents(ds);
    await this.entitlements.assertWithinLimit(tenantId, 'limits.students', currentCount, 1);

    const admissionNumber = await this.resolveAdmissionNumber(ds, {
      branchId: current.branch_id as string,
      provided: input.admissionNumber,
    });

    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const classes = await queryRunner.query(
        `SELECT id, branch_id, session_id FROM academic_classes WHERE id = $1`,
        [classId],
      );
      const klass = classes[0];
      if (!klass) {
        throw new NotFoundException('Class not found');
      }

      const students = await queryRunner.query(
        `
        INSERT INTO students (
          admission_number, first_name, last_name, other_names, date_of_birth, gender,
          home_branch_id, status, programme_code
        )
        VALUES ($1, $2, $3, $4, $5::date, $6, $7, 'active', NULL)
        RETURNING id
        `,
        [
          admissionNumber,
          current.first_name,
          current.last_name,
          current.other_names,
          current.date_of_birth,
          current.gender,
          current.branch_id,
        ],
      );
      const studentId = students[0].id as string;

      if (current.guardian_name) {
        const guardians = await queryRunner.query(
          `
          INSERT INTO guardians (full_name, email, phone)
          VALUES ($1, $2, $3)
          RETURNING id
          `,
          [current.guardian_name, current.guardian_email, current.guardian_phone],
        );
        await queryRunner.query(
          `
          INSERT INTO student_guardians (student_id, guardian_id, relationship, is_primary)
          VALUES ($1, $2, $3, TRUE)
          `,
          [
            studentId,
            guardians[0].id,
            (current.guardian_relationship as string | null) ?? 'guardian',
          ],
        );
      }

      await queryRunner.query(
        `
        INSERT INTO student_enrollments (
          student_id, class_id, session_id, branch_id, status
        )
        VALUES ($1, $2, $3, $4, 'active')
        `,
        [studentId, classId, klass.session_id, klass.branch_id],
      );

      await queryRunner.query(
        `
        UPDATE admission_applications
        SET status = 'enrolled',
            student_id = $2::uuid,
            target_class_id = $3::uuid,
            decision_notes = COALESCE($4::text, decision_notes),
            enrolled_at = NOW(),
            decided_at = COALESCE(decided_at, NOW()),
            updated_at = NOW()
        WHERE id = $1::uuid
        `,
        [current.id, studentId, classId, input.notes ?? null],
      );

      await queryRunner.commitTransaction();
      const admission = await this.getAdmission(ds, current.id as string);
      await this.audit.record({
        tenantId,
        actorId,
        action: 'admissions.enroll',
        resource: `admission:${admission.id}`,
        scope: `branch:${admission.branchId}`,
        payload: { studentId, classId },
      });
      void grants;
      return admission;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw this.mapConflict(error, 'Unable to enroll admission — conflict on student or enrollment');
    } finally {
      await queryRunner.release();
    }
  }

  private accessibleBranches(grants: GrantTuple[], permission: string) {
    return resolveAccessibleScopeIds(grants, permission, 'branch');
  }

  private assertBranch(grants: GrantTuple[], permission: string, branchId: string) {
    if (!grantAllows(grants, permission, 'branch', branchId)) {
      throw new ForbiddenException('Branch access denied');
    }
  }

  private async assertBranchExists(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    branchId: string,
  ) {
    const rows = await ds.query(
      `SELECT id FROM branches WHERE id = $1 AND status <> 'archived'`,
      [branchId],
    );
    if (!rows[0]) {
      throw new NotFoundException('Branch not found');
    }
  }

  private async assertClassOnBranch(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    classId: string,
    branchId: string,
  ) {
    const rows = await ds.query(
      `
      SELECT id FROM academic_classes
      WHERE id = $1 AND branch_id = $2 AND status <> 'archived'
      `,
      [classId, branchId],
    );
    if (!rows[0]) {
      throw new BadRequestException('Target class must belong to the admission branch');
    }
  }

  private async countActiveStudents(ds: {
    query: (sql: string, params?: unknown[]) => Promise<Array<{ count: string }>>;
  }) {
    const rows = await ds.query(
      `SELECT COUNT(*)::text AS count FROM students WHERE status IN ('prospect', 'active')`,
    );
    return Number(rows[0]?.count ?? 0);
  }

  private async resolveAdmissionNumber(
    ds: {
      query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
    },
    input: { branchId: string; provided?: string },
  ): Promise<string> {
    const policy = await this.loadAdmissionNumberPolicy(ds, input.branchId);
    const provided = input.provided?.trim();

    if (provided) {
      if (!policy.allowManual && policy.auto) {
        throw new BadRequestException(
          'Manual admission numbers are disabled by school policy (admissions.allow_manual_admission_number)',
        );
      }
      try {
        return assertAdmissionNumberFormat(provided);
      } catch {
        throw new BadRequestException('Admission number must be between 2 and 64 characters');
      }
    }

    if (!policy.auto) {
      throw new BadRequestException('admissionNumber is required by school policy');
    }

    return this.nextAdmissionNumber(ds, input.branchId, policy);
  }

  private async loadAdmissionNumberPolicy(
    ds: {
      query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
    },
    branchId: string,
  ): Promise<AdmissionNumberPolicy> {
    const [auto, allowManual, pattern, prefix, sequenceScope] = await Promise.all([
      this.settingBool(ds, 'admissions.auto_admission_number', true, branchId),
      this.settingBool(ds, 'admissions.allow_manual_admission_number', true, branchId),
      this.settingRaw(ds, 'admissions.number_pattern', branchId),
      this.settingRaw(ds, 'admissions.number_prefix', branchId),
      this.settingRaw(ds, 'admissions.number_sequence_scope', branchId),
    ]);
    return {
      auto,
      allowManual,
      pattern: parseAdmissionPattern(pattern),
      prefix: parseAdmissionPrefix(prefix),
      sequenceScope: parseAdmissionSequenceScope(sequenceScope),
    };
  }

  private async nextAdmissionNumber(
    ds: {
      query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
    },
    branchId: string,
    policy?: AdmissionNumberPolicy,
  ): Promise<string> {
    const resolved = policy ?? (await this.loadAdmissionNumberPolicy(ds, branchId));
    const branchRows = await ds.query(
      `SELECT code, name FROM branches WHERE id = $1 LIMIT 1`,
      [branchId],
    );
    const branch = branchRows[0] ?? {};
    const sessionRows = await ds.query(
      `
      SELECT code FROM academic_sessions
      WHERE status = 'active'
      ORDER BY starts_on DESC NULLS LAST, created_at DESC
      LIMIT 1
      `,
    );
    const sessionCode = String(sessionRows[0]?.code ?? '');
    const now = new Date();
    const year = now.getUTCFullYear();
    const scopeKey = buildSequenceScopeKey(resolved.sequenceScope, {
      branchId,
      year,
      sessionCode,
    });

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const sequence = await this.allocateSequence(ds, 'student_admission', scopeKey);
      const candidate = expandAdmissionNumberPattern(resolved.pattern, {
        now,
        prefix: resolved.prefix,
        branchCode: String(branch.code ?? ''),
        branchName: String(branch.name ?? ''),
        branchId,
        sessionCode,
        sequence,
      });
      const exists = await ds.query(
        `SELECT 1 FROM students WHERE admission_number = $1 LIMIT 1`,
        [candidate],
      );
      if (!exists[0]) {
        return candidate;
      }
    }

    throw new ConflictException('Unable to allocate a unique admission number — check number pattern settings');
  }

  private async allocateSequence(
    ds: {
      query: (sql: string, params?: unknown[]) => Promise<Array<{ next_value?: string | number }>>;
    },
    kind: string,
    scopeKey: string,
  ): Promise<number> {
    try {
      const rows = await ds.query(
        `
        INSERT INTO number_sequences (kind, scope_key, next_value)
        VALUES ($1, $2, 1)
        ON CONFLICT (kind, scope_key)
        DO UPDATE SET
          next_value = number_sequences.next_value + 1,
          updated_at = NOW()
        RETURNING next_value::text AS next_value
        `,
        [kind, scopeKey],
      );
      return Number(rows[0]?.next_value ?? 1);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (!/number_sequences|does not exist/i.test(text)) {
        throw error;
      }
      // Pre-migration fallback: derive from existing student count for this branch/tenant.
      const rows = await ds.query(
        `SELECT COUNT(*)::text AS next_value FROM students`,
      );
      return Number(rows[0]?.next_value ?? 0) + 1;
    }
  }

  private async nextApplicationNumber(
    ds: {
      query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
    },
    branchId: string,
  ) {
    const now = new Date();
    const year = now.getUTCFullYear();
    const scopeKey = buildSequenceScopeKey('branch_year', {
      branchId,
      year,
      sessionCode: '',
    });
    const sequence = await this.allocateSequence(ds, 'admission_application', scopeKey);
    return expandAdmissionNumberPattern('ADM/{BRANCH_ID8}/{YYYY}/{SEQ:4}', {
      now,
      prefix: 'ADM',
      branchCode: '',
      branchName: '',
      branchId,
      sessionCode: '',
      sequence,
    });
  }

  private async settingBool(
    ds: {
      query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
    },
    key: string,
    fallback: boolean,
    branchId?: string,
  ) {
    const value = await this.settingRaw(ds, key, branchId);
    if (value === undefined || value === null) {
      return fallback;
    }
    return Boolean(value);
  }

  private async settingRaw(
    ds: {
      query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
    },
    key: string,
    branchId?: string,
  ): Promise<unknown> {
    if (branchId) {
      const branchRows = await ds.query(
        `
        SELECT value_json, scope_type FROM settings
        WHERE key = $1 AND is_active = TRUE
          AND (
            (scope_type = 'branch' AND scope_id = $2::uuid)
            OR (scope_type = 'tenant' AND scope_id IS NULL)
          )
        ORDER BY CASE scope_type WHEN 'branch' THEN 1 ELSE 0 END DESC
        LIMIT 1
        `,
        [key, branchId],
      );
      if (branchRows[0]) {
        return branchRows[0].value_json;
      }
      return null;
    }
    const rows = await ds.query(
      `
      SELECT value_json FROM settings
      WHERE key = $1 AND scope_type = 'tenant' AND is_active = TRUE
      LIMIT 1
      `,
      [key],
    );
    return rows[0]?.value_json ?? null;
  }

  private toStudent(row: Record<string, unknown>): StudentSummary {
    return {
      id: row.id as string,
      admissionNumber: row.admission_number as string,
      firstName: row.first_name as string,
      lastName: row.last_name as string,
      otherNames: (row.other_names as string | null) ?? null,
      dateOfBirth: (row.date_of_birth as string | null) ?? null,
      gender: row.gender as StudentSummary['gender'],
      homeBranchId: row.home_branch_id as string,
      status: row.status as StudentSummary['status'],
      programmeCode: (row.programme_code as string | null) ?? null,
      nationality: (row.nationality as string | null) ?? null,
      stateOfOriginCode: (row.state_of_origin_code as string | null) ?? null,
      lgaOfOrigin: (row.lga_of_origin as string | null) ?? null,
      addressLine: (row.address_line as string | null) ?? null,
      religion: (row.religion as string | null) ?? null,
      bloodGroup: (row.blood_group as StudentSummary['bloodGroup']) ?? null,
      hasDisability: Boolean(row.has_disability),
      disabilityCategory:
        (row.disability_category as StudentSummary['disabilityCategory']) ?? null,
      disabilityNotes: (row.disability_notes as string | null) ?? null,
      className: (row.class_name as string | null) ?? null,
      classId: (row.class_id as string | null) ?? null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }

  private toAdmission(row: Record<string, unknown>): AdmissionSummary {
    return {
      id: row.id as string,
      applicationNumber: row.application_number as string,
      branchId: row.branch_id as string,
      studentId: (row.student_id as string | null) ?? null,
      firstName: row.first_name as string,
      lastName: row.last_name as string,
      otherNames: (row.other_names as string | null) ?? null,
      dateOfBirth: (row.date_of_birth as string | null) ?? null,
      gender: row.gender as AdmissionSummary['gender'],
      guardianName: (row.guardian_name as string | null) ?? null,
      status: row.status as AdmissionSummary['status'],
      targetSessionId: (row.target_session_id as string | null) ?? null,
      targetClassId: (row.target_class_id as string | null) ?? null,
      decisionNotes: (row.decision_notes as string | null) ?? null,
      createdAt: this.toIso(row.created_at),
    };
  }

  private toIso(value: unknown): string {
    if (value instanceof Date) {
      return value.toISOString();
    }
    if (typeof value === 'string' && value.trim()) {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString();
      }
      // Postgres timestamptz::text without timezone sometimes parses poorly; force UTC.
      const forced = new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');
      if (!Number.isNaN(forced.getTime())) {
        return forced.toISOString();
      }
    }
    return new Date().toISOString();
  }

  private toEnrollment(row: Record<string, unknown>): EnrollmentSummary {
    return {
      id: row.id as string,
      studentId: row.student_id as string,
      classId: row.class_id as string,
      sessionId: row.session_id as string,
      branchId: row.branch_id as string,
      status: row.status as EnrollmentSummary['status'],
      programmeCode: (row.programme_code as string | null) ?? null,
      enrolledAt: new Date(row.enrolled_at as Date).toISOString(),
    };
  }

  private mapConflict(error: unknown, message: string): Error {
    const text = error instanceof Error ? error.message : String(error);
    if (text.includes('duplicate key') || text.includes('_unique')) {
      return new ConflictException(message);
    }
    return error instanceof Error ? error : new Error(text);
  }
}
