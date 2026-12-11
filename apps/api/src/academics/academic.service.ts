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
  PromoteSessionEnrollmentsRequest,
  PromoteSessionEnrollmentsResult,
  UpdateAcademicClassGroupSuccessorRequest,
  UpdateAcademicSessionSuccessorRequest,
} from '@plentywise/contracts';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

type Queryable = { query: (sql: string, params?: unknown[]) => Promise<unknown[]> };

@Injectable()
export class AcademicService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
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
      successor_session_id: string | null;
      created_at: Date;
    }> = await ds.query(
      `
      SELECT id, code, name, starts_on::text, ends_on::text, status,
             successor_session_id, created_at
      FROM academic_sessions
      ORDER BY starts_on DESC
      `,
    );
    return rows.map((row) => this.toSessionSummary(row));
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
        successor_session_id: string | null;
        created_at: Date;
      }> = await ds.query(
        `
        INSERT INTO academic_sessions (code, name, starts_on, ends_on, status)
        VALUES ($1, $2, $3::date, $4::date, $5)
        RETURNING id, code, name, starts_on::text, ends_on::text, status,
                  successor_session_id, created_at
        `,
        [input.code, input.name, input.startsOn, input.endsOn, input.status],
      );
      return this.toSessionSummary(rows[0]);
    } catch (error) {
      throw this.mapUniqueConflict(error, 'Session code already exists');
    }
  }

  async updateSessionSuccessor(
    tenantId: string,
    sessionId: string,
    input: UpdateAcademicSessionSuccessorRequest,
  ): Promise<AcademicSessionSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const current = await ds.query(`SELECT id FROM academic_sessions WHERE id = $1`, [sessionId]);
    if (!current[0]) {
      throw new NotFoundException('Session not found');
    }
    if (input.successorSessionId) {
      if (input.successorSessionId === sessionId) {
        throw new BadRequestException('A session cannot succeed itself');
      }
      const target = await ds.query(`SELECT id FROM academic_sessions WHERE id = $1`, [
        input.successorSessionId,
      ]);
      if (!target[0]) {
        throw new NotFoundException('Successor session not found');
      }
      await this.assertNoSessionCycle(ds, sessionId, input.successorSessionId);
    }
    const rows: Array<{
      id: string;
      code: string;
      name: string;
      starts_on: string;
      ends_on: string;
      status: string;
      successor_session_id: string | null;
      created_at: Date;
    }> = await ds.query(
      `
      UPDATE academic_sessions
      SET successor_session_id = $2, updated_at = NOW()
      WHERE id = $1
      RETURNING id, code, name, starts_on::text, ends_on::text, status,
                successor_session_id, created_at
      `,
      [sessionId, input.successorSessionId],
    );
    return this.toSessionSummary(rows[0]);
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
      successor_group_id: string | null;
      created_at: Date;
    }> = sectionId
      ? await ds.query(
          `
          SELECT id, section_id, code, name, sort_order, status, successor_group_id, created_at
          FROM academic_class_groups
          WHERE section_id = $1
          ORDER BY sort_order ASC, name ASC
          `,
          [sectionId],
        )
      : await ds.query(
          `
          SELECT id, section_id, code, name, sort_order, status, successor_group_id, created_at
          FROM academic_class_groups
          ORDER BY sort_order ASC, name ASC
          `,
        );
    return rows.map((row) => this.toClassGroupSummary(row));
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
    if (input.successorGroupId) {
      await this.assertValidGroupSuccessor(ds, null, input.sectionId, input.successorGroupId);
    }
    try {
      const rows: Array<{
        id: string;
        section_id: string;
        code: string;
        name: string;
        sort_order: number;
        status: string;
        successor_group_id: string | null;
        created_at: Date;
      }> = await ds.query(
        `
        INSERT INTO academic_class_groups (section_id, code, name, sort_order, status, successor_group_id)
        VALUES ($1, $2, $3, $4, 'active', $5)
        RETURNING id, section_id, code, name, sort_order, status, successor_group_id, created_at
        `,
        [
          input.sectionId,
          input.code,
          input.name,
          input.sortOrder,
          input.successorGroupId ?? null,
        ],
      );
      return this.toClassGroupSummary(rows[0]);
    } catch (error) {
      throw this.mapUniqueConflict(error, 'Class group code already exists in this section');
    }
  }

  async updateClassGroupSuccessor(
    tenantId: string,
    groupId: string,
    input: UpdateAcademicClassGroupSuccessorRequest,
  ): Promise<AcademicClassGroupSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const currentRows: Array<{ id: string; section_id: string }> = await ds.query(
      `SELECT id, section_id FROM academic_class_groups WHERE id = $1`,
      [groupId],
    );
    if (!currentRows[0]) {
      throw new NotFoundException('Class group not found');
    }
    if (input.successorGroupId) {
      await this.assertValidGroupSuccessor(
        ds,
        groupId,
        currentRows[0].section_id,
        input.successorGroupId,
      );
    }
    const rows: Array<{
      id: string;
      section_id: string;
      code: string;
      name: string;
      sort_order: number;
      status: string;
      successor_group_id: string | null;
      created_at: Date;
    }> = await ds.query(
      `
      UPDATE academic_class_groups
      SET successor_group_id = $2, updated_at = NOW()
      WHERE id = $1
      RETURNING id, section_id, code, name, sort_order, status, successor_group_id, created_at
      `,
      [groupId, input.successorGroupId],
    );
    return this.toClassGroupSummary(rows[0]);
  }

  async promoteSessionEnrollments(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    fromSessionId: string,
    input: PromoteSessionEnrollmentsRequest,
  ): Promise<PromoteSessionEnrollmentsResult> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    if (fromSessionId === input.toSessionId) {
      throw new BadRequestException('Source and target sessions must differ');
    }

    const accessible = resolveAccessibleScopeIds(
      grants,
      PermissionKeys.ACADEMICS_PROMOTION_MANAGE,
      'branch',
    );
    if (accessible !== 'all' && accessible.length === 0) {
      throw new ForbiddenException('No branch access for promotion');
    }
    if (input.branchId) {
      this.assertBranchAccess(grants, PermissionKeys.ACADEMICS_PROMOTION_MANAGE, input.branchId);
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const sessions: Array<{ id: string; successor_session_id: string | null }> = await ds.query(
      `
      SELECT id, successor_session_id
      FROM academic_sessions
      WHERE id = ANY($1::uuid[])
      `,
      [[fromSessionId, input.toSessionId]],
    );
    const fromSession = sessions.find((row) => row.id === fromSessionId);
    const toSession = sessions.find((row) => row.id === input.toSessionId);
    if (!fromSession || !toSession) {
      throw new NotFoundException('Source or target session not found');
    }
    if (
      fromSession.successor_session_id &&
      fromSession.successor_session_id !== input.toSessionId
    ) {
      throw new BadRequestException(
        'Target session must match the configured successor for the source session',
      );
    }

    const params: unknown[] = [fromSessionId];
    const where: string[] = [`e.session_id = $1`, `e.status = 'active'`];
    if (input.branchId) {
      params.push(input.branchId);
      where.push(`e.branch_id = $${params.length}`);
    } else if (accessible !== 'all') {
      params.push(accessible);
      where.push(`e.branch_id = ANY($${params.length}::uuid[])`);
    }

    const enrollments: Array<{
      id: string;
      student_id: string;
      class_id: string;
      branch_id: string;
      programme_code: string | null;
      class_group_id: string | null;
      section_id: string;
      class_code: string;
      class_name: string;
      class_capacity: number | null;
      successor_group_id: string | null;
      successor_section_id: string | null;
    }> = await ds.query(
      `
      SELECT e.id, e.student_id, e.class_id, e.branch_id, e.programme_code,
             c.class_group_id, c.section_id, c.code AS class_code, c.name AS class_name,
             c.capacity AS class_capacity,
             g.successor_group_id,
             sg.section_id AS successor_section_id
      FROM student_enrollments e
      INNER JOIN academic_classes c ON c.id = e.class_id
      LEFT JOIN academic_class_groups g ON g.id = c.class_group_id
      LEFT JOIN academic_class_groups sg ON sg.id = g.successor_group_id
      WHERE ${where.join(' AND ')}
      ORDER BY e.enrolled_at ASC
      `,
      params,
    );

    const details: PromoteSessionEnrollmentsResult['details'] = [];
    let promoted = 0;
    let graduated = 0;
    let skipped = 0;
    let classesCreated = 0;
    const classCache = new Map<string, string>();

    const apply = async (runner: Queryable) => {
      for (const row of enrollments) {
        if (!row.class_group_id) {
          skipped += 1;
          details.push({
            studentId: row.student_id,
            outcome: 'skipped',
            reason: 'Class has no class group for succession',
            fromClassId: row.class_id,
            toClassId: null,
          });
          continue;
        }

        if (!row.successor_group_id) {
          if (!input.dryRun) {
            await runner.query(
              `
              UPDATE student_enrollments
              SET status = 'completed', left_at = NOW(), updated_at = NOW()
              WHERE id = $1 AND status = 'active'
              `,
              [row.id],
            );
            await runner.query(
              `
              UPDATE students
              SET status = 'alumni', updated_at = NOW()
              WHERE id = $1 AND status = 'active'
              `,
              [row.student_id],
            );
          }
          graduated += 1;
          details.push({
            studentId: row.student_id,
            outcome: 'graduated',
            reason: 'No successor class group configured',
            fromClassId: row.class_id,
            toClassId: null,
          });
          continue;
        }

        const cacheKey = `${row.branch_id}:${input.toSessionId}:${row.successor_group_id}`;
        let toClassId: string | null = classCache.get(cacheKey) ?? null;
        if (!toClassId) {
          const existing = (await runner.query(
            `
            SELECT id FROM academic_classes
            WHERE branch_id = $1 AND session_id = $2 AND class_group_id = $3
              AND status = 'active'
            ORDER BY created_at ASC
            LIMIT 1
            `,
            [row.branch_id, input.toSessionId, row.successor_group_id],
          )) as Array<{ id: string }>;
          if (existing[0]) {
            toClassId = existing[0].id;
          } else if (!input.dryRun) {
            const suffix = row.class_code.includes('-')
              ? row.class_code.split('-').slice(1).join('-')
              : 'a';
            const successorGroup = (await runner.query(
              `SELECT code, name, section_id FROM academic_class_groups WHERE id = $1`,
              [row.successor_group_id],
            )) as Array<{ code: string; name: string; section_id: string }>;
            const group = successorGroup[0];
            if (!group) {
              skipped += 1;
              details.push({
                studentId: row.student_id,
                outcome: 'skipped',
                reason: 'Successor class group missing',
                fromClassId: row.class_id,
                toClassId: null,
              });
              continue;
            }
            const newCode = `${group.code}-${suffix || 'a'}`
              .toLowerCase()
              .replace(/[^a-z0-9-]+/g, '-')
              .replace(/-+/g, '-')
              .replace(/^-|-$/g, '')
              .slice(0, 64);
            const inserted = (await runner.query(
              `
              INSERT INTO academic_classes (
                branch_id, section_id, class_group_id, session_id, code, name, capacity, status
              )
              VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')
              ON CONFLICT (branch_id, session_id, code) DO UPDATE
                SET name = EXCLUDED.name, updated_at = NOW()
              RETURNING id
              `,
              [
                row.branch_id,
                group.section_id,
                row.successor_group_id,
                input.toSessionId,
                newCode || `${group.code}-a`,
                group.name,
                row.class_capacity,
              ],
            )) as Array<{ id: string }>;
            toClassId = inserted[0]?.id ?? null;
            classesCreated += 1;
          } else {
            toClassId = null;
            classesCreated += 1;
          }
          if (toClassId) {
            classCache.set(cacheKey, toClassId);
          }
        }

        if (!input.dryRun && !toClassId) {
          skipped += 1;
          details.push({
            studentId: row.student_id,
            outcome: 'skipped',
            reason: 'Could not resolve or create successor class',
            fromClassId: row.class_id,
            toClassId: null,
          });
          continue;
        }

        if (!input.dryRun && toClassId) {
          await runner.query(
            `
            UPDATE student_enrollments
            SET status = 'completed', left_at = NOW(), updated_at = NOW()
            WHERE id = $1 AND status = 'active'
            `,
            [row.id],
          );
          await runner.query(
            `
            INSERT INTO student_enrollments (
              student_id, class_id, session_id, branch_id, status, programme_code
            )
            VALUES ($1, $2, $3, $4, 'active', $5)
            `,
            [
              row.student_id,
              toClassId,
              input.toSessionId,
              row.branch_id,
              row.programme_code,
            ],
          );
        }

        promoted += 1;
        details.push({
          studentId: row.student_id,
          outcome: 'promoted',
          fromClassId: row.class_id,
          toClassId: toClassId ?? null,
        });
      }
    };

    if (input.dryRun) {
      await apply(ds);
    } else {
      const queryRunner = ds.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();
      try {
        await apply(queryRunner);
        await queryRunner.commitTransaction();
      } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
      } finally {
        await queryRunner.release();
      }

      await this.audit.record({
        tenantId,
        actorId,
        action: 'academics.session.promote',
        resource: fromSessionId,
        scope: input.branchId ?? 'tenant',
        payload: {
          toSessionId: input.toSessionId,
          promoted,
          graduated,
          skipped,
          classesCreated,
        },
      });
    }

    return {
      fromSessionId,
      toSessionId: input.toSessionId,
      dryRun: Boolean(input.dryRun),
      promoted,
      graduated,
      skipped,
      classesCreated,
      details,
    };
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

  private toSessionSummary(row: {
    id: string;
    code: string;
    name: string;
    starts_on: string;
    ends_on: string;
    status: string;
    successor_session_id: string | null;
    created_at: Date;
  }): AcademicSessionSummary {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      status: row.status as AcademicSessionSummary['status'],
      successorSessionId: row.successor_session_id,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  private toClassGroupSummary(row: {
    id: string;
    section_id: string;
    code: string;
    name: string;
    sort_order: number;
    status: string;
    successor_group_id: string | null;
    created_at: Date;
  }): AcademicClassGroupSummary {
    return {
      id: row.id,
      sectionId: row.section_id,
      code: row.code,
      name: row.name,
      sortOrder: row.sort_order,
      status: row.status as AcademicClassGroupSummary['status'],
      successorGroupId: row.successor_group_id,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  private async assertNoSessionCycle(
    ds: Queryable,
    sessionId: string,
    successorSessionId: string,
  ) {
    let cursor: string | null = successorSessionId;
    const seen = new Set<string>([sessionId]);
    while (cursor) {
      if (seen.has(cursor)) {
        throw new BadRequestException('Session successor chain would create a cycle');
      }
      seen.add(cursor);
      const rows: Array<{ successor_session_id: string | null }> = (await ds.query(
        `SELECT successor_session_id FROM academic_sessions WHERE id = $1`,
        [cursor],
      )) as Array<{ successor_session_id: string | null }>;
      cursor = rows[0]?.successor_session_id ?? null;
    }
  }

  private async assertValidGroupSuccessor(
    ds: Queryable,
    groupId: string | null,
    sectionId: string,
    successorGroupId: string,
  ) {
    if (groupId && successorGroupId === groupId) {
      throw new BadRequestException('A class group cannot succeed itself');
    }
    const target: Array<{ id: string; section_id: string; status: string }> = (await ds.query(
      `SELECT id, section_id, status FROM academic_class_groups WHERE id = $1`,
      [successorGroupId],
    )) as Array<{ id: string; section_id: string; status: string }>;
    if (!target[0] || target[0].status === 'archived') {
      throw new NotFoundException('Successor class group not found');
    }
    if (target[0].section_id !== sectionId) {
      throw new BadRequestException('Successor class group must stay in the same section');
    }
    if (groupId) {
      let cursor: string | null = successorGroupId;
      const seen = new Set<string>([groupId]);
      while (cursor) {
        if (seen.has(cursor)) {
          throw new BadRequestException('Class group successor chain would create a cycle');
        }
        seen.add(cursor);
        const rows: Array<{ successor_group_id: string | null }> = (await ds.query(
          `SELECT successor_group_id FROM academic_class_groups WHERE id = $1`,
          [cursor],
        )) as Array<{ successor_group_id: string | null }>;
        cursor = rows[0]?.successor_group_id ?? null;
      }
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
