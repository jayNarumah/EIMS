import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PermissionKeys,
  grantAllows,
  hasPermissionGrant,
  type GrantTuple,
} from '@plentywise/authz';
import type {
  FamilyAdmissionApplication,
  FamilyChildSummary,
  GrantFamilyAccessRequest,
  PublishFamilyNoticeRequest,
  SubmitFamilyAdmissionRequest,
} from '@plentywise/contracts';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import { FamilyAuthService } from './family-auth.service';

@Injectable()
export class FamilyService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly familyAuth: FamilyAuthService,
    private readonly audit: TenantAuditService,
  ) {}

  async grantAccess(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: GrantFamilyAccessRequest,
  ): Promise<{ familyUserId: string; studentId: string; email: string }> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const students = await ds.query(
      `
      SELECT id, home_branch_id, status
      FROM students
      WHERE id = $1
      `,
      [input.studentId],
    );
    const student = students[0] as
      | { id: string; home_branch_id: string; status: string }
      | undefined;
    if (!student) {
      throw new NotFoundException('Student not found');
    }
    if (!grantAllows(grants, PermissionKeys.FAMILY_ACCESS_GRANT, 'branch', student.home_branch_id)) {
      throw new ForbiddenException('Branch access denied');
    }

    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      let familyUserId: string;
      const existing = await queryRunner.query(
        `SELECT id FROM family_users WHERE lower(email) = lower($1)`,
        [input.email],
      );
      if (existing[0]) {
        // Never overwrite credentials on re-grant — prevents staff-driven account takeover.
        familyUserId = existing[0].id as string;
        await queryRunner.query(
          `
          UPDATE family_users
          SET display_name = COALESCE(NULLIF($2, ''), display_name),
              status = 'active',
              updated_at = NOW()
          WHERE id = $1
          `,
          [familyUserId, input.displayName],
        );
      } else {
        const inserted = await queryRunner.query(
          `
          INSERT INTO family_users (email, display_name, password_hash, status)
          VALUES ($1, $2, $3, 'active')
          RETURNING id
          `,
          [
            input.email.toLowerCase(),
            input.displayName,
            this.familyAuth.hashPasswordForStore(input.password),
          ],
        );
        familyUserId = inserted[0].id as string;
      }

      // SEC-B09: when guardians exist, email must match one of them before auto-verify.
      const guardians = await queryRunner.query(
        `
        SELECT g.id, g.email
        FROM guardians g
        INNER JOIN student_guardians sg ON sg.guardian_id = g.id
        WHERE sg.student_id = $1
        ORDER BY sg.is_primary DESC, g.created_at ASC
        `,
        [input.studentId],
      );
      const matchedGuardian = guardians.find(
        (g: { email?: string | null }) =>
          g.email && String(g.email).trim().toLowerCase() === input.email.trim().toLowerCase(),
      );
      if (guardians.length && !matchedGuardian) {
        throw new ForbiddenException(
          'Family email must match a registered guardian for this student before access is verified',
        );
      }
      const guardianId = matchedGuardian?.id ?? guardians[0]?.id ?? null;
      const verifiedAt = matchedGuardian || !guardians.length ? new Date().toISOString() : null;

      await queryRunner.query(
        `
        INSERT INTO family_student_links (
          family_user_id, student_id, guardian_id, relationship, verified_at, created_by
        )
        VALUES ($1, $2, $3, $4, $5::timestamptz, $6)
        ON CONFLICT (family_user_id, student_id) DO UPDATE SET
          relationship = EXCLUDED.relationship,
          verified_at = COALESCE(EXCLUDED.verified_at, family_student_links.verified_at),
          guardian_id = COALESCE(EXCLUDED.guardian_id, family_student_links.guardian_id)
        `,
        [
          familyUserId,
          input.studentId,
          guardianId,
          input.relationship ?? 'guardian',
          verifiedAt,
          actorId,
        ],
      );

      await queryRunner.commitTransaction();
      await this.audit.record({
        tenantId,
        actorId,
        action: 'family.access.grant',
        resource: `student:${input.studentId}`,
        scope: `branch:${student.home_branch_id}`,
        payload: { email: input.email.toLowerCase(), familyUserId },
      });
      return {
        familyUserId,
        studentId: input.studentId,
        email: input.email.toLowerCase(),
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      const text = error instanceof Error ? error.message : String(error);
      if (text.includes('duplicate key')) {
        throw new ConflictException('Family access already exists for this student');
      }
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async listChildren(tenantId: string, familyUserId: string): Promise<FamilyChildSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT s.id AS student_id, s.admission_number, s.first_name, s.last_name, s.status,
             s.home_branch_id, l.relationship, l.verified_at
      FROM family_student_links l
      INNER JOIN students s ON s.id = l.student_id
      WHERE l.family_user_id = $1
        AND l.verified_at IS NOT NULL
      ORDER BY s.last_name ASC, s.first_name ASC
      `,
      [familyUserId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      studentId: row.student_id as string,
      admissionNumber: row.admission_number as string,
      firstName: row.first_name as string,
      lastName: row.last_name as string,
      status: row.status as string,
      homeBranchId: row.home_branch_id as string,
      relationship: row.relationship as string,
      verifiedAt: new Date(row.verified_at as Date).toISOString(),
    }));
  }

  private async assertLinkedStudent(
    tenantId: string,
    familyUserId: string,
    studentId: string,
  ): Promise<void> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT 1
      FROM family_student_links
      WHERE family_user_id = $1 AND student_id = $2 AND verified_at IS NOT NULL
      `,
      [familyUserId, studentId],
    );
    if (!rows.length) {
      throw new ForbiddenException('Student is not linked to this family account');
    }
  }

  async listChildFees(tenantId: string, familyUserId: string, studentId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    await this.assertLinkedStudent(tenantId, familyUserId, studentId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT i.id, i.invoice_number, i.description, i.amount_minor, i.currency, i.status,
             i.issued_on::text, i.due_on::text, i.student_id,
             COALESCE(i.allow_partial, TRUE) AS allow_partial,
             COALESCE(i.min_payment_minor, 0) AS min_payment_minor,
             COALESCE((
               SELECT SUM(p.amount_minor) FROM fee_payments p WHERE p.invoice_id = i.id
             ), 0) AS paid_minor
      FROM fee_invoices i
      WHERE i.student_id = $1
      ORDER BY i.issued_on DESC
      LIMIT 100
      `,
      [studentId],
    );
    return rows.map((row: Record<string, unknown>) => {
      const amountMinor = Number(row.amount_minor);
      const paidMinor = Number(row.paid_minor);
      return {
        id: row.id,
        studentId: row.student_id,
        invoiceNumber: row.invoice_number,
        description: row.description,
        amountMinor,
        paidMinor,
        outstandingMinor: Math.max(amountMinor - paidMinor, 0),
        currency: row.currency,
        status: row.status,
        allowPartial: Boolean(row.allow_partial),
        minPaymentMinor: Number(row.min_payment_minor ?? 0),
        issuedOn: String(row.issued_on).slice(0, 10),
        dueOn: row.due_on ? String(row.due_on).slice(0, 10) : null,
      };
    });
  }

  async listOpenFamilyFees(tenantId: string, familyUserId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.fees');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT i.id, i.invoice_number, i.description, i.amount_minor, i.currency, i.status,
             i.issued_on::text, i.due_on::text, i.student_id,
             s.first_name, s.last_name, s.admission_number,
             COALESCE(i.allow_partial, TRUE) AS allow_partial,
             COALESCE(i.min_payment_minor, 0) AS min_payment_minor,
             COALESCE((
               SELECT SUM(p.amount_minor) FROM fee_payments p WHERE p.invoice_id = i.id
             ), 0) AS paid_minor
      FROM fee_invoices i
      INNER JOIN students s ON s.id = i.student_id
      INNER JOIN family_student_links l
        ON l.student_id = i.student_id
       AND l.family_user_id = $1
       AND l.verified_at IS NOT NULL
      WHERE i.status IN ('open', 'partial')
      ORDER BY i.due_on NULLS LAST, i.issued_on ASC
      LIMIT 200
      `,
      [familyUserId],
    );
    return rows.map((row: Record<string, unknown>) => {
      const amountMinor = Number(row.amount_minor);
      const paidMinor = Number(row.paid_minor);
      return {
        id: row.id,
        studentId: row.student_id,
        studentName: `${row.first_name} ${row.last_name}`.trim(),
        admissionNumber: row.admission_number,
        invoiceNumber: row.invoice_number,
        description: row.description,
        amountMinor,
        paidMinor,
        outstandingMinor: Math.max(amountMinor - paidMinor, 0),
        currency: row.currency,
        status: row.status,
        allowPartial: Boolean(row.allow_partial),
        minPaymentMinor: Number(row.min_payment_minor ?? 0),
        issuedOn: String(row.issued_on).slice(0, 10),
        dueOn: row.due_on ? String(row.due_on).slice(0, 10) : null,
      };
    });
  }

  async listChildAttendance(tenantId: string, familyUserId: string, studentId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.attendance');
    await this.assertLinkedStudent(tenantId, familyUserId, studentId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, event_type, occurred_at, within_geofence
      FROM attendance_events
      WHERE subject_type = 'student' AND subject_id = $1
      ORDER BY occurred_at DESC
      LIMIT 100
      `,
      [studentId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      eventType: row.event_type,
      occurredAt: new Date(row.occurred_at as Date).toISOString(),
      withinGeofence: row.within_geofence,
    }));
  }

  /** FAM-03: family read of OPS-01 route assignment for a verified child. */
  async getChildTransport(tenantId: string, familyUserId: string, studentId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.ops');
    await this.assertLinkedStudent(tenantId, familyUserId, studentId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT a.id, a.pickup_point, a.active, a.created_at,
             r.id AS route_id, r.code AS route_code, r.name AS route_name, r.departure_time,
             v.label AS vehicle_label, v.plate_number AS vehicle_plate
      FROM ops_transport_assignments a
      INNER JOIN ops_transport_routes r ON r.id = a.route_id
      LEFT JOIN ops_transport_vehicles v ON v.id = r.vehicle_id
      WHERE a.student_id = $1 AND a.active = TRUE AND r.active = TRUE
      ORDER BY a.created_at DESC
      LIMIT 1
      `,
      [studentId],
    );
    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      return {
        assigned: false as const,
        studentId,
      };
    }
    return {
      assigned: true as const,
      studentId,
      assignmentId: String(row.id),
      routeId: String(row.route_id),
      routeCode: String(row.route_code),
      routeName: String(row.route_name),
      departureTime: row.departure_time ? String(row.departure_time) : null,
      vehicleLabel: row.vehicle_label ? String(row.vehicle_label) : null,
      vehiclePlate: row.vehicle_plate ? String(row.vehicle_plate) : null,
      pickupPoint: row.pickup_point ? String(row.pickup_point) : null,
      active: Boolean(row.active),
    };
  }

  async listNotices(tenantId: string, familyUserId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const branches = await ds.query(
      `
      SELECT DISTINCT s.home_branch_id
      FROM family_student_links l
      INNER JOIN students s ON s.id = l.student_id
      WHERE l.family_user_id = $1 AND l.verified_at IS NOT NULL
      `,
      [familyUserId],
    );
    const branchIds = branches.map((b: { home_branch_id: string }) => b.home_branch_id);
    const rows = await ds.query(
      `
      SELECT id, branch_id, title, body_text, published_at
      FROM family_notices
      WHERE active
        AND (branch_id IS NULL OR branch_id = ANY($1::uuid[]))
      ORDER BY published_at DESC
      LIMIT 50
      `,
      [branchIds],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      title: row.title,
      bodyText: row.body_text,
      publishedAt: new Date(row.published_at as Date).toISOString(),
    }));
  }

  async listChildExamResults(tenantId: string, familyUserId: string, studentId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    await this.assertLinkedStudent(tenantId, familyUserId, studentId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT r.id, r.score_marks, r.locked, r.graded_at,
             p.title AS paper_title, p.total_marks
      FROM exam_results r
      INNER JOIN exam_papers p ON p.id = r.paper_id
      WHERE r.student_id = $1
      ORDER BY r.graded_at DESC
      LIMIT 50
      `,
      [studentId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      paperTitle: row.paper_title,
      scoreMarks: Number(row.score_marks),
      totalMarks: Number(row.total_marks),
      locked: Boolean(row.locked),
      gradedAt: new Date(row.graded_at as Date).toISOString(),
    }));
  }

  async listAdmissionBranches(tenantId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, code, name
      FROM branches
      WHERE status = 'active'
      ORDER BY name ASC
      `,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id as string,
      code: row.code as string,
      name: row.name as string,
    }));
  }

  /** FAM-02: family-originated admission application (school review follows). */
  async submitAdmissionApplication(
    tenantId: string,
    familyUserId: string | null,
    input: SubmitFamilyAdmissionRequest,
  ): Promise<FamilyAdmissionApplication> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const branches = await ds.query(`SELECT id FROM branches WHERE id = $1 AND status = 'active'`, [
      input.branchId,
    ]);
    if (!branches[0]) {
      throw new NotFoundException('Branch not found');
    }
    const rows = await ds.query(
      `
      INSERT INTO family_admission_applications (
        branch_id, family_user_id, applicant_first_name, applicant_last_name, date_of_birth,
        guardian_name, guardian_email, guardian_phone, notes, status
      )
      VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8, $9, 'submitted')
      RETURNING id, branch_id, applicant_first_name, applicant_last_name, date_of_birth::text,
                guardian_name, guardian_email, guardian_phone, notes, status,
                admission_application_id, reviewed_at, created_at
      `,
      [
        input.branchId,
        familyUserId,
        input.applicantFirstName,
        input.applicantLastName,
        input.dateOfBirth ?? null,
        input.guardianName,
        input.guardianEmail.toLowerCase(),
        input.guardianPhone ?? null,
        input.notes ?? null,
      ],
    );
    const app = this.toFamilyAdmission(rows[0]);
    await this.audit.record({
      tenantId,
      actorId: familyUserId,
      action: 'family.admissions.submit',
      resource: `family_admission:${app.id}`,
      scope: `branch:${input.branchId}`,
      payload: { guardianEmail: input.guardianEmail.toLowerCase() },
    });
    return app;
  }

  async listMyAdmissionApplications(
    tenantId: string,
    familyUserId: string,
  ): Promise<FamilyAdmissionApplication[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, applicant_first_name, applicant_last_name, date_of_birth::text,
             guardian_name, guardian_email, guardian_phone, notes, status,
             admission_application_id, reviewed_at, created_at
      FROM family_admission_applications
      WHERE family_user_id = $1
      ORDER BY created_at DESC
      LIMIT 50
      `,
      [familyUserId],
    );
    return rows.map((row: Record<string, unknown>) => this.toFamilyAdmission(row));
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

  async publishNotice(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: PublishFamilyNoticeRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (!hasPermissionGrant(grants, PermissionKeys.FAMILY_NOTICES_PUBLISH)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    if (input.branchId && !grantAllows(grants, PermissionKeys.FAMILY_NOTICES_PUBLISH, 'branch', input.branchId)) {
      throw new ForbiddenException('Branch access denied');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO family_notices (branch_id, title, body_text, published_by)
      VALUES ($1, $2, $3, $4)
      RETURNING id, branch_id, title, body_text, published_at
      `,
      [input.branchId ?? null, input.title, input.bodyText, actorId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'family.notice.publish',
      resource: `notice:${rows[0].id}`,
      payload: { branchId: input.branchId ?? null },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      title: rows[0].title,
      bodyText: rows[0].body_text,
      publishedAt: new Date(rows[0].published_at).toISOString(),
    };
  }
}
