import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PermissionKeys,
  grantAllows,
  type GrantTuple,
} from '@plentywise/authz';
import type {
  FamilyChildSummary,
  GrantFamilyAccessRequest,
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

      const guardians = await queryRunner.query(
        `
        SELECT g.id
        FROM guardians g
        INNER JOIN student_guardians sg ON sg.guardian_id = g.id
        WHERE sg.student_id = $1
        ORDER BY sg.is_primary DESC, g.created_at ASC
        LIMIT 1
        `,
        [input.studentId],
      );

      await queryRunner.query(
        `
        INSERT INTO family_student_links (
          family_user_id, student_id, guardian_id, relationship, verified_at, created_by
        )
        VALUES ($1, $2, $3, $4, NOW(), $5)
        ON CONFLICT (family_user_id, student_id) DO UPDATE SET
          relationship = EXCLUDED.relationship,
          verified_at = NOW(),
          guardian_id = COALESCE(EXCLUDED.guardian_id, family_student_links.guardian_id)
        `,
        [
          familyUserId,
          input.studentId,
          guardians[0]?.id ?? null,
          input.relationship ?? 'guardian',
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
}
