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
  CreateHrApplicationRequest,
  CreateHrVacancyRequest,
  CreateStaffRequest,
  ExitStaffRequest,
  HireHrApplicationRequest,
  RoleTemplate,
  StaffMemberSummary,
  StaffReportSummary,
  StaffRoleAssignment,
  UpdateStaffRequest,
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
      SELECT id, email, display_name, employee_code, phone, hire_date::text, date_of_birth::text,
             gender, staff_category, job_title, has_disability, disability_category, disability_notes,
             employment_status, home_branch_id, status, created_at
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
      const hasDisability = Boolean(input.hasDisability);
      const rows = await queryRunner.query(
        `
        INSERT INTO staff_users (
          email, display_name, password_hash, status, employee_code, phone, hire_date,
          date_of_birth, gender, staff_category, job_title,
          has_disability, disability_category, disability_notes,
          employment_status, home_branch_id
        )
        VALUES (
          $1, $2, $3, 'active', $4, $5, $6::date,
          $7::date, $8, $9, $10, $11, $12, $13, 'active', $14
        )
        RETURNING id, email, display_name, employee_code, phone, hire_date::text, date_of_birth::text,
                  gender, staff_category, job_title, has_disability, disability_category, disability_notes,
                  employment_status, home_branch_id, status, created_at
        `,
        [
          input.email.toLowerCase(),
          input.displayName,
          hashPassword(input.password),
          input.employeeCode ?? null,
          input.phone ?? null,
          input.hireDate ?? null,
          input.dateOfBirth ?? null,
          input.gender ?? 'unspecified',
          input.staffCategory ?? 'teaching',
          input.jobTitle ?? null,
          hasDisability,
          hasDisability ? (input.disabilityCategory ?? 'unspecified') : null,
          hasDisability ? (input.disabilityNotes ?? null) : null,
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

  async updateStaff(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    staffId: string,
    input: UpdateStaffRequest,
  ): Promise<StaffMemberSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const viewable = await ds.query(`SELECT id, home_branch_id FROM staff_users WHERE id = $1`, [
      staffId,
    ]);
    const staffRow = viewable[0] as { id: string; home_branch_id: string | null } | undefined;
    if (!staffRow) {
      throw new NotFoundException('Staff member not found');
    }
    if (staffRow.home_branch_id) {
      this.assertBranch(grants, PermissionKeys.HR_STAFF_MANAGE, staffRow.home_branch_id);
    } else if (!grantAllows(grants, PermissionKeys.HR_STAFF_MANAGE, 'institution', null)) {
      throw new ForbiddenException('Institution-scoped staff update requires institution grant');
    }

    const existingRows = await ds.query(
      `
      SELECT id, email, display_name, employee_code, phone, hire_date::text, date_of_birth::text,
             gender, staff_category, job_title, has_disability, disability_category, disability_notes,
             employment_status, home_branch_id, status, created_at
      FROM staff_users WHERE id = $1::uuid
      `,
      [staffId],
    );
    const existing = existingRows[0] as Record<string, unknown> | undefined;
    if (!existing) {
      throw new NotFoundException('Staff member not found');
    }
    if (input.homeBranchId) {
      this.assertBranch(grants, PermissionKeys.HR_STAFF_MANAGE, input.homeBranchId);
    }

    const current = this.toStaff(existing);
    const hasDisability =
      input.hasDisability === undefined ? Boolean(current.hasDisability) : Boolean(input.hasDisability);
    const disabilityCategory = hasDisability
      ? (input.disabilityCategory ?? current.disabilityCategory ?? 'unspecified')
      : null;
    const disabilityNotes = hasDisability
      ? (input.disabilityNotes !== undefined ? input.disabilityNotes : current.disabilityNotes ?? null)
      : null;

    const rows = await ds.query(
      `
      UPDATE staff_users SET
        display_name = COALESCE($2, display_name),
        employee_code = CASE WHEN $3::boolean THEN $4 ELSE employee_code END,
        phone = CASE WHEN $5::boolean THEN $6 ELSE phone END,
        hire_date = CASE WHEN $7::boolean THEN $8::date ELSE hire_date END,
        date_of_birth = CASE WHEN $9::boolean THEN $10::date ELSE date_of_birth END,
        gender = COALESCE($11, gender),
        staff_category = COALESCE($12, staff_category),
        job_title = CASE WHEN $13::boolean THEN $14 ELSE job_title END,
        has_disability = $15,
        disability_category = $16,
        disability_notes = $17,
        home_branch_id = CASE WHEN $18::boolean THEN $19::uuid ELSE home_branch_id END,
        employment_status = COALESCE($20, employment_status),
        updated_at = NOW()
      WHERE id = $1::uuid
      RETURNING id, email, display_name, employee_code, phone, hire_date::text, date_of_birth::text,
                gender, staff_category, job_title, has_disability, disability_category, disability_notes,
                employment_status, home_branch_id, status, created_at
      `,
      [
        staffId,
        input.displayName ?? null,
        input.employeeCode !== undefined,
        input.employeeCode ?? null,
        input.phone !== undefined,
        input.phone ?? null,
        input.hireDate !== undefined,
        input.hireDate ?? null,
        input.dateOfBirth !== undefined,
        input.dateOfBirth ?? null,
        input.gender ?? null,
        input.staffCategory ?? null,
        input.jobTitle !== undefined,
        input.jobTitle ?? null,
        hasDisability,
        disabilityCategory,
        disabilityNotes,
        input.homeBranchId !== undefined,
        input.homeBranchId ?? null,
        input.employmentStatus ?? null,
      ],
    );
    const updated = this.toStaff(rows[0]);
    await this.audit.record({
      tenantId,
      actorId,
      action: 'hr.staff.update',
      resource: `staff:${staffId}`,
      scope: updated.homeBranchId ? `branch:${updated.homeBranchId}` : 'institution',
      payload: { hasDisability: updated.hasDisability },
    });
    return updated;
  }

  async listRoles(tenantId: string): Promise<RoleTemplate[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    try {
      const rows = await ds.query(
        `
        SELECT r.id, r.code, r.name,
               COALESCE(r.is_custom, FALSE) AS is_custom,
               COALESCE(
                 (
                   SELECT array_agg(p.code ORDER BY p.code)
                   FROM role_permissions rp
                   INNER JOIN permissions p ON p.id = rp.permission_id
                   WHERE rp.role_id = r.id AND p.active = TRUE
                 ),
                 ARRAY[]::text[]
               ) AS permission_codes
        FROM roles r
        WHERE r.active = TRUE
        ORDER BY COALESCE(r.is_custom, FALSE) ASC, r.name ASC
        `,
      );
      return rows.map((row: Record<string, unknown>) => ({
        id: row.id as string,
        code: row.code as string,
        name: row.name as string,
        custom: Boolean(row.is_custom),
        permissionCodes: Array.isArray(row.permission_codes)
          ? (row.permission_codes as string[])
          : [],
      }));
    } catch {
      const rows = await ds.query(
        `SELECT id, code, name FROM roles WHERE active = TRUE ORDER BY name ASC`,
      );
      return rows.map((row: Record<string, unknown>) => ({
        id: row.id as string,
        code: row.code as string,
        name: row.name as string,
      }));
    }
  }

  async listPermissionCatalog(
    tenantId: string,
    grants: GrantTuple[],
  ): Promise<Array<{ code: string; description: string | null }>> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (!hasPermissionGrant(grants, PermissionKeys.HR_ROLES_MANAGE)) {
      throw new ForbiddenException('Custom role management permission required');
    }
    const held = [...new Set(grants.map((grant) => grant.permission))];
    if (!held.length) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT code, description
      FROM permissions
      WHERE active = TRUE AND code = ANY($1::text[])
      ORDER BY code ASC
      `,
      [held],
    );
    return rows.map((row: Record<string, unknown>) => ({
      code: String(row.code),
      description: row.description ? String(row.description) : null,
    }));
  }

  /**
   * AUTH-02: create a custom role whose permissions are a subset of the actor's grants.
   * Never authorize by role name — only by permission codes.
   */
  async createCustomRole(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: { code: string; name: string; permissionCodes: string[] },
  ): Promise<RoleTemplate> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (!hasPermissionGrant(grants, PermissionKeys.HR_ROLES_MANAGE)) {
      throw new ForbiddenException('Custom role management permission required');
    }
    const uniqueCodes = [...new Set(input.permissionCodes.map((code) => code.trim()).filter(Boolean))];
    if (!uniqueCodes.length) {
      throw new BadRequestException('Select at least one permission');
    }
    const actorPerms = new Set(grants.map((grant) => grant.permission));
    for (const code of uniqueCodes) {
      if (!actorPerms.has(code)) {
        throw new ForbiddenException(`Cannot grant permission you do not hold: ${code}`);
      }
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const code = input.code.trim().toLowerCase();
    const existing = await ds.query(`SELECT id FROM roles WHERE lower(code) = lower($1)`, [code]);
    if (existing.length) {
      throw new ConflictException('Role code already exists');
    }

    const inserted = await ds.query(
      `
      INSERT INTO roles (code, name, active, is_custom)
      VALUES ($1, $2, TRUE, TRUE)
      RETURNING id, code, name, is_custom
      `,
      [code, input.name.trim()],
    );
    const roleId = inserted[0].id as string;
    const permissionRows = await ds.query(
      `SELECT id, code FROM permissions WHERE active = TRUE AND code = ANY($1::text[])`,
      [uniqueCodes],
    );
    if (permissionRows.length !== uniqueCodes.length) {
      throw new BadRequestException('One or more permission codes are unknown');
    }
    for (const row of permissionRows) {
      await ds.query(
        `INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [roleId, row.id],
      );
    }

    await this.audit.record({
      tenantId,
      actorId,
      action: 'hr.roles.create_custom',
      resource: `role:${code}`,
      payload: { permissionCodes: uniqueCodes },
    });

    return {
      id: roleId,
      code: String(inserted[0].code),
      name: String(inserted[0].name),
      custom: true,
      permissionCodes: uniqueCodes,
    };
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

  async listVacancies(
    tenantId: string,
    grants: GrantTuple[],
    branchId?: string,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (!hasPermissionGrant(grants, PermissionKeys.HR_RECRUITMENT_VIEW)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const accessible = resolveAccessibleScopeIds(grants, PermissionKeys.HR_RECRUITMENT_VIEW, 'branch');
    if (accessible !== 'all' && accessible.length === 0) {
      return [];
    }
    if (branchId) {
      this.assertBranch(grants, PermissionKeys.HR_RECRUITMENT_VIEW, branchId);
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (accessible !== 'all') {
      params.push(accessible);
      where.push(`(branch_id IS NULL OR branch_id = ANY($${params.length}::uuid[]))`);
    }
    if (branchId) {
      params.push(branchId);
      where.push(`(branch_id = $${params.length} OR branch_id IS NULL)`);
    }
    const rows = await ds.query(
      `
      SELECT v.id, v.branch_id, v.title, v.description, v.status, v.created_at,
             b.name AS branch_name,
             (SELECT COUNT(*) FROM hr_applications a WHERE a.vacancy_id = v.id)::int AS application_count
      FROM hr_vacancies v
      LEFT JOIN branches b ON b.id = v.branch_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY v.created_at DESC
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      branchName: row.branch_name,
      title: row.title,
      description: row.description,
      status: row.status,
      applicationCount: Number(row.application_count),
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async createVacancy(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateHrVacancyRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (input.branchId) {
      this.assertBranch(grants, PermissionKeys.HR_RECRUITMENT_MANAGE, input.branchId);
    } else if (!grantAllows(grants, PermissionKeys.HR_RECRUITMENT_MANAGE, 'institution', null)) {
      throw new ForbiddenException('Institution vacancy requires institution grant');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO hr_vacancies (branch_id, title, description, created_by)
      VALUES ($1, $2, $3, $4)
      RETURNING id, branch_id, title, description, status, created_at
      `,
      [input.branchId ?? null, input.title.trim(), input.description ?? null, actorId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'hr.vacancy.create',
      resource: `vacancy:${rows[0].id}`,
      payload: { title: input.title },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      title: rows[0].title,
      description: rows[0].description,
      status: rows[0].status,
      createdAt: new Date(rows[0].created_at as Date).toISOString(),
    };
  }

  async listApplications(tenantId: string, grants: GrantTuple[], vacancyId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (!hasPermissionGrant(grants, PermissionKeys.HR_RECRUITMENT_VIEW)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const vacancies = await ds.query(`SELECT id, branch_id FROM hr_vacancies WHERE id = $1`, [
      vacancyId,
    ]);
    if (!vacancies[0]) {
      throw new NotFoundException('Vacancy not found');
    }
    if (vacancies[0].branch_id) {
      this.assertBranch(grants, PermissionKeys.HR_RECRUITMENT_VIEW, vacancies[0].branch_id);
    }
    const rows = await ds.query(
      `
      SELECT id, vacancy_id, full_name, email, phone, notes, status, staff_user_id, created_at
      FROM hr_applications
      WHERE vacancy_id = $1
      ORDER BY created_at DESC
      `,
      [vacancyId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      vacancyId: row.vacancy_id,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      notes: row.notes,
      status: row.status,
      staffUserId: row.staff_user_id,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async createApplication(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateHrApplicationRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const vacancies = await ds.query(
      `SELECT id, branch_id, status FROM hr_vacancies WHERE id = $1`,
      [input.vacancyId],
    );
    const vacancy = vacancies[0];
    if (!vacancy) {
      throw new NotFoundException('Vacancy not found');
    }
    if (vacancy.status !== 'open') {
      throw new BadRequestException('Vacancy is not open');
    }
    if (vacancy.branch_id) {
      this.assertBranch(grants, PermissionKeys.HR_RECRUITMENT_MANAGE, vacancy.branch_id);
    } else if (!grantAllows(grants, PermissionKeys.HR_RECRUITMENT_MANAGE, 'institution', null)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const rows = await ds.query(
      `
      INSERT INTO hr_applications (vacancy_id, full_name, email, phone, notes)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, vacancy_id, full_name, email, phone, notes, status, created_at
      `,
      [
        input.vacancyId,
        input.fullName.trim(),
        input.email.toLowerCase(),
        input.phone ?? null,
        input.notes ?? null,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'hr.application.create',
      resource: `application:${rows[0].id}`,
      payload: { vacancyId: input.vacancyId },
    });
    return {
      id: rows[0].id,
      vacancyId: rows[0].vacancy_id,
      fullName: rows[0].full_name,
      email: rows[0].email,
      status: rows[0].status,
      createdAt: new Date(rows[0].created_at as Date).toISOString(),
    };
  }

  async hireApplication(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: HireHrApplicationRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const applications = await ds.query(
      `
      SELECT a.id, a.full_name, a.email, a.status, a.vacancy_id, v.branch_id
      FROM hr_applications a
      INNER JOIN hr_vacancies v ON v.id = a.vacancy_id
      WHERE a.id = $1
      `,
      [input.applicationId],
    );
    const application = applications[0];
    if (!application) {
      throw new NotFoundException('Application not found');
    }
    if (application.status === 'hired') {
      throw new ConflictException('Applicant already hired');
    }
    if (application.branch_id) {
      this.assertBranch(grants, PermissionKeys.HR_RECRUITMENT_MANAGE, application.branch_id);
    } else if (!grantAllows(grants, PermissionKeys.HR_RECRUITMENT_MANAGE, 'institution', null)) {
      throw new ForbiddenException('Institution vacancy hire requires institution grant');
    }
    const homeBranchId = input.homeBranchId ?? application.branch_id ?? null;
    const staff = await this.createStaff(tenantId, actorId, grants, {
      email: String(application.email),
      displayName: String(application.full_name),
      password: input.password,
      gender: 'unspecified',
      staffCategory: 'teaching',
      hasDisability: false,
      homeBranchId,
      roleAssignments: [],
    });
    await ds.query(
      `
      UPDATE hr_applications
      SET status = 'hired', staff_user_id = $2, updated_at = NOW()
      WHERE id = $1
      `,
      [input.applicationId, staff.id],
    );
    await ds.query(
      `UPDATE hr_vacancies SET status = 'filled', updated_at = NOW() WHERE id = $1`,
      [application.vacancy_id],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'hr.application.hire',
      resource: `staff:${staff.id}`,
      payload: { applicationId: input.applicationId },
    });
    return staff;
  }

  async exitStaff(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    staffId: string,
    input: ExitStaffRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (!hasPermissionGrant(grants, PermissionKeys.HR_EXIT_MANAGE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    if (staffId === actorId) {
      throw new BadRequestException('Staff cannot offboard their own account');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertCanViewStaff(ds, grants, staffId);
    const existing = await ds.query(
      `SELECT id, home_branch_id, employment_status FROM staff_users WHERE id = $1`,
      [staffId],
    );
    if (!existing[0]) {
      throw new NotFoundException('Staff member not found');
    }
    if (existing[0].home_branch_id) {
      this.assertBranch(grants, PermissionKeys.HR_EXIT_MANAGE, existing[0].home_branch_id);
    } else if (!grantAllows(grants, PermissionKeys.HR_EXIT_MANAGE, 'institution', null)) {
      throw new ForbiddenException('Institution offboarding requires institution grant');
    }
    await ds.query(
      `
      UPDATE staff_users
      SET employment_status = 'terminated', status = 'disabled', updated_at = NOW()
      WHERE id = $1
      `,
      [staffId],
    );
    await ds.query(
      `
      UPDATE staff_user_roles
      SET valid_to = NOW()
      WHERE user_id = $1 AND (valid_to IS NULL OR valid_to > NOW())
      `,
      [staffId],
    );
    await ds.query(
      `
      UPDATE staff_sessions
      SET revoked_at = NOW()
      WHERE user_id = $1 AND revoked_at IS NULL
      `,
      [staffId],
    );
    const rows = await ds.query(
      `
      INSERT INTO staff_exits (staff_user_id, reason, exit_date, created_by)
      VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4)
      RETURNING id, staff_user_id, reason, exit_date::text, created_at
      `,
      [staffId, input.reason.trim(), input.exitDate ?? null, actorId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'hr.staff.exit',
      resource: `staff:${staffId}`,
      payload: { reason: input.reason },
    });
    return {
      id: rows[0].id,
      staffUserId: rows[0].staff_user_id,
      reason: rows[0].reason,
      exitDate: rows[0].exit_date,
      createdAt: new Date(rows[0].created_at as Date).toISOString(),
    };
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

    const genderRows: Array<{ gender: string; count: string }> = await ds.query(
      `
      SELECT gender, COUNT(*)::text AS count
      FROM staff_users
      ${staffFilter}
      GROUP BY gender
      `,
      params,
    );
    const categoryRows: Array<{ staff_category: string; count: string }> = await ds.query(
      `
      SELECT staff_category, COUNT(*)::text AS count
      FROM staff_users
      ${staffFilter}
      GROUP BY staff_category
      `,
      params,
    );
    const disabilityRows: Array<{ disability_category: string | null; count: string }> =
      await ds.query(
        `
        SELECT disability_category, COUNT(*)::text AS count
        FROM staff_users
        ${
          accessible === 'all'
            ? 'WHERE has_disability = TRUE'
            : 'WHERE home_branch_id = ANY($1::uuid[]) AND has_disability = TRUE'
        }
        GROUP BY disability_category
        `,
        params,
      );
    const withDisabilityRows: Array<{ count: string }> = await ds.query(
      `
      SELECT COUNT(*)::text AS count
      FROM staff_users
      ${
        accessible === 'all'
          ? 'WHERE has_disability = TRUE'
          : 'WHERE home_branch_id = ANY($1::uuid[]) AND has_disability = TRUE'
      }
      `,
      params,
    );

    const byGender: Record<string, number> = {};
    for (const row of genderRows) {
      byGender[row.gender] = Number(row.count);
    }
    const byStaffCategory: Record<string, number> = {};
    for (const row of categoryRows) {
      byStaffCategory[row.staff_category] = Number(row.count);
    }
    const byDisability: Record<string, number> = {};
    for (const row of disabilityRows) {
      byDisability[row.disability_category ?? 'unspecified'] = Number(row.count);
    }

    return {
      generatedAt: new Date().toISOString(),
      totalStaff,
      byEmploymentStatus,
      byGender,
      byStaffCategory,
      byDisability,
      staffWithDisability: Number(withDisabilityRows[0]?.count ?? 0),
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
      dateOfBirth: (row.date_of_birth as string | null) ?? null,
      gender: (row.gender as StaffMemberSummary['gender']) ?? 'unspecified',
      staffCategory: (row.staff_category as StaffMemberSummary['staffCategory']) ?? 'teaching',
      jobTitle: (row.job_title as string | null) ?? null,
      hasDisability: Boolean(row.has_disability),
      disabilityCategory:
        (row.disability_category as StaffMemberSummary['disabilityCategory']) ?? null,
      disabilityNotes: (row.disability_notes as string | null) ?? null,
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
