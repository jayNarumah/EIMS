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
  hasPermissionGrant,
  resolveAccessibleScopeIds,
  type GrantTuple,
} from '@plentywise/authz';
import type {
  AssignStaffRoleRequest,
  CreateStaffRequest,
  RoleTemplate,
  StaffMemberSummary,
  StaffReportSummary,
  StaffRoleAssignment,
} from '@plentywise/contracts';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { hashPassword } from '../auth/password.util';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

@Injectable()
export class HrService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
  ) {}

  async listStaff(
    tenantId: string,
    grants: GrantTuple[],
    filters?: { branchId?: string; employmentStatus?: string },
  ): Promise<StaffMemberSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const accessible = resolveAccessibleScopeIds(grants, PermissionKeys.HR_STAFF_VIEW, 'branch');
    if (accessible !== 'all' && accessible.length === 0) {
      return [];
    }
    if (filters?.branchId) {
      this.assertBranch(grants, PermissionKeys.HR_STAFF_VIEW, filters.branchId);
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];

    if (accessible !== 'all') {
      params.push(accessible);
      // Institution-assigned staff without home branch remain visible only to institution grants.
      where.push(`(home_branch_id = ANY($${params.length}::uuid[]))`);
    }
    if (filters?.branchId) {
      params.push(filters.branchId);
      where.push(`home_branch_id = $${params.length}`);
    }
    if (filters?.employmentStatus) {
      params.push(filters.employmentStatus);
      where.push(`employment_status = $${params.length}`);
    }

    const rows = await ds.query(
      `
      SELECT id, email, display_name, employee_code, phone, hire_date::text, employment_status,
             home_branch_id, status, created_at
      FROM staff_users
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY display_name ASC
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => this.toStaff(row));
  }

  async createStaff(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateStaffRequest,
  ): Promise<StaffMemberSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (input.homeBranchId) {
      this.assertBranch(grants, PermissionKeys.HR_STAFF_MANAGE, input.homeBranchId);
    } else if (!grantAllows(grants, PermissionKeys.HR_STAFF_MANAGE, 'institution', null)) {
      throw new ForbiddenException('Institution-scoped staff create requires institution grant');
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    if (input.homeBranchId) {
      const branches = await ds.query(
        `SELECT id FROM branches WHERE id = $1 AND status <> 'archived'`,
        [input.homeBranchId],
      );
      if (!branches[0]) {
        throw new NotFoundException('Branch not found');
      }
    }

    if (
      (input.roleAssignments?.length ?? 0) > 0 &&
      !hasPermissionGrant(grants, PermissionKeys.HR_ROLES_ASSIGN)
    ) {
      throw new ForbiddenException('Missing permission to assign roles');
    }

    const current = await this.countStaff(ds);
    await this.entitlements.assertWithinLimit(tenantId, 'limits.staff', current, 1);

    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const rows = await queryRunner.query(
        `
        INSERT INTO staff_users (
          email, display_name, password_hash, status, employee_code, phone, hire_date,
          employment_status, home_branch_id
        )
        VALUES ($1, $2, $3, 'active', $4, $5, $6::date, 'active', $7)
        RETURNING id, email, display_name, employee_code, phone, hire_date::text, employment_status,
                  home_branch_id, status, created_at
        `,
        [
          input.email.toLowerCase(),
          input.displayName,
          hashPassword(input.password),
          input.employeeCode ?? null,
          input.phone ?? null,
          input.hireDate ?? null,
          input.homeBranchId ?? null,
        ],
      );
      const staff = this.toStaff(rows[0]);

      for (const assignment of input.roleAssignments ?? []) {
        await this.insertRoleAssignment(queryRunner, staff.id, assignment, grants);
      }

      await queryRunner.commitTransaction();
      await this.audit.record({
        tenantId,
        actorId,
        action: 'hr.staff.create',
        resource: `staff:${staff.id}`,
        scope: input.homeBranchId ? `branch:${input.homeBranchId}` : 'institution',
        payload: { email: staff.email },
      });
      return staff;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw this.mapConflict(error, 'Staff email or employee code already exists');
    } finally {
      await queryRunner.release();
    }
  }

  async listRoles(tenantId: string): Promise<RoleTemplate[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `SELECT id, code, name FROM roles WHERE active = TRUE ORDER BY name ASC`,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id as string,
      code: row.code as string,
      name: row.name as string,
    }));
  }

  async listAssignments(
    tenantId: string,
    grants: GrantTuple[],
    staffId: string,
  ): Promise<StaffRoleAssignment[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertCanViewStaff(ds, grants, staffId);

    const rows = await ds.query(
      `
      SELECT ur.id, ur.role_id, r.code AS role_code, r.name AS role_name,
             ur.scope_type, ur.scope_id, ur.valid_from, ur.valid_to
      FROM staff_user_roles ur
      INNER JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = $1
      ORDER BY ur.created_at ASC
      `,
      [staffId],
    );
    return rows.map((row: Record<string, unknown>) => this.toAssignment(row));
  }

  async assignRole(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    staffId: string,
    input: AssignStaffRoleRequest,
  ): Promise<StaffRoleAssignment> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (!grantAllows(grants, PermissionKeys.HR_ROLES_ASSIGN, 'institution', null)) {
      if (input.scopeType !== 'branch' || !input.scopeId) {
        throw new ForbiddenException('Branch-scoped assigners must set branch scope');
      }
      this.assertBranch(grants, PermissionKeys.HR_ROLES_ASSIGN, input.scopeId);
    }
    if (input.scopeType === 'branch' && !input.scopeId) {
      throw new BadRequestException('scopeId is required for branch-scoped role assignments');
    }
    if (input.scopeType === 'institution' && input.scopeId) {
      throw new BadRequestException('scopeId must be null for institution-scoped assignments');
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertCanViewStaff(ds, grants, staffId);

    const queryRunner = ds.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const assignment = await this.insertRoleAssignment(queryRunner, staffId, input, grants);
      await queryRunner.commitTransaction();
      await this.audit.record({
        tenantId,
        actorId,
        action: 'hr.roles.assign',
        resource: `staff:${staffId}`,
        scope: input.scopeType === 'branch' ? `branch:${input.scopeId}` : 'institution',
        payload: { roleCode: input.roleCode, scopeType: input.scopeType, scopeId: input.scopeId ?? null },
      });
      return assignment;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw this.mapConflict(error, 'Role assignment already exists for this scope');
    } finally {
      await queryRunner.release();
    }
  }

  async revokeRole(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    staffId: string,
    assignmentId: string,
  ): Promise<void> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, scope_type, scope_id
      FROM staff_user_roles
      WHERE id = $1 AND user_id = $2
      `,
      [assignmentId, staffId],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundException('Role assignment not found');
    }
    if (row.scope_type === 'branch' && row.scope_id) {
      this.assertBranch(grants, PermissionKeys.HR_ROLES_ASSIGN, row.scope_id);
    } else if (!grantAllows(grants, PermissionKeys.HR_ROLES_ASSIGN, 'institution', null)) {
      throw new ForbiddenException('Insufficient permissions to revoke institution assignment');
    }

    await ds.query(`DELETE FROM staff_user_roles WHERE id = $1`, [assignmentId]);
    await this.audit.record({
      tenantId,
      actorId,
      action: 'hr.roles.revoke',
      resource: `staff:${staffId}`,
      scope: row.scope_type === 'branch' ? `branch:${row.scope_id}` : 'institution',
      payload: { assignmentId },
    });
  }

  async staffReport(tenantId: string, grants: GrantTuple[]): Promise<StaffReportSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const accessible = resolveAccessibleScopeIds(grants, PermissionKeys.HR_REPORTS_EXPORT, 'branch');
    if (accessible !== 'all' && accessible.length === 0) {
      throw new ForbiddenException('Branch access denied');
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params = accessible === 'all' ? [] : [accessible];
    const staffFilter =
      accessible === 'all' ? '' : 'WHERE home_branch_id = ANY($1::uuid[])';

    const statusRows: Array<{ employment_status: string; count: string }> = await ds.query(
      `
      SELECT employment_status, COUNT(*)::text AS count
      FROM staff_users
      ${staffFilter}
      GROUP BY employment_status
      `,
      params,
    );

    const byBranch: Array<{ branch_id: string | null; branch_name: string; count: string }> =
      await ds.query(
        `
        SELECT b.id AS branch_id, COALESCE(b.name, 'Unassigned') AS branch_name, COUNT(s.id)::text AS count
        FROM staff_users s
        LEFT JOIN branches b ON b.id = s.home_branch_id
        ${
          accessible === 'all'
            ? ''
            : 'WHERE s.home_branch_id = ANY($1::uuid[])'
        }
        GROUP BY b.id, b.name
        ORDER BY branch_name ASC
        `,
        params,
      );

    const roleRows: Array<{ count: string }> = await ds.query(
      accessible === 'all'
        ? `SELECT COUNT(*)::text AS count FROM staff_user_roles`
        : `
          SELECT COUNT(*)::text AS count
          FROM staff_user_roles ur
          INNER JOIN staff_users s ON s.id = ur.user_id
          WHERE s.home_branch_id = ANY($1::uuid[])
          `,
      params,
    );

    const byEmploymentStatus: Record<string, number> = {};
    let totalStaff = 0;
    for (const row of statusRows) {
      const count = Number(row.count);
      byEmploymentStatus[row.employment_status] = count;
      totalStaff += count;
    }

    return {
      generatedAt: new Date().toISOString(),
      totalStaff,
      byEmploymentStatus,
      byBranch: byBranch.map((row) => ({
        branchId: row.branch_id,
        branchName: row.branch_name,
        count: Number(row.count),
      })),
      roleAssignmentCount: Number(roleRows[0]?.count ?? 0),
    };
  }

  private async insertRoleAssignment(
    runner: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    staffId: string,
    input: { roleCode: string; scopeType: 'institution' | 'branch'; scopeId?: string | null },
    grants: GrantTuple[],
  ): Promise<StaffRoleAssignment> {
    if (input.scopeType === 'branch') {
      if (!input.scopeId) {
        throw new BadRequestException('scopeId is required for branch-scoped role assignments');
      }
      this.assertBranch(grants, PermissionKeys.HR_ROLES_ASSIGN, input.scopeId);
      const branches = await runner.query(
        `SELECT id FROM branches WHERE id = $1 AND status <> 'archived'`,
        [input.scopeId],
      );
      if (!branches[0]) {
        throw new NotFoundException('Branch not found');
      }
    } else if (!grantAllows(grants, PermissionKeys.HR_ROLES_ASSIGN, 'institution', null)) {
      throw new ForbiddenException('Institution role assignment requires institution grant');
    }

    const roles = await runner.query(
      `SELECT id, code, name FROM roles WHERE code = $1 AND active = TRUE`,
      [input.roleCode],
    );
    const role = roles[0] as { id: string; code: string; name: string } | undefined;
    if (!role) {
      throw new NotFoundException(`Role not found: ${input.roleCode}`);
    }
    await this.assertNoPrivilegeEscalation(runner, grants, role.id, input.scopeType, input.scopeId);

    const rows = await runner.query(
      `
      INSERT INTO staff_user_roles (user_id, role_id, scope_type, scope_id)
      VALUES ($1, $2, $3, $4)
      RETURNING id, role_id, scope_type, scope_id, valid_from, valid_to
      `,
      [staffId, role.id, input.scopeType, input.scopeType === 'branch' ? input.scopeId : null],
    );
    const row = rows[0] as Record<string, unknown>;
    return {
      id: row.id as string,
      roleId: role.id,
      roleCode: role.code,
      roleName: role.name,
      scopeType: row.scope_type as string,
      scopeId: (row.scope_id as string | null) ?? null,
      validFrom: new Date(row.valid_from as Date).toISOString(),
      validTo: row.valid_to ? new Date(row.valid_to as Date).toISOString() : null,
    };
  }

  /**
   * INV-03: assigners may only grant roles whose permissions are a subset of their own grants.
   * Prevents hr.roles.assign holders from escalating to school_super_admin.
   */
  private async assertNoPrivilegeEscalation(
    runner: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    grants: GrantTuple[],
    roleId: string,
    scopeType: 'institution' | 'branch',
    scopeId?: string | null,
  ) {
    const permissions = (await runner.query(
      `
      SELECT p.code
      FROM role_permissions rp
      INNER JOIN permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = $1
      `,
      [roleId],
    )) as Array<{ code: string }>;
    for (const row of permissions) {
      if (scopeType === 'institution') {
        if (!hasPermissionGrant(grants, row.code)) {
          throw new ForbiddenException(
            `Cannot assign role that includes permission you lack: ${row.code}`,
          );
        }
      } else {
        if (!grantAllows(grants, row.code, 'branch', scopeId ?? null)) {
          throw new ForbiddenException(
            `Cannot assign role that includes permission you lack at this branch: ${row.code}`,
          );
        }
      }
    }
  }

  private async assertCanViewStaff(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    grants: GrantTuple[],
    staffId: string,
  ) {
    const rows = await ds.query(
      `SELECT id, home_branch_id FROM staff_users WHERE id = $1`,
      [staffId],
    );
    const staff = rows[0] as { id: string; home_branch_id: string | null } | undefined;
    if (!staff) {
      throw new NotFoundException('Staff member not found');
    }
    if (staff.home_branch_id) {
      this.assertBranch(grants, PermissionKeys.HR_STAFF_VIEW, staff.home_branch_id);
    } else if (!grantAllows(grants, PermissionKeys.HR_STAFF_VIEW, 'institution', null)) {
      throw new ForbiddenException('Branch access denied');
    }
  }

  private async countStaff(ds: {
    query: (sql: string, params?: unknown[]) => Promise<Array<{ count: string }>>;
  }) {
    const rows = await ds.query(
      `SELECT COUNT(*)::text AS count FROM staff_users WHERE employment_status <> 'terminated'`,
    );
    return Number(rows[0]?.count ?? 0);
  }

  private assertBranch(grants: GrantTuple[], permission: string, branchId: string) {
    if (!grantAllows(grants, permission, 'branch', branchId)) {
      throw new ForbiddenException('Branch access denied');
    }
  }

  private toStaff(row: Record<string, unknown>): StaffMemberSummary {
    return {
      id: row.id as string,
      email: row.email as string,
      displayName: row.display_name as string,
      employeeCode: (row.employee_code as string | null) ?? null,
      phone: (row.phone as string | null) ?? null,
      hireDate: (row.hire_date as string | null) ?? null,
      employmentStatus: row.employment_status as StaffMemberSummary['employmentStatus'],
      homeBranchId: (row.home_branch_id as string | null) ?? null,
      status: row.status as StaffMemberSummary['status'],
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }

  private toAssignment(row: Record<string, unknown>): StaffRoleAssignment {
    return {
      id: row.id as string,
      roleId: row.role_id as string,
      roleCode: row.role_code as string,
      roleName: row.role_name as string,
      scopeType: row.scope_type as string,
      scopeId: (row.scope_id as string | null) ?? null,
      validFrom: new Date(row.valid_from as Date).toISOString(),
      validTo: row.valid_to ? new Date(row.valid_to as Date).toISOString() : null,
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
