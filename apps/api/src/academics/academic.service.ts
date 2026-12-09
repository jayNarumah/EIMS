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
  AcademicClassGroupSummary,
  AcademicClassSummary,
  AcademicSectionSummary,
  AcademicSessionSummary,
  AcademicSubjectSummary,
  AcademicTermSummary,
  CreateAcademicClassGroupRequest,
  CreateAcademicClassRequest,
  CreateAcademicSectionRequest,
  CreateAcademicSessionRequest,
  CreateAcademicSubjectRequest,
  CreateAcademicTermRequest,
} from '@plentywise/contracts';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

@Injectable()
export class AcademicService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
  ) {}

  async listSessions(tenantId: string): Promise<AcademicSessionSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: Array<{
      id: string;
      code: string;
      name: string;
      starts_on: string;
      ends_on: string;
      status: string;
      created_at: Date;
    }> = await ds.query(
      `
      SELECT id, code, name, starts_on::text, ends_on::text, status, created_at
      FROM academic_sessions
      ORDER BY starts_on DESC
      `,
    );
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      status: row.status as AcademicSessionSummary['status'],
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async createSession(
    tenantId: string,
    input: CreateAcademicSessionRequest,
  ): Promise<AcademicSessionSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (input.endsOn < input.startsOn) {
      throw new BadRequestException('endsOn must be on or after startsOn');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    try {
      const rows: Array<{
        id: string;
        code: string;
        name: string;
        starts_on: string;
        ends_on: string;
        status: string;
        created_at: Date;
      }> = await ds.query(
        `
        INSERT INTO academic_sessions (code, name, starts_on, ends_on, status)
        VALUES ($1, $2, $3::date, $4::date, $5)
        RETURNING id, code, name, starts_on::text, ends_on::text, status, created_at
        `,
        [input.code, input.name, input.startsOn, input.endsOn, input.status],
      );
      const row = rows[0];
      return {
        id: row.id,
        code: row.code,
        name: row.name,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
        status: row.status as AcademicSessionSummary['status'],
        createdAt: new Date(row.created_at).toISOString(),
      };
    } catch (error) {
      throw this.mapUniqueConflict(error, 'Session code already exists');
    }
  }

  async listTerms(tenantId: string, sessionId?: string): Promise<AcademicTermSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: Array<{
      id: string;
      session_id: string;
      code: string;
      name: string;
      starts_on: string;
      ends_on: string;
      status: string;
      created_at: Date;
    }> = await ds.query(
      sessionId
        ? `
          SELECT id, session_id, code, name, starts_on::text, ends_on::text, status, created_at
          FROM academic_terms
          WHERE session_id = $1
          ORDER BY starts_on ASC
          `
        : `
          SELECT id, session_id, code, name, starts_on::text, ends_on::text, status, created_at
          FROM academic_terms
          ORDER BY starts_on DESC
          `,
      sessionId ? [sessionId] : [],
    );
    return rows.map((row) => ({
      id: row.id,
      sessionId: row.session_id,
      code: row.code,
      name: row.name,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      status: row.status as AcademicTermSummary['status'],
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async createTerm(
    tenantId: string,
    input: CreateAcademicTermRequest,
  ): Promise<AcademicTermSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (input.endsOn < input.startsOn) {
      throw new BadRequestException('endsOn must be on or after startsOn');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const sessions = await ds.query(
      `SELECT id, starts_on::text AS starts_on, ends_on::text AS ends_on FROM academic_sessions WHERE id = $1`,
      [input.sessionId],
    );
    if (!sessions[0]) {
      throw new NotFoundException('Academic session not found');
    }
    if (input.startsOn < sessions[0].starts_on || input.endsOn > sessions[0].ends_on) {
      throw new BadRequestException('Term dates must fall within the parent session');
    }
    try {
      const rows = await ds.query(
        `
        INSERT INTO academic_terms (session_id, code, name, starts_on, ends_on, status)
        VALUES ($1, $2, $3, $4::date, $5::date, $6)
        RETURNING id, session_id, code, name, starts_on::text, ends_on::text, status, created_at
        `,
        [input.sessionId, input.code, input.name, input.startsOn, input.endsOn, input.status],
      );
      const row = rows[0];
      return {
        id: row.id,
        sessionId: row.session_id,
        code: row.code,
        name: row.name,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
        status: row.status,
        createdAt: new Date(row.created_at).toISOString(),
      };
    } catch (error) {
      throw this.mapUniqueConflict(error, 'Term code already exists for this session');
    }
  }

  async listSections(tenantId: string): Promise<AcademicSectionSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: Array<{
      id: string;
      code: string;
      name: string;
      sort_order: number;
      status: string;
      created_at: Date;
    }> = await ds.query(
      `
      SELECT id, code, name, sort_order, status, created_at
      FROM academic_sections
      ORDER BY sort_order ASC, name ASC
      `,
    );
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      sortOrder: row.sort_order,
      status: row.status as AcademicSectionSummary['status'],
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async createSection(
    tenantId: string,
    input: CreateAcademicSectionRequest,
  ): Promise<AcademicSectionSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    try {
      const rows: Array<{
        id: string;
        code: string;
        name: string;
        sort_order: number;
        status: string;
        created_at: Date;
      }> = await ds.query(
        `
        INSERT INTO academic_sections (code, name, sort_order, status)
        VALUES ($1, $2, $3, 'active')
        RETURNING id, code, name, sort_order, status, created_at
        `,
        [input.code, input.name, input.sortOrder],
      );
      const row = rows[0];
      return {
        id: row.id,
        code: row.code,
        name: row.name,
        sortOrder: row.sort_order,
        status: row.status as AcademicSectionSummary['status'],
        createdAt: new Date(row.created_at).toISOString(),
      };
    } catch (error) {
      throw this.mapUniqueConflict(error, 'Section code already exists');
    }
  }

  async listClassGroups(
    tenantId: string,
    sectionId?: string,
  ): Promise<AcademicClassGroupSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: Array<{
      id: string;
      section_id: string;
      code: string;
      name: string;
      sort_order: number;
      status: string;
      created_at: Date;
    }> = sectionId
      ? await ds.query(
          `
          SELECT id, section_id, code, name, sort_order, status, created_at
          FROM academic_class_groups
          WHERE section_id = $1
          ORDER BY sort_order ASC, name ASC
          `,
          [sectionId],
        )
      : await ds.query(
          `
          SELECT id, section_id, code, name, sort_order, status, created_at
          FROM academic_class_groups
          ORDER BY sort_order ASC, name ASC
          `,
        );
    return rows.map((row) => ({
      id: row.id,
      sectionId: row.section_id,
      code: row.code,
      name: row.name,
      sortOrder: row.sort_order,
      status: row.status as AcademicClassGroupSummary['status'],
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async createClassGroup(
    tenantId: string,
    input: CreateAcademicClassGroupRequest,
  ): Promise<AcademicClassGroupSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const sections: Array<{ id: string }> = await ds.query(
      `SELECT id FROM academic_sections WHERE id = $1 AND status <> 'archived'`,
      [input.sectionId],
    );
    if (!sections[0]) {
      throw new NotFoundException('Section not found');
    }
    try {
      const rows: Array<{
        id: string;
        section_id: string;
        code: string;
        name: string;
        sort_order: number;
        status: string;
        created_at: Date;
      }> = await ds.query(
        `
        INSERT INTO academic_class_groups (section_id, code, name, sort_order, status)
        VALUES ($1, $2, $3, $4, 'active')
        RETURNING id, section_id, code, name, sort_order, status, created_at
        `,
        [input.sectionId, input.code, input.name, input.sortOrder],
      );
      const row = rows[0];
      return {
        id: row.id,
        sectionId: row.section_id,
        code: row.code,
        name: row.name,
        sortOrder: row.sort_order,
        status: row.status as AcademicClassGroupSummary['status'],
        createdAt: new Date(row.created_at).toISOString(),
      };
    } catch (error) {
      throw this.mapUniqueConflict(error, 'Class group code already exists in this section');
    }
  }

  async listSubjects(tenantId: string): Promise<AcademicSubjectSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: Array<{
      id: string;
      code: string;
      name: string;
      status: string;
      created_at: Date;
    }> = await ds.query(
      `
      SELECT id, code, name, status, created_at
      FROM academic_subjects
      ORDER BY name ASC
      `,
    );
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      status: row.status as AcademicSubjectSummary['status'],
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async createSubject(
    tenantId: string,
    input: CreateAcademicSubjectRequest,
  ): Promise<AcademicSubjectSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    try {
      const rows: Array<{
        id: string;
        code: string;
        name: string;
        status: string;
        created_at: Date;
      }> = await ds.query(
        `
        INSERT INTO academic_subjects (code, name, status)
        VALUES ($1, $2, 'active')
        RETURNING id, code, name, status, created_at
        `,
        [input.code, input.name],
      );
      const row = rows[0];
      return {
        id: row.id,
        code: row.code,
        name: row.name,
        status: row.status as AcademicSubjectSummary['status'],
        createdAt: new Date(row.created_at).toISOString(),
      };
    } catch (error) {
      throw this.mapUniqueConflict(error, 'Subject code already exists');
    }
  }

  async listClasses(
    tenantId: string,
    grants: GrantTuple[],
    filters?: { branchId?: string; sessionId?: string },
  ): Promise<AcademicClassSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const accessible = resolveAccessibleScopeIds(
      grants,
      PermissionKeys.ACADEMICS_CLASSES_VIEW,
      'branch',
    );
    if (accessible !== 'all' && accessible.length === 0) {
      return [];
    }
    if (filters?.branchId) {
      this.assertBranchAccess(grants, PermissionKeys.ACADEMICS_CLASSES_VIEW, filters.branchId);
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
    if (filters?.sessionId) {
      params.push(filters.sessionId);
      where.push(`session_id = $${params.length}`);
    }

    const sql = `
      SELECT id, branch_id, section_id, class_group_id, session_id, code, name, capacity, status, created_at
      FROM academic_classes
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY created_at ASC
    `;
    const rows: Array<{
      id: string;
      branch_id: string;
      section_id: string;
      class_group_id: string | null;
      session_id: string;
      code: string;
      name: string;
      capacity: number | null;
      status: string;
      created_at: Date;
    }> = await ds.query(sql, params);
    return rows.map((row) => this.toClassSummary(row));
  }

  async createClass(
    tenantId: string,
    grants: GrantTuple[],
    input: CreateAcademicClassRequest,
  ): Promise<AcademicClassSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    this.assertBranchAccess(grants, PermissionKeys.ACADEMICS_CLASSES_MANAGE, input.branchId);

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertRefs(ds, input);

    try {
      const rows: Array<{
        id: string;
        branch_id: string;
        section_id: string;
        class_group_id: string | null;
        session_id: string;
        code: string;
        name: string;
        capacity: number | null;
        status: string;
        created_at: Date;
      }> = await ds.query(
        `
        INSERT INTO academic_classes (
          branch_id, section_id, class_group_id, session_id, code, name, capacity, status
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')
        RETURNING id, branch_id, section_id, class_group_id, session_id, code, name, capacity, status, created_at
        `,
        [
          input.branchId,
          input.sectionId,
          input.classGroupId ?? null,
          input.sessionId,
          input.code,
          input.name,
          input.capacity ?? null,
        ],
      );
      return this.toClassSummary(rows[0]);
    } catch (error) {
      throw this.mapUniqueConflict(error, 'Class code already exists for this branch and session');
    }
  }

  private assertBranchAccess(grants: GrantTuple[], permission: string, branchId: string) {
    if (!grantAllows(grants, permission, 'branch', branchId)) {
      throw new ForbiddenException('Branch access denied');
    }
  }

  private async assertRefs(
    ds: { query: (sql: string, params?: unknown[]) => Promise<unknown[]> },
    input: CreateAcademicClassRequest,
  ) {
    const branches = await ds.query(
      `SELECT id FROM branches WHERE id = $1 AND status <> 'archived'`,
      [input.branchId],
    );
    if (!branches[0]) {
      throw new NotFoundException('Branch not found');
    }
    const sections = await ds.query(
      `SELECT id FROM academic_sections WHERE id = $1 AND status <> 'archived'`,
      [input.sectionId],
    );
    if (!sections[0]) {
      throw new NotFoundException('Section not found');
    }
    const sessions = await ds.query(
      `SELECT id FROM academic_sessions WHERE id = $1 AND status <> 'archived'`,
      [input.sessionId],
    );
    if (!sessions[0]) {
      throw new NotFoundException('Session not found');
    }
    if (input.classGroupId) {
      const groups = await ds.query(
        `
        SELECT id FROM academic_class_groups
        WHERE id = $1 AND section_id = $2 AND status <> 'archived'
        `,
        [input.classGroupId, input.sectionId],
      );
      if (!groups[0]) {
        throw new BadRequestException('Class group must belong to the selected section');
      }
    }
  }

  private toClassSummary(row: {
    id: string;
    branch_id: string;
    section_id: string;
    class_group_id: string | null;
    session_id: string;
    code: string;
    name: string;
    capacity: number | null;
    status: string;
    created_at: Date;
  }): AcademicClassSummary {
    return {
      id: row.id,
      branchId: row.branch_id,
      sectionId: row.section_id,
      classGroupId: row.class_group_id,
      sessionId: row.session_id,
      code: row.code,
      name: row.name,
      capacity: row.capacity,
      status: row.status as AcademicClassSummary['status'],
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  private mapUniqueConflict(error: unknown, message: string): Error {
    const text = error instanceof Error ? error.message : String(error);
    if (text.includes('duplicate key') || text.includes('_unique')) {
      return new ConflictException(message);
    }
    return error instanceof Error ? error : new Error(text);
  }
}
