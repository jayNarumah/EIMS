import {
  BadRequestException,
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
import {
  isTruthySetting,
  type ApproveReportCardsRequest,
  type BulkRecordExamScoresRequest,
  type CreateCbtOfflinePackageRequest,
  type CreateCbtSessionRequest,
  type CreateExamPaperRequest,
  type CreateExamResultPeriodRequest,
  type CreateHifzRecordRequest,
  type CreateLmsAssignmentRequest,
  type CreateLmsCourseRequest,
  type CreateVirtualClassRequest,
  type GenerateReportCardsRequest,
  type GradeLmsSubmissionRequest,
  type RecordExamResultRequest,
  type StartCbtAttemptRequest,
  type SubmitCbtAttemptRequest,
  type SubmitLmsAssignmentRequest,
  type SyncCbtOfflinePackageRequest,
  type TransitionExamResultsRequest,
  type UpsertAssessmentSchemeRequest,
  type UpsertExamPaperWeightingRequest,
} from '@plentywise/contracts';
import { randomUUID } from 'node:crypto';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { DomainGatesService } from '../security/domain-gates.service';
import { TenantSettingsService } from '../settings/tenant-settings.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

type AssessmentSchemeView = {
  id: string | null;
  branchId?: unknown;
  code: string;
  name: string;
  passMarkPercent: number;
  isDefault: boolean;
  status?: unknown;
  createdAt?: string;
  components: Array<{
    code: string;
    name: string;
    maxMarks: number;
    weightBps: number;
    sortOrder: number;
  }>;
  gradeBands: Array<{
    label: string;
    minPercent: number;
    maxPercent: number;
    remark?: string | null;
    sortOrder?: number;
  }>;
};

@Injectable()
export class LearningService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly gates: DomainGatesService,
    private readonly audit: TenantAuditService,
    private readonly tenantSettings: TenantSettingsService,
  ) {}

  async listHifz(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.gates.assertIslamiyyahEnabled(tenantId);
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.islamiyyah');
    const scope = this.scope(grants, PermissionKeys.ISLAMIYYAH_RECORDS_VIEW, branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, student_id, surah_number, ayah_from, ayah_to, status, notes, created_at
      FROM islamiyyah_hifz_records
      ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
      ORDER BY created_at DESC
      LIMIT 200
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      studentId: row.student_id,
      surahNumber: Number(row.surah_number),
      ayahFrom: Number(row.ayah_from),
      ayahTo: Number(row.ayah_to),
      status: row.status,
      notes: row.notes,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async createHifz(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateHifzRecordRequest,
  ) {
    await this.gates.assertIslamiyyahEnabled(tenantId);
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.islamiyyah');
    this.assertBranch(grants, PermissionKeys.ISLAMIYYAH_RECORDS_MANAGE, input.branchId);
    if (input.ayahTo < input.ayahFrom) {
      throw new BadRequestException('ayahTo must be >= ayahFrom');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO islamiyyah_hifz_records (
        branch_id, student_id, surah_number, ayah_from, ayah_to, status, notes, recorded_by
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id, branch_id, student_id, surah_number, ayah_from, ayah_to, status, notes, created_at
      `,
      [
        input.branchId,
        input.studentId,
        input.surahNumber,
        input.ayahFrom,
        input.ayahTo,
        input.status,
        input.notes ?? null,
        actorId,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'islamiyyah.hifz.create',
      resource: `hifz:${rows[0].id}`,
      payload: { surahNumber: input.surahNumber },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      studentId: rows[0].student_id,
      surahNumber: Number(rows[0].surah_number),
      ayahFrom: Number(rows[0].ayah_from),
      ayahTo: Number(rows[0].ayah_to),
      status: rows[0].status,
      notes: rows[0].notes,
      createdAt: new Date(rows[0].created_at).toISOString(),
    };
  }

  async listExamPapers(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const scope = this.scope(grants, PermissionKeys.EXAMS_PAPERS_VIEW, branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, subject_id, title, total_marks, duration_minutes, status, locked_at, created_at
      FROM exam_papers
      ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
      ORDER BY created_at DESC
      LIMIT 100
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => this.mapPaper(row, false));
  }

  async createExamPaper(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateExamPaperRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    this.assertBranch(grants, PermissionKeys.EXAMS_PAPERS_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const papers = await ds.query(
      `
      INSERT INTO exam_papers (branch_id, subject_id, title, total_marks, duration_minutes, status)
      VALUES ($1, $2, $3, $4, $5, 'draft')
      RETURNING id, branch_id, subject_id, title, total_marks, duration_minutes, status, locked_at, created_at
      `,
      [
        input.branchId,
        input.subjectId ?? null,
        input.title,
        input.totalMarks,
        input.durationMinutes,
      ],
    );
    let sort = 0;
    for (const question of input.questions) {
      await ds.query(
        `
        INSERT INTO exam_questions (paper_id, prompt, marks, correct_answer, sort_order)
        VALUES ($1, $2, $3, $4, $5)
        `,
        [papers[0].id, question.prompt, question.marks, question.correctAnswer, sort++],
      );
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: 'exams.paper.create',
      resource: `exam:${papers[0].id}`,
      payload: { questionCount: input.questions.length },
    });
    return this.mapPaper(papers[0], false);
  }

  async publishExamPaper(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    paperId: string,
    lock: boolean,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const papers = await ds.query(`SELECT id, branch_id, status FROM exam_papers WHERE id = $1`, [
      paperId,
    ]);
    if (!papers.length) {
      throw new NotFoundException('Exam paper not found');
    }
    this.assertBranch(grants, PermissionKeys.EXAMS_PAPERS_MANAGE, String(papers[0].branch_id));
    const status = lock ? 'locked' : 'published';
    await ds.query(
      `
      UPDATE exam_papers
      SET status = $2, locked_at = CASE WHEN $3 THEN NOW() ELSE locked_at END
      WHERE id = $1
      `,
      [paperId, status, lock],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'exams.paper.publish',
      resource: `exam:${paperId}`,
      payload: { status, lock },
    });
    return { id: paperId, status };
  }

  /** INV-09: never return correct answers for published/locked papers to non-managers. */
  async getExamPaperForAttempt(tenantId: string, grants: GrantTuple[], paperId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const papers = await ds.query(
      `
      SELECT id, branch_id, subject_id, title, total_marks, duration_minutes, status, locked_at, created_at
      FROM exam_papers WHERE id = $1
      `,
      [paperId],
    );
    if (!papers.length) {
      throw new NotFoundException('Exam paper not found');
    }
    this.assertBranch(grants, PermissionKeys.EXAMS_PAPERS_VIEW, String(papers[0].branch_id));
    const questions = await ds.query(
      `
      SELECT id, prompt, marks, correct_answer, sort_order
      FROM exam_questions WHERE paper_id = $1 ORDER BY sort_order
      `,
      [paperId],
    );
    const canSeeAnswers =
      papers[0].status === 'draft' &&
      hasPermissionGrant(grants, PermissionKeys.EXAMS_PAPERS_MANAGE);
    return {
      ...this.mapPaper(papers[0], false),
      questions: questions.map((q: Record<string, unknown>) => ({
        id: q.id,
        prompt: q.prompt,
        marks: Number(q.marks),
        sortOrder: Number(q.sort_order),
        ...(canSeeAnswers ? { correctAnswer: q.correct_answer } : {}),
      })),
    };
  }

  async recordExamResult(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: RecordExamResultRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const papers = await ds.query(
      `SELECT id, branch_id, total_marks, status FROM exam_papers WHERE id = $1`,
      [input.paperId],
    );
    if (!papers.length) {
      throw new NotFoundException('Exam paper not found');
    }
    this.assertBranch(grants, PermissionKeys.EXAMS_RESULTS_MANAGE, String(papers[0].branch_id));
    if (input.scoreMarks > Number(papers[0].total_marks)) {
      throw new BadRequestException('Score exceeds paper total marks');
    }
    if (papers[0].status === 'locked') {
      const existing = await ds.query(
        `SELECT id, locked FROM exam_results WHERE paper_id = $1 AND student_id = $2`,
        [input.paperId, input.studentId],
      );
      if (existing[0]?.locked) {
        throw new ForbiddenException('Result is locked and cannot be changed');
      }
    }
    const workflowStatus = input.lock ? 'approved' : 'draft';
    const rows = await ds.query(
      `
      INSERT INTO exam_results (
        paper_id, student_id, score_marks, locked, workflow_status, entered_by,
        approved_by, approved_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (paper_id, student_id) DO UPDATE
        SET score_marks = EXCLUDED.score_marks,
            locked = EXCLUDED.locked,
            workflow_status = CASE
              WHEN EXCLUDED.locked THEN 'approved'
              WHEN exam_results.workflow_status IN ('submitted', 'approved') THEN exam_results.workflow_status
              ELSE 'draft'
            END,
            entered_by = COALESCE(exam_results.entered_by, EXCLUDED.entered_by),
            approved_by = CASE WHEN EXCLUDED.locked THEN EXCLUDED.approved_by ELSE exam_results.approved_by END,
            approved_at = CASE WHEN EXCLUDED.locked THEN EXCLUDED.approved_at ELSE exam_results.approved_at END,
            graded_at = NOW()
        WHERE exam_results.locked = FALSE
          AND exam_results.workflow_status IN ('draft', 'rejected')
      RETURNING id, paper_id, student_id, score_marks, locked, workflow_status, graded_at
      `,
      [
        input.paperId,
        input.studentId,
        input.scoreMarks,
        input.lock,
        workflowStatus,
        actorId,
        input.lock ? actorId : null,
        input.lock ? new Date() : null,
      ],
    );
    if (!rows.length) {
      throw new ForbiddenException('Result is locked or already submitted and cannot be changed');
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: 'exams.result.record',
      resource: `exam_result:${rows[0].id}`,
      payload: { scoreMarks: input.scoreMarks, locked: input.lock },
    });
    return {
      id: rows[0].id,
      paperId: rows[0].paper_id,
      studentId: rows[0].student_id,
      scoreMarks: Number(rows[0].score_marks),
      locked: Boolean(rows[0].locked),
      workflowStatus: rows[0].workflow_status,
      gradedAt: new Date(rows[0].graded_at).toISOString(),
    };
  }

  async listExamResults(
    tenantId: string,
    grants: GrantTuple[],
    filters?: { branchId?: string; paperId?: string; studentId?: string },
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const scope = this.scope(grants, PermissionKeys.EXAMS_RESULTS_VIEW, filters?.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`p.branch_id = ANY($${params.length}::uuid[])`);
    }
    if (filters?.branchId) {
      params.push(filters.branchId);
      where.push(`p.branch_id = $${params.length}`);
    }
    if (filters?.paperId) {
      params.push(filters.paperId);
      where.push(`r.paper_id = $${params.length}`);
    }
    if (filters?.studentId) {
      params.push(filters.studentId);
      where.push(`r.student_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT r.id, r.paper_id, r.student_id, r.score_marks, r.locked, r.workflow_status,
             r.component_scores_json, r.period_id, r.class_id, r.graded_at,
             r.submitted_at, r.approved_at,
             p.title AS paper_title, p.total_marks, p.branch_id, p.subject_id,
             s.admission_number, s.first_name, s.last_name
      FROM exam_results r
      INNER JOIN exam_papers p ON p.id = r.paper_id
      INNER JOIN students s ON s.id = r.student_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY r.graded_at DESC
      LIMIT 200
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      paperId: row.paper_id,
      paperTitle: row.paper_title,
      subjectId: row.subject_id,
      studentId: row.student_id,
      admissionNumber: row.admission_number,
      studentName: `${row.first_name} ${row.last_name}`,
      branchId: row.branch_id,
      periodId: row.period_id,
      classId: row.class_id,
      scoreMarks: Number(row.score_marks),
      totalMarks: Number(row.total_marks),
      componentScores: row.component_scores_json ?? {},
      locked: Boolean(row.locked),
      workflowStatus: row.workflow_status ?? 'draft',
      gradedAt: new Date(row.graded_at as Date).toISOString(),
      submittedAt: row.submitted_at ? new Date(row.submitted_at as Date).toISOString() : null,
      approvedAt: row.approved_at ? new Date(row.approved_at as Date).toISOString() : null,
    }));
  }

  async listCbtSessions(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.cbt');
    const scope = this.scope(grants, PermissionKeys.CBT_SESSIONS_VIEW, branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT s.id, s.paper_id, s.branch_id, s.opens_at, s.closes_at, s.server_deadline_at, s.status,
             p.title AS paper_title
      FROM cbt_sessions s
      INNER JOIN exam_papers p ON p.id = s.paper_id
      ${scope === 'all' ? '' : 'WHERE s.branch_id = ANY($1::uuid[])'}
      ORDER BY s.opens_at DESC
      LIMIT 200
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      paperId: row.paper_id,
      paperTitle: row.paper_title,
      branchId: row.branch_id,
      opensAt: new Date(row.opens_at as Date).toISOString(),
      closesAt: new Date(row.closes_at as Date).toISOString(),
      serverDeadlineAt: new Date(row.server_deadline_at as Date).toISOString(),
      durationMinutes: Math.max(
        1,
        Math.round(
          (new Date(row.server_deadline_at as Date).getTime() -
            new Date(row.opens_at as Date).getTime()) /
            60_000,
        ),
      ),
      status: row.status,
    }));
  }

  async createCbtSession(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateCbtSessionRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.cbt');
    this.assertBranch(grants, PermissionKeys.CBT_SESSIONS_MANAGE, input.branchId);
    if (input.closesAt <= input.opensAt) {
      throw new BadRequestException('closesAt must be after opensAt');
    }
    const deadline = new Date(
      new Date(input.opensAt).getTime() + input.durationMinutes * 60_000,
    ).toISOString();
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO cbt_sessions (
        paper_id, branch_id, opens_at, closes_at, server_deadline_at, status
      )
      VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5::timestamptz, 'scheduled')
      RETURNING id, paper_id, branch_id, opens_at, closes_at, server_deadline_at, status
      `,
      [input.paperId, input.branchId, input.opensAt, input.closesAt, deadline],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'cbt.session.create',
      resource: `cbt:${rows[0].id}`,
      payload: { paperId: input.paperId },
    });
    return {
      id: rows[0].id,
      paperId: rows[0].paper_id,
      branchId: rows[0].branch_id,
      opensAt: new Date(rows[0].opens_at).toISOString(),
      closesAt: new Date(rows[0].closes_at).toISOString(),
      serverDeadlineAt: new Date(rows[0].server_deadline_at).toISOString(),
      status: rows[0].status,
    };
  }

  async startCbtAttempt(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: StartCbtAttemptRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.cbt');
    if (!hasPermissionGrant(grants, PermissionKeys.CBT_ATTEMPT_TAKE) &&
      !hasPermissionGrant(grants, PermissionKeys.CBT_SESSIONS_MANAGE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const sessions = await ds.query(
      `
      SELECT id, paper_id, branch_id, opens_at, closes_at, server_deadline_at, status
      FROM cbt_sessions WHERE id = $1
      `,
      [input.sessionId],
    );
    if (!sessions.length) {
      throw new NotFoundException('CBT session not found');
    }
    // SEC-B15: bind attempt start to session branch scope.
    this.assertBranch(
      grants,
      hasPermissionGrant(grants, PermissionKeys.CBT_ATTEMPT_TAKE)
        ? PermissionKeys.CBT_ATTEMPT_TAKE
        : PermissionKeys.CBT_SESSIONS_MANAGE,
      String(sessions[0].branch_id),
    );
    const now = Date.now();
    const opens = new Date(sessions[0].opens_at).getTime();
    const closes = new Date(sessions[0].closes_at).getTime();
    if (now < opens || now > closes) {
      throw new ForbiddenException('CBT session is not open');
    }
    // INV-09: server deadline is authoritative.
    const deadline = new Date(
      Math.min(closes, now + (closes - opens)),
    );
    const serverDeadline = new Date(sessions[0].server_deadline_at);
    const effectiveDeadline = new Date(Math.min(deadline.getTime(), serverDeadline.getTime()));
    const rows = await ds.query(
      `
      INSERT INTO cbt_attempts (session_id, student_id, started_at)
      VALUES ($1, $2, NOW())
      ON CONFLICT (session_id, student_id) DO UPDATE SET started_at = cbt_attempts.started_at
      RETURNING id, session_id, student_id, started_at, submitted_at
      `,
      [input.sessionId, input.studentId],
    );
    const paper = await this.getExamPaperForAttempt(tenantId, grants, String(sessions[0].paper_id));
    await this.audit.record({
      tenantId,
      actorId,
      action: 'cbt.attempt.start',
      resource: `cbt_attempt:${rows[0].id}`,
      payload: { sessionId: input.sessionId },
    });
    return {
      attemptId: rows[0].id,
      sessionId: rows[0].session_id,
      studentId: rows[0].student_id,
      startedAt: new Date(rows[0].started_at).toISOString(),
      serverDeadlineAt: effectiveDeadline.toISOString(),
      paper: {
        id: paper.id,
        title: paper.title,
        durationMinutes: paper.durationMinutes,
        questions: paper.questions,
      },
    };
  }

  async autosaveCbtAttempt(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    attemptId: string,
    answers: Record<string, string>,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.cbt');
    if (
      !hasPermissionGrant(grants, PermissionKeys.CBT_ATTEMPT_TAKE) &&
      !hasPermissionGrant(grants, PermissionKeys.CBT_SESSIONS_MANAGE)
    ) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const attempts = await ds.query(
      `
      SELECT a.id, a.submitted_at, s.server_deadline_at, s.closes_at, s.branch_id
      FROM cbt_attempts a
      INNER JOIN cbt_sessions s ON s.id = a.session_id
      WHERE a.id = $1
      `,
      [attemptId],
    );
    if (!attempts.length) {
      throw new NotFoundException('Attempt not found');
    }
    this.assertBranch(
      grants,
      hasPermissionGrant(grants, PermissionKeys.CBT_ATTEMPT_TAKE)
        ? PermissionKeys.CBT_ATTEMPT_TAKE
        : PermissionKeys.CBT_SESSIONS_MANAGE,
      String(attempts[0].branch_id),
    );
    if (attempts[0].submitted_at) {
      throw new BadRequestException('Attempt already submitted');
    }
    const now = Date.now();
    const deadline = Math.min(
      new Date(attempts[0].server_deadline_at).getTime(),
      new Date(attempts[0].closes_at).getTime(),
    );
    if (now > deadline) {
      throw new ForbiddenException('Server deadline has passed; autosave rejected');
    }
    await ds.query(`UPDATE cbt_attempts SET answers_json = $2::jsonb WHERE id = $1`, [
      attemptId,
      JSON.stringify(answers),
    ]);
    await this.audit.record({
      tenantId,
      actorId,
      action: 'cbt.attempt.autosave',
      resource: `cbt_attempt:${attemptId}`,
      payload: { answerCount: Object.keys(answers).length },
    });
    return { attemptId, savedAt: new Date().toISOString() };
  }

  async submitCbtAttempt(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    attemptId: string,
    input: SubmitCbtAttemptRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.cbt');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const attempts = await ds.query(
      `
      SELECT a.id, a.session_id, a.student_id, a.submitted_at, a.started_at,
             s.server_deadline_at, s.closes_at, s.paper_id, s.branch_id
      FROM cbt_attempts a
      INNER JOIN cbt_sessions s ON s.id = a.session_id
      WHERE a.id = $1
      `,
      [attemptId],
    );
    if (!attempts.length) {
      throw new NotFoundException('Attempt not found');
    }
    if (attempts[0].submitted_at) {
      throw new BadRequestException('Attempt already submitted');
    }
    const now = Date.now();
    const deadline = Math.min(
      new Date(attempts[0].server_deadline_at).getTime(),
      new Date(attempts[0].closes_at).getTime(),
    );
    if (now > deadline) {
      throw new ForbiddenException('Server deadline has passed; submission rejected');
    }
    const questions = await ds.query(
      `SELECT id, correct_answer, marks FROM exam_questions WHERE paper_id = $1`,
      [attempts[0].paper_id],
    );
    let score = 0;
    for (const q of questions) {
      const answer = input.answers[String(q.id)];
      if (answer != null && String(answer).trim().toLowerCase() === String(q.correct_answer).trim().toLowerCase()) {
        score += Number(q.marks);
      }
    }
    await ds.query(
      `
      UPDATE cbt_attempts
      SET answers_json = $2::jsonb, submitted_at = NOW(), score_marks = $3
      WHERE id = $1
      `,
      [attemptId, JSON.stringify(input.answers), score],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'cbt.attempt.submit',
      resource: `cbt_attempt:${attemptId}`,
      payload: { scoreMarks: score },
    });
    return { attemptId, scoreMarks: score, submittedAt: new Date().toISOString() };
  }

  async listCourses(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.lms');
    const scope = this.scope(grants, PermissionKeys.LMS_COURSES_VIEW, branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT id, branch_id, code, title, description, status, created_at
      FROM lms_courses
      ${scope === 'all' ? '' : 'WHERE branch_id = ANY($1::uuid[])'}
      ORDER BY created_at DESC
      `,
      scope === 'all' ? [] : [scope],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      code: row.code,
      title: row.title,
      description: row.description,
      status: row.status,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async createCourse(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateLmsCourseRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.lms');
    this.assertBranch(grants, PermissionKeys.LMS_COURSES_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO lms_courses (branch_id, code, title, description, status)
      VALUES ($1, $2, $3, $4, 'draft')
      RETURNING id, branch_id, code, title, description, status, created_at
      `,
      [input.branchId, input.code, input.title, input.description ?? null],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'lms.course.create',
      resource: `lms:${rows[0].id}`,
      payload: { code: input.code },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      code: rows[0].code,
      title: rows[0].title,
      description: rows[0].description,
      status: rows[0].status,
      createdAt: new Date(rows[0].created_at).toISOString(),
    };
  }

  async listAssignments(
    tenantId: string,
    grants: GrantTuple[],
    filters?: { branchId?: string; courseId?: string },
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.lms');
    const scope = this.scope(grants, PermissionKeys.LMS_COURSES_VIEW, filters?.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`c.branch_id = ANY($${params.length}::uuid[])`);
    }
    if (filters?.branchId) {
      params.push(filters.branchId);
      where.push(`c.branch_id = $${params.length}`);
    }
    if (filters?.courseId) {
      params.push(filters.courseId);
      where.push(`a.course_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT a.id, a.course_id, a.title, a.due_at, a.created_at,
             c.code AS course_code, c.title AS course_title, c.branch_id
      FROM lms_assignments a
      INNER JOIN lms_courses c ON c.id = a.course_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY a.created_at DESC
      LIMIT 200
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      courseId: row.course_id,
      courseCode: row.course_code,
      courseTitle: row.course_title,
      branchId: row.branch_id,
      title: row.title,
      dueAt: row.due_at ? new Date(row.due_at as Date).toISOString() : null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async createAssignment(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateLmsAssignmentRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.lms');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const courses = await ds.query(`SELECT id, branch_id FROM lms_courses WHERE id = $1`, [
      input.courseId,
    ]);
    if (!courses.length) {
      throw new NotFoundException('Course not found');
    }
    this.assertBranch(grants, PermissionKeys.LMS_COURSES_MANAGE, String(courses[0].branch_id));
    const rows = await ds.query(
      `
      INSERT INTO lms_assignments (course_id, title, due_at)
      VALUES ($1, $2, $3::timestamptz)
      RETURNING id, course_id, title, due_at, created_at
      `,
      [input.courseId, input.title, input.dueAt ?? null],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'lms.assignment.create',
      resource: `lms_assignment:${rows[0].id}`,
      payload: { courseId: input.courseId },
    });
    return {
      id: rows[0].id,
      courseId: rows[0].course_id,
      title: rows[0].title,
      dueAt: rows[0].due_at ? new Date(rows[0].due_at).toISOString() : null,
      createdAt: new Date(rows[0].created_at).toISOString(),
    };
  }

  async createResultPeriod(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateExamResultPeriodRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    this.assertBranch(grants, PermissionKeys.EXAMS_REPORT_CARDS_MANAGE, input.branchId);
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO exam_result_periods (
        branch_id, academic_session_id, term_id, scheme_id, code, name, starts_on, ends_on, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8::date, 'open')
      RETURNING id, branch_id, academic_session_id, term_id, scheme_id, code, name,
                starts_on::text, ends_on::text, status, created_at
      `,
      [
        input.branchId,
        input.academicSessionId ?? null,
        input.termId ?? null,
        input.schemeId ?? null,
        input.code.trim().toLowerCase(),
        input.name.trim(),
        input.startsOn ?? null,
        input.endsOn ?? null,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'exams.period.create',
      resource: `exam_period:${rows[0].id}`,
      payload: { code: input.code },
    });
    return this.mapPeriod(rows[0]);
  }

  async listResultPeriods(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const scope = this.scope(grants, PermissionKeys.EXAMS_REPORT_CARDS_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    if (branchId) {
      params.push(branchId);
      where.push(`branch_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT id, branch_id, academic_session_id, term_id, scheme_id, code, name,
             starts_on::text, ends_on::text, status, closed_at, published_at, created_at
      FROM exam_result_periods
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY created_at DESC
      LIMIT 100
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => this.mapPeriod(row));
  }

  async setResultPeriodStatus(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    periodId: string,
    status: 'closed' | 'published',
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const periods = await ds.query(
      `
      SELECT id, branch_id, status
      FROM exam_result_periods
      WHERE id = $1
      `,
      [periodId],
    );
    if (!periods.length) {
      throw new NotFoundException('Result period not found');
    }
    const current = String(periods[0].status);
    this.assertBranch(grants, PermissionKeys.EXAMS_REPORT_CARDS_MANAGE, String(periods[0].branch_id));
    if (status === 'closed') {
      if (current !== 'open') {
        throw new BadRequestException('Only an open period can be closed');
      }
      await ds.query(
        `
        UPDATE exam_result_periods
        SET status = 'closed', closed_at = NOW(), closed_by = $2
        WHERE id = $1
        `,
        [periodId, actorId],
      );
    } else {
      if (current !== 'closed') {
        throw new BadRequestException('Only a closed period can be published');
      }
      await ds.query(
        `
        UPDATE exam_result_periods
        SET status = 'published', published_at = NOW(), published_by = $2
        WHERE id = $1
        `,
        [periodId, actorId],
      );
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: status === 'closed' ? 'exams.period.close' : 'exams.period.publish',
      resource: `exam_period:${periodId}`,
      payload: { status },
    });
    const updated = await ds.query(
      `
      SELECT id, branch_id, academic_session_id, term_id, scheme_id, code, name,
             starts_on::text, ends_on::text, status, closed_at, published_at, created_at
      FROM exam_result_periods
      WHERE id = $1
      `,
      [periodId],
    );
    return this.mapPeriod(updated[0]);
  }

  async upsertPaperWeighting(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: UpsertExamPaperWeightingRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const periods = await ds.query(`SELECT id, branch_id FROM exam_result_periods WHERE id = $1`, [
      input.periodId,
    ]);
    if (!periods.length) {
      throw new NotFoundException('Result period not found');
    }
    this.assertBranch(grants, PermissionKeys.EXAMS_REPORT_CARDS_MANAGE, String(periods[0].branch_id));
    const papers = await ds.query(`SELECT id, subject_id FROM exam_papers WHERE id = $1`, [
      input.paperId,
    ]);
    if (!papers.length) {
      throw new NotFoundException('Exam paper not found');
    }
    const rows = await ds.query(
      `
      INSERT INTO exam_subject_weightings (period_id, paper_id, subject_id, weight_bps)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (period_id, paper_id) WHERE paper_id IS NOT NULL
      DO UPDATE SET weight_bps = EXCLUDED.weight_bps, subject_id = EXCLUDED.subject_id
      RETURNING id, period_id, paper_id, subject_id, weight_bps
      `,
      [input.periodId, input.paperId, papers[0].subject_id, input.weightBps],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'exams.weighting.upsert',
      resource: `exam_weighting:${rows[0].id}`,
      payload: { periodId: input.periodId, paperId: input.paperId, weightBps: input.weightBps },
    });
    return {
      id: rows[0].id,
      periodId: rows[0].period_id,
      paperId: rows[0].paper_id,
      subjectId: rows[0].subject_id,
      weightBps: Number(rows[0].weight_bps),
    };
  }

  async generateReportCards(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: GenerateReportCardsRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const periods = await ds.query(
      `SELECT id, branch_id, name, code, scheme_id FROM exam_result_periods WHERE id = $1`,
      [input.periodId],
    );
    if (!periods.length) {
      throw new NotFoundException('Result period not found');
    }
    const branchId = String(periods[0].branch_id);
    this.assertBranch(grants, PermissionKeys.EXAMS_REPORT_CARDS_MANAGE, branchId);
    const scheme = await this.resolveScheme(ds, periods[0].scheme_id, branchId);

    const weightings = await ds.query(
      `
      SELECT w.paper_id, w.weight_bps, p.title, p.total_marks, p.subject_id
      FROM exam_subject_weightings w
      INNER JOIN exam_papers p ON p.id = w.paper_id
      WHERE w.period_id = $1
      `,
      [input.periodId],
    );
    const papers =
      weightings.length > 0
        ? weightings
        : await ds.query(
            `
            SELECT id AS paper_id, 10000 AS weight_bps, title, total_marks, subject_id
            FROM exam_papers
            WHERE branch_id = $1 AND status IN ('published', 'locked')
            ORDER BY created_at ASC
            LIMIT 40
            `,
            [branchId],
          );
    if (!papers.length) {
      throw new BadRequestException('No exam papers available for this period');
    }

    const studentFilter = input.studentIds?.length
      ? input.studentIds
      : (
          await ds.query(
            `
            SELECT DISTINCT r.student_id
            FROM exam_results r
            INNER JOIN exam_papers p ON p.id = r.paper_id
            WHERE p.branch_id = $1
              AND (r.locked = TRUE OR r.workflow_status = 'approved')
            LIMIT 200
            `,
            [branchId],
          )
        ).map((row: { student_id: string }) => String(row.student_id));
    if (!studentFilter.length) {
      throw new BadRequestException('No approved exam results found for report cards');
    }

    const issued: Array<Record<string, unknown>> = [];
    for (const studentId of studentFilter) {
      const studentRows = await ds.query(
        `
        SELECT id, first_name, last_name, admission_number
        FROM students WHERE id = $1
        `,
        [studentId],
      );
      if (!studentRows.length) {
        continue;
      }
      const lines: Array<Record<string, unknown>> = [];
      let weightedSum = 0;
      let weightTotal = 0;
      for (const paper of papers) {
        const resultRows = await ds.query(
          `
          SELECT score_marks, locked, workflow_status, component_scores_json
          FROM exam_results
          WHERE paper_id = $1 AND student_id = $2
          `,
          [paper.paper_id, studentId],
        );
        if (
          !resultRows.length ||
          !(resultRows[0].locked || resultRows[0].workflow_status === 'approved')
        ) {
          continue;
        }
        const totalMarks = Number(paper.total_marks) || 1;
        const score = Number(resultRows[0].score_marks);
        const percent = (score / totalMarks) * 100;
        const weight = Number(paper.weight_bps) || 10000;
        weightedSum += percent * weight;
        weightTotal += weight;
        lines.push({
          paperId: paper.paper_id,
          title: paper.title,
          scoreMarks: score,
          totalMarks,
          percent: Math.round(percent * 100) / 100,
          weightBps: weight,
          components: resultRows[0].component_scores_json ?? {},
        });
      }
      if (!lines.length || weightTotal <= 0) {
        continue;
      }
      const average = Math.round((weightedSum / weightTotal) * 100) / 100;
      const grade = this.gradeFromScheme(scheme, average);
      const studentName = `${studentRows[0].first_name} ${studentRows[0].last_name}`.trim();
      const html = [
        `<article class="pw-result-sheet">`,
        `<header><p class="pw-result-kicker">${this.escapeHtml(String(periods[0].code))}</p>`,
        `<h1>${this.escapeHtml(String(periods[0].name))}</h1>`,
        `<p class="pw-result-student">${this.escapeHtml(studentName)}`,
        `<span>${this.escapeHtml(String(studentRows[0].admission_number ?? ''))}</span></p></header>`,
        `<div class="pw-result-summary"><strong>${average}%</strong>`,
        `<em>${this.escapeHtml(grade.label)}</em>`,
        grade.remark ? `<span>${this.escapeHtml(grade.remark)}</span>` : '',
        `</div>`,
        `<table><thead><tr><th>Subject / paper</th><th>Score</th><th>%</th></tr></thead><tbody>`,
        ...lines.map(
          (line) =>
            `<tr><td>${this.escapeHtml(String(line.title))}</td><td>${line.scoreMarks}/${line.totalMarks}</td><td>${line.percent}</td></tr>`,
        ),
        `</tbody></table></article>`,
      ].join('');
      const rows = await ds.query(
        `
        INSERT INTO exam_report_cards (
          period_id, branch_id, student_id, average_percent, grade_label, lines_json,
          html_snapshot, issued_by, status
        )
        VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, 'draft')
        ON CONFLICT (period_id, student_id) DO UPDATE
          SET average_percent = EXCLUDED.average_percent,
              grade_label = EXCLUDED.grade_label,
              lines_json = EXCLUDED.lines_json,
              html_snapshot = EXCLUDED.html_snapshot,
              issued_at = NOW(),
              issued_by = EXCLUDED.issued_by,
              status = 'draft',
              approved_by = NULL,
              approved_at = NULL
        RETURNING id, period_id, branch_id, student_id, average_percent, grade_label,
                  lines_json, issued_at, status
        `,
        [
          input.periodId,
          branchId,
          studentId,
          average,
          grade.label,
          JSON.stringify(lines),
          html,
          actorId,
        ],
      );
      issued.push({
        id: rows[0].id,
        periodId: rows[0].period_id,
        branchId: rows[0].branch_id,
        studentId: rows[0].student_id,
        studentName,
        admissionNumber: studentRows[0].admission_number,
        averagePercent: Number(rows[0].average_percent),
        gradeLabel: rows[0].grade_label,
        gradeRemark: grade.remark,
        status: rows[0].status,
        lines,
        issuedAt: new Date(rows[0].issued_at).toISOString(),
        html,
      });
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: 'exams.report_cards.generate',
      resource: `exam_period:${input.periodId}`,
      payload: { count: issued.length },
    });
    return { periodId: input.periodId, count: issued.length, cards: issued };
  }

  async listReportCards(
    tenantId: string,
    grants: GrantTuple[],
    filters?: { branchId?: string; periodId?: string; studentId?: string },
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const scope = this.scope(grants, PermissionKeys.EXAMS_REPORT_CARDS_VIEW, filters?.branchId);
    if (scope !== 'all' && scope.length === 0) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`c.branch_id = ANY($${params.length}::uuid[])`);
    }
    if (filters?.branchId) {
      params.push(filters.branchId);
      where.push(`c.branch_id = $${params.length}`);
    }
    if (filters?.periodId) {
      params.push(filters.periodId);
      where.push(`c.period_id = $${params.length}`);
    }
    if (filters?.studentId) {
      params.push(filters.studentId);
      where.push(`c.student_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT c.id, c.period_id, c.branch_id, c.student_id, c.average_percent, c.grade_label,
             c.lines_json, c.html_snapshot, c.issued_at, c.status, c.approved_at,
             s.first_name, s.last_name, s.admission_number, p.name AS period_name
      FROM exam_report_cards c
      INNER JOIN students s ON s.id = c.student_id
      INNER JOIN exam_result_periods p ON p.id = c.period_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY c.issued_at DESC
      LIMIT 200
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      periodId: row.period_id,
      periodName: row.period_name,
      branchId: row.branch_id,
      status: row.status ?? 'issued',
      approvedAt: row.approved_at ? new Date(row.approved_at as Date).toISOString() : null,
      studentId: row.student_id,
      studentName: `${row.first_name} ${row.last_name}`.trim(),
      admissionNumber: row.admission_number,
      averagePercent: Number(row.average_percent),
      gradeLabel: row.grade_label,
      lines: row.lines_json,
      html: row.html_snapshot,
      issuedAt: new Date(row.issued_at as Date).toISOString(),
    }));
  }

  async submitLmsAssignment(
    tenantId: string,
    actorId: string | null,
    grants: GrantTuple[] | null,
    input: SubmitLmsAssignmentRequest,
    options?: { familyUserId?: string },
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.lms');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const assignments = await ds.query(
      `
      SELECT a.id, c.branch_id
      FROM lms_assignments a
      INNER JOIN lms_courses c ON c.id = a.course_id
      WHERE a.id = $1
      `,
      [input.assignmentId],
    );
    if (!assignments.length) {
      throw new NotFoundException('Assignment not found');
    }
    if (options?.familyUserId) {
      await this.assertFamilyStudentLink(ds, options.familyUserId, input.studentId);
    } else if (grants) {
      this.assertBranch(grants, PermissionKeys.LMS_COURSES_MANAGE, String(assignments[0].branch_id));
    } else {
      throw new ForbiddenException('Authentication required');
    }
    const rows = await ds.query(
      `
      INSERT INTO lms_submissions (assignment_id, student_id, body_text, attachment_key, status)
      VALUES ($1, $2, $3, $4, 'submitted')
      ON CONFLICT (assignment_id, student_id) DO UPDATE
        SET body_text = EXCLUDED.body_text,
            attachment_key = EXCLUDED.attachment_key,
            status = 'submitted',
            submitted_at = NOW(),
            score_marks = NULL,
            feedback = NULL,
            graded_at = NULL,
            graded_by = NULL
      RETURNING id, assignment_id, student_id, body_text, attachment_key, status, submitted_at
      `,
      [input.assignmentId, input.studentId, input.bodyText, input.attachmentKey ?? null],
    );
    await this.audit.record({
      tenantId,
      actorId: actorId ?? options?.familyUserId ?? null,
      action: 'lms.submission.submit',
      resource: `lms_submission:${rows[0].id}`,
      payload: { assignmentId: input.assignmentId, studentId: input.studentId },
    });
    return {
      id: rows[0].id,
      assignmentId: rows[0].assignment_id,
      studentId: rows[0].student_id,
      bodyText: rows[0].body_text,
      attachmentKey: rows[0].attachment_key,
      status: rows[0].status,
      submittedAt: new Date(rows[0].submitted_at).toISOString(),
    };
  }

  async listLmsSubmissions(
    tenantId: string,
    grants: GrantTuple[],
    filters?: { branchId?: string; assignmentId?: string },
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.lms');
    const scope = this.scope(grants, PermissionKeys.LMS_SUBMISSIONS_VIEW, filters?.branchId);
    if (scope !== 'all' && scope.length === 0) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`c.branch_id = ANY($${params.length}::uuid[])`);
    }
    if (filters?.branchId) {
      params.push(filters.branchId);
      where.push(`c.branch_id = $${params.length}`);
    }
    if (filters?.assignmentId) {
      params.push(filters.assignmentId);
      where.push(`s.assignment_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT s.id, s.assignment_id, s.student_id, s.body_text, s.attachment_key, s.status,
             s.score_marks, s.feedback, s.submitted_at, s.graded_at,
             a.title AS assignment_title, st.first_name, st.last_name, c.branch_id
      FROM lms_submissions s
      INNER JOIN lms_assignments a ON a.id = s.assignment_id
      INNER JOIN lms_courses c ON c.id = a.course_id
      INNER JOIN students st ON st.id = s.student_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY s.submitted_at DESC
      LIMIT 200
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      assignmentId: row.assignment_id,
      assignmentTitle: row.assignment_title,
      studentId: row.student_id,
      studentName: `${row.first_name} ${row.last_name}`.trim(),
      bodyText: row.body_text,
      attachmentKey: row.attachment_key,
      status: row.status,
      scoreMarks: row.score_marks == null ? null : Number(row.score_marks),
      feedback: row.feedback,
      submittedAt: new Date(row.submitted_at as Date).toISOString(),
      gradedAt: row.graded_at ? new Date(row.graded_at as Date).toISOString() : null,
      branchId: row.branch_id,
    }));
  }

  async gradeLmsSubmission(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    submissionId: string,
    input: GradeLmsSubmissionRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.lms');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const existing = await ds.query(
      `
      SELECT s.id, c.branch_id
      FROM lms_submissions s
      INNER JOIN lms_assignments a ON a.id = s.assignment_id
      INNER JOIN lms_courses c ON c.id = a.course_id
      WHERE s.id = $1
      `,
      [submissionId],
    );
    if (!existing.length) {
      throw new NotFoundException('Submission not found');
    }
    this.assertBranch(grants, PermissionKeys.LMS_SUBMISSIONS_MANAGE, String(existing[0].branch_id));
    const rows = await ds.query(
      `
      UPDATE lms_submissions
      SET score_marks = $2, feedback = $3, status = 'graded', graded_at = NOW(), graded_by = $4
      WHERE id = $1
      RETURNING id, assignment_id, student_id, score_marks, feedback, status, graded_at
      `,
      [submissionId, input.scoreMarks, input.feedback ?? null, actorId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'lms.submission.grade',
      resource: `lms_submission:${submissionId}`,
      payload: { scoreMarks: input.scoreMarks },
    });
    return {
      id: rows[0].id,
      assignmentId: rows[0].assignment_id,
      studentId: rows[0].student_id,
      scoreMarks: Number(rows[0].score_marks),
      feedback: rows[0].feedback,
      status: rows[0].status,
      gradedAt: new Date(rows[0].graded_at).toISOString(),
    };
  }

  async listOpenCbtSessionsForStudent(tenantId: string, familyUserId: string, studentId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.cbt');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertFamilyStudentLink(ds, familyUserId, studentId);
    const rows = await ds.query(
      `
      SELECT s.id, s.paper_id, s.branch_id, s.opens_at, s.closes_at, s.server_deadline_at, s.status,
             p.title AS paper_title, p.duration_minutes,
             a.id AS attempt_id, a.submitted_at
      FROM cbt_sessions s
      INNER JOIN exam_papers p ON p.id = s.paper_id
      LEFT JOIN cbt_attempts a ON a.session_id = s.id AND a.student_id = $1
      WHERE s.status = 'open' AND s.opens_at <= NOW() AND s.closes_at >= NOW()
      ORDER BY s.closes_at ASC
      LIMIT 50
      `,
      [studentId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      paperId: row.paper_id,
      paperTitle: row.paper_title,
      branchId: row.branch_id,
      opensAt: new Date(row.opens_at as Date).toISOString(),
      closesAt: new Date(row.closes_at as Date).toISOString(),
      serverDeadlineAt: new Date(row.server_deadline_at as Date).toISOString(),
      durationMinutes: Number(row.duration_minutes),
      attemptId: row.attempt_id ?? null,
      submitted: Boolean(row.submitted_at),
    }));
  }

  async startCbtAttemptForFamily(
    tenantId: string,
    familyUserId: string,
    input: StartCbtAttemptRequest,
  ) {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertFamilyStudentLink(ds, familyUserId, input.studentId);
    return this.startCbtAttempt(
      tenantId,
      familyUserId,
      [
        {
          permission: PermissionKeys.CBT_ATTEMPT_TAKE,
          scopeType: 'institution',
          scopeId: null,
        },
        {
          permission: PermissionKeys.EXAMS_PAPERS_VIEW,
          scopeType: 'institution',
          scopeId: null,
        },
      ],
      input,
    );
  }

  async autosaveCbtAttemptForFamily(
    tenantId: string,
    familyUserId: string,
    attemptId: string,
    answers: Record<string, string>,
  ) {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const attempts = await ds.query(`SELECT student_id FROM cbt_attempts WHERE id = $1`, [attemptId]);
    if (!attempts.length) {
      throw new NotFoundException('Attempt not found');
    }
    await this.assertFamilyStudentLink(ds, familyUserId, String(attempts[0].student_id));
    return this.autosaveCbtAttempt(
      tenantId,
      familyUserId,
      [
        {
          permission: PermissionKeys.CBT_ATTEMPT_TAKE,
          scopeType: 'institution',
          scopeId: null,
        },
      ],
      attemptId,
      answers,
    );
  }

  async submitCbtAttemptForFamily(
    tenantId: string,
    familyUserId: string,
    attemptId: string,
    input: SubmitCbtAttemptRequest,
  ) {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const attempts = await ds.query(`SELECT student_id FROM cbt_attempts WHERE id = $1`, [attemptId]);
    if (!attempts.length) {
      throw new NotFoundException('Attempt not found');
    }
    await this.assertFamilyStudentLink(ds, familyUserId, String(attempts[0].student_id));
    return this.submitCbtAttempt(
      tenantId,
      familyUserId,
      [
        {
          permission: PermissionKeys.CBT_ATTEMPT_TAKE,
          scopeType: 'institution',
          scopeId: null,
        },
      ],
      attemptId,
      input,
    );
  }

  async listFamilyAssignments(tenantId: string, familyUserId: string, studentId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.lms');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertFamilyStudentLink(ds, familyUserId, studentId);
    const rows = await ds.query(
      `
      SELECT a.id, a.title, a.due_at, c.title AS course_title, c.code AS course_code,
             s.id AS submission_id, s.status AS submission_status, s.score_marks
      FROM lms_assignments a
      INNER JOIN lms_courses c ON c.id = a.course_id
      LEFT JOIN lms_submissions s ON s.assignment_id = a.id AND s.student_id = $1
      ORDER BY a.due_at NULLS LAST, a.created_at DESC
      LIMIT 100
      `,
      [studentId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      title: row.title,
      courseTitle: row.course_title,
      courseCode: row.course_code,
      dueAt: row.due_at ? new Date(row.due_at as Date).toISOString() : null,
      submissionId: row.submission_id ?? null,
      submissionStatus: row.submission_status ?? null,
      scoreMarks: row.score_marks == null ? null : Number(row.score_marks),
    }));
  }

  /** ISL-02: family read of memorization history for a linked student. */
  async listFamilyHifz(tenantId: string, familyUserId: string, studentId: string) {
    await this.gates.assertIslamiyyahEnabled(tenantId);
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.islamiyyah');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertFamilyStudentLink(ds, familyUserId, studentId);
    const rows = await ds.query(
      `
      SELECT id, surah_number, ayah_from, ayah_to, status, notes, created_at
      FROM islamiyyah_hifz_records
      WHERE student_id = $1
      ORDER BY created_at DESC
      LIMIT 100
      `,
      [studentId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      surahNumber: Number(row.surah_number),
      ayahFrom: Number(row.ayah_from),
      ayahTo: Number(row.ayah_to),
      status: row.status,
      notes: row.notes,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async listFamilyReportCards(tenantId: string, familyUserId: string, studentId: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.assertFamilyStudentLink(ds, familyUserId, studentId);
    const rows = await ds.query(
      `
      SELECT c.id, c.period_id, c.average_percent, c.grade_label, c.lines_json, c.html_snapshot, c.issued_at,
             p.name AS period_name
      FROM exam_report_cards c
      INNER JOIN exam_result_periods p ON p.id = c.period_id
      WHERE c.student_id = $1
      ORDER BY c.issued_at DESC
      LIMIT 50
      `,
      [studentId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      periodId: row.period_id,
      periodName: row.period_name,
      averagePercent: Number(row.average_percent),
      gradeLabel: row.grade_label,
      lines: row.lines_json,
      html: row.html_snapshot,
      issuedAt: new Date(row.issued_at as Date).toISOString(),
    }));
  }

  async listAssessmentSchemes(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    if (!hasPermissionGrant(grants, PermissionKeys.EXAMS_SCHEMES_VIEW)) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where = [`status = 'active'`];
    if (branchId) {
      this.assertBranch(grants, PermissionKeys.EXAMS_SCHEMES_VIEW, branchId);
      params.push(branchId);
      where.push(`(branch_id IS NULL OR branch_id = $${params.length})`);
    }
    const schemes = await ds.query(
      `
      SELECT id, branch_id, code, name, pass_mark_percent, is_default, status, created_at
      FROM exam_assessment_schemes
      WHERE ${where.join(' AND ')}
      ORDER BY is_default DESC, name ASC
      `,
      params,
    );
    const result = [];
    for (const scheme of schemes) {
      result.push(await this.mapScheme(ds, scheme));
    }
    return result;
  }

  async upsertAssessmentScheme(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: UpsertAssessmentSchemeRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    if (input.branchId) {
      this.assertBranch(grants, PermissionKeys.EXAMS_SCHEMES_MANAGE, input.branchId);
    } else if (!hasPermissionGrant(grants, PermissionKeys.EXAMS_SCHEMES_MANAGE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    return ds.transaction(async (manager) => {
      if (input.isDefault) {
        await manager.query(
          `
          UPDATE exam_assessment_schemes
          SET is_default = FALSE
          WHERE ($1::uuid IS NULL AND branch_id IS NULL)
             OR ($1::uuid IS NOT NULL AND (branch_id IS NULL OR branch_id = $1::uuid))
          `,
          [input.branchId ?? null],
        );
      }
      let schemeId = input.id;
      if (schemeId) {
        const existing = await manager.query(
          `SELECT id, branch_id FROM exam_assessment_schemes WHERE id = $1`,
          [schemeId],
        );
        if (!existing.length) {
          throw new NotFoundException('Assessment scheme not found');
        }
        await manager.query(
          `
          UPDATE exam_assessment_schemes
          SET code = $2, name = $3, pass_mark_percent = $4, is_default = $5, status = $6,
              branch_id = $7, updated_at = NOW()
          WHERE id = $1
          `,
          [
            schemeId,
            input.code.trim().toLowerCase(),
            input.name.trim(),
            input.passMarkPercent,
            input.isDefault,
            input.status,
            input.branchId ?? null,
          ],
        );
        await manager.query(`DELETE FROM exam_assessment_components WHERE scheme_id = $1`, [
          schemeId,
        ]);
        await manager.query(`DELETE FROM exam_grade_bands WHERE scheme_id = $1`, [schemeId]);
      } else {
        const created = await manager.query(
          `
          INSERT INTO exam_assessment_schemes (
            branch_id, code, name, pass_mark_percent, is_default, status
          )
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING id
          `,
          [
            input.branchId ?? null,
            input.code.trim().toLowerCase(),
            input.name.trim(),
            input.passMarkPercent,
            input.isDefault,
            input.status,
          ],
        );
        schemeId = created[0].id;
      }
      for (const [index, component] of input.components.entries()) {
        await manager.query(
          `
          INSERT INTO exam_assessment_components (
            scheme_id, code, name, max_marks, weight_bps, sort_order
          )
          VALUES ($1, $2, $3, $4, $5, $6)
          `,
          [
            schemeId,
            component.code.trim().toLowerCase(),
            component.name.trim(),
            component.maxMarks,
            component.weightBps,
            component.sortOrder ?? index,
          ],
        );
      }
      for (const [index, band] of input.gradeBands.entries()) {
        await manager.query(
          `
          INSERT INTO exam_grade_bands (
            scheme_id, label, min_percent, max_percent, remark, sort_order
          )
          VALUES ($1, $2, $3, $4, $5, $6)
          `,
          [
            schemeId,
            band.label.trim().toUpperCase(),
            band.minPercent,
            band.maxPercent,
            band.remark ?? null,
            band.sortOrder ?? index,
          ],
        );
      }
      await this.audit.record({
        tenantId,
        actorId,
        action: 'exams.scheme.upsert',
        resource: `exam_scheme:${schemeId}`,
        payload: { code: input.code, isDefault: input.isDefault },
      });
      const rows = await manager.query(
        `
        SELECT id, branch_id, code, name, pass_mark_percent, is_default, status, created_at
        FROM exam_assessment_schemes WHERE id = $1
        `,
        [schemeId],
      );
      return this.mapScheme(manager, rows[0]);
    });
  }

  async bulkRecordExamScores(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: BulkRecordExamScoresRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const papers = await ds.query(
      `SELECT id, branch_id, total_marks, status FROM exam_papers WHERE id = $1`,
      [input.paperId],
    );
    if (!papers.length) {
      throw new NotFoundException('Exam paper not found');
    }
    this.assertBranch(grants, PermissionKeys.EXAMS_RESULTS_MANAGE, String(papers[0].branch_id));
    await this.assertPeriodAllowsScoreEntry(ds, input.periodId ?? null);
    const totalMarks = Number(papers[0].total_marks);
    const scheme = input.periodId
      ? await this.resolveScheme(
          ds,
          (
            await ds.query(`SELECT scheme_id FROM exam_result_periods WHERE id = $1`, [
              input.periodId,
            ])
          )[0]?.scheme_id,
          String(papers[0].branch_id),
        )
      : await this.resolveScheme(ds, null, String(papers[0].branch_id));

    const saved = [];
    for (const entry of input.entries) {
      let scoreMarks = entry.scoreMarks;
      const componentScores = entry.componentScores ?? {};
      if (scoreMarks == null) {
        if (!Object.keys(componentScores).length) {
          throw new BadRequestException('Each entry needs scoreMarks or componentScores');
        }
        let weighted = 0;
        let weightTotal = 0;
        for (const component of scheme.components) {
          const raw = Number(componentScores[String(component.code)] ?? 0);
          if (raw > component.maxMarks) {
            throw new BadRequestException(
              `Component ${component.code} exceeds max marks (${component.maxMarks})`,
            );
          }
          weighted += (raw / component.maxMarks) * component.weightBps;
          weightTotal += component.weightBps;
        }
        const percent = weightTotal > 0 ? (weighted / weightTotal) * 100 : 0;
        scoreMarks = Math.round((percent / 100) * totalMarks);
      }
      if (scoreMarks > totalMarks) {
        throw new BadRequestException('Score exceeds paper total marks');
      }
      const rows = await ds.query(
        `
        INSERT INTO exam_results (
          paper_id, student_id, score_marks, locked, workflow_status, period_id, class_id,
          component_scores_json, entered_by
        )
        VALUES ($1, $2, $3, FALSE, 'draft', $4, $5, $6::jsonb, $7)
        ON CONFLICT (paper_id, student_id) DO UPDATE
          SET score_marks = EXCLUDED.score_marks,
              component_scores_json = EXCLUDED.component_scores_json,
              period_id = COALESCE(EXCLUDED.period_id, exam_results.period_id),
              class_id = COALESCE(EXCLUDED.class_id, exam_results.class_id),
              workflow_status = 'draft',
              locked = FALSE,
              rejection_note = NULL,
              entered_by = COALESCE(exam_results.entered_by, EXCLUDED.entered_by),
              graded_at = NOW()
          WHERE exam_results.locked = FALSE
            AND exam_results.workflow_status IN ('draft', 'rejected')
        RETURNING id, paper_id, student_id, score_marks, workflow_status, component_scores_json, graded_at
        `,
        [
          input.paperId,
          entry.studentId,
          scoreMarks,
          input.periodId ?? null,
          input.classId ?? null,
          JSON.stringify(componentScores),
          actorId,
        ],
      );
      if (!rows.length) {
        throw new ForbiddenException(
          `Result for student ${entry.studentId} is locked or submitted and cannot be changed`,
        );
      }
      saved.push({
        id: rows[0].id,
        paperId: rows[0].paper_id,
        studentId: rows[0].student_id,
        scoreMarks: Number(rows[0].score_marks),
        workflowStatus: rows[0].workflow_status,
        componentScores: rows[0].component_scores_json ?? {},
        gradedAt: new Date(rows[0].graded_at).toISOString(),
      });
    }
    await this.audit.record({
      tenantId,
      actorId,
      action: 'exams.results.bulk_record',
      resource: `exam_paper:${input.paperId}`,
      payload: { count: saved.length, periodId: input.periodId, classId: input.classId },
    });
    return { paperId: input.paperId, count: saved.length, results: saved };
  }

  async submitExamResults(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: TransitionExamResultsRequest,
  ) {
    return this.transitionExamResults(tenantId, actorId, grants, input, 'submitted');
  }

  async approveExamResults(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: TransitionExamResultsRequest,
  ) {
    return this.transitionExamResults(tenantId, actorId, grants, input, 'approved');
  }

  async rejectExamResults(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: TransitionExamResultsRequest,
  ) {
    return this.transitionExamResults(tenantId, actorId, grants, input, 'rejected');
  }

  async approveReportCards(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: ApproveReportCardsRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const cards = await ds.query(
      `
      SELECT id, branch_id, status, issued_by
      FROM exam_report_cards
      WHERE id = ANY($1::uuid[])
      `,
      [input.cardIds],
    );
    if (cards.length !== input.cardIds.length) {
      throw new NotFoundException('One or more report cards were not found');
    }
    for (const card of cards) {
      this.assertBranch(grants, PermissionKeys.EXAMS_RESULTS_APPROVE, String(card.branch_id));
      if (card.issued_by && String(card.issued_by) === actorId) {
        throw new ForbiddenException('Maker cannot approve their own generated report cards');
      }
      if (card.status === 'issued' || card.status === 'approved') {
        continue;
      }
    }
    const rows = await ds.query(
      `
      UPDATE exam_report_cards
      SET status = 'approved', approved_by = $2, approved_at = NOW()
      WHERE id = ANY($1::uuid[]) AND status = 'draft'
      RETURNING id, status, approved_at
      `,
      [input.cardIds, actorId],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'exams.report_cards.approve',
      resource: 'exam_report_cards',
      payload: { count: rows.length, cardIds: input.cardIds },
    });
    return {
      count: rows.length,
      cards: rows.map((row: Record<string, unknown>) => ({
        id: row.id,
        status: row.status,
        approvedAt: row.approved_at ? new Date(row.approved_at as Date).toISOString() : null,
      })),
    };
  }

  async scoreEntryRoster(
    tenantId: string,
    grants: GrantTuple[],
    filters: { paperId: string; classId: string; periodId?: string },
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const papers = await ds.query(
      `SELECT id, branch_id, total_marks, title, subject_id FROM exam_papers WHERE id = $1`,
      [filters.paperId],
    );
    if (!papers.length) {
      throw new NotFoundException('Exam paper not found');
    }
    this.assertBranch(grants, PermissionKeys.EXAMS_RESULTS_VIEW, String(papers[0].branch_id));
    if (filters.periodId) {
      await this.assertPeriodAllowsScoreEntry(ds, filters.periodId);
    }
    const roster = await ds.query(
      `
      SELECT e.student_id, s.admission_number, s.first_name, s.last_name,
             r.id AS result_id, r.score_marks, r.workflow_status, r.locked,
             r.component_scores_json
      FROM student_enrollments e
      INNER JOIN students s ON s.id = e.student_id
      LEFT JOIN exam_results r
        ON r.student_id = e.student_id AND r.paper_id = $2
      WHERE e.class_id = $1 AND e.status = 'active'
      ORDER BY s.last_name ASC, s.first_name ASC
      `,
      [filters.classId, filters.paperId],
    );
    const scheme = filters.periodId
      ? await this.resolveScheme(
          ds,
          (
            await ds.query(`SELECT scheme_id FROM exam_result_periods WHERE id = $1`, [
              filters.periodId,
            ])
          )[0]?.scheme_id,
          String(papers[0].branch_id),
        )
      : await this.resolveScheme(ds, null, String(papers[0].branch_id));
    let periodStatus: string | null = null;
    if (filters.periodId) {
      const periodRows = await ds.query(`SELECT status FROM exam_result_periods WHERE id = $1`, [
        filters.periodId,
      ]);
      periodStatus = periodRows[0] ? String(periodRows[0].status) : null;
    }
    return {
      paper: {
        id: papers[0].id,
        title: papers[0].title,
        totalMarks: Number(papers[0].total_marks),
        subjectId: papers[0].subject_id,
        branchId: papers[0].branch_id,
      },
      scheme,
      periodStatus,
      students: roster.map((row: Record<string, unknown>) => ({
        studentId: row.student_id,
        admissionNumber: row.admission_number,
        studentName: `${row.first_name} ${row.last_name}`.trim(),
        resultId: row.result_id,
        scoreMarks: row.score_marks == null ? null : Number(row.score_marks),
        workflowStatus: row.workflow_status ?? null,
        locked: Boolean(row.locked),
        componentScores: row.component_scores_json ?? {},
      })),
    };
  }

  private async transitionExamResults(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: TransitionExamResultsRequest,
    next: 'submitted' | 'approved' | 'rejected',
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.exams');
    const permission =
      next === 'submitted' ? PermissionKeys.EXAMS_RESULTS_MANAGE : PermissionKeys.EXAMS_RESULTS_APPROVE;
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      SELECT r.id, r.workflow_status, r.entered_by, r.submitted_by, p.branch_id
      FROM exam_results r
      INNER JOIN exam_papers p ON p.id = r.paper_id
      WHERE r.id = ANY($1::uuid[])
      `,
      [input.resultIds],
    );
    if (rows.length !== input.resultIds.length) {
      throw new NotFoundException('One or more results were not found');
    }
    for (const row of rows) {
      this.assertBranch(grants, permission, String(row.branch_id));
      if (next === 'submitted' && row.workflow_status !== 'draft' && row.workflow_status !== 'rejected') {
        throw new BadRequestException('Only draft or rejected results can be submitted');
      }
      if (next === 'approved' || next === 'rejected') {
        if (row.workflow_status !== 'submitted') {
          throw new BadRequestException('Only submitted results can be approved or rejected');
        }
        if (row.submitted_by && String(row.submitted_by) === actorId) {
          throw new ForbiddenException('Maker cannot approve or reject their own submitted scores');
        }
      }
    }
    let sql = '';
    if (next === 'submitted') {
      sql = `
        UPDATE exam_results
        SET workflow_status = 'submitted', submitted_by = $2, submitted_at = NOW(),
            rejection_note = NULL, locked = FALSE
        WHERE id = ANY($1::uuid[])
        RETURNING id, workflow_status, submitted_at
      `;
    } else if (next === 'approved') {
      sql = `
        UPDATE exam_results
        SET workflow_status = 'approved', approved_by = $2, approved_at = NOW(),
            locked = TRUE, rejection_note = NULL
        WHERE id = ANY($1::uuid[])
        RETURNING id, workflow_status, approved_at, locked
      `;
    } else {
      sql = `
        UPDATE exam_results
        SET workflow_status = 'rejected', approved_by = $2, approved_at = NOW(),
            locked = FALSE, rejection_note = $3
        WHERE id = ANY($1::uuid[])
        RETURNING id, workflow_status, approved_at, rejection_note
      `;
    }
    const updated = await ds.query(sql, [
      input.resultIds,
      actorId,
      ...(next === 'rejected' ? [input.note ?? 'Rejected'] : []),
    ]);
    await this.audit.record({
      tenantId,
      actorId,
      action: `exams.results.${next}`,
      resource: 'exam_results',
      payload: { count: updated.length, resultIds: input.resultIds, note: input.note },
    });
    return { count: updated.length, results: updated };
  }

  private async resolveScheme(
    ds: { query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>> },
    schemeId: string | null | undefined,
    branchId: string,
  ): Promise<AssessmentSchemeView> {
    let rows: Array<Record<string, unknown>> = [];
    if (schemeId) {
      rows = await ds.query(
        `
        SELECT id, branch_id, code, name, pass_mark_percent, is_default, status, created_at
        FROM exam_assessment_schemes WHERE id = $1
        `,
        [schemeId],
      );
    }
    if (!rows.length) {
      rows = await ds.query(
        `
        SELECT id, branch_id, code, name, pass_mark_percent, is_default, status, created_at
        FROM exam_assessment_schemes
        WHERE status = 'active'
          AND (branch_id = $1 OR branch_id IS NULL)
        ORDER BY CASE WHEN branch_id = $1 THEN 0 ELSE 1 END, is_default DESC, created_at ASC
        LIMIT 1
        `,
        [branchId],
      );
    }
    if (!rows.length) {
      return {
        id: null,
        code: 'fallback',
        name: 'Fallback A–F',
        passMarkPercent: 40,
        isDefault: true,
        components: [
          { code: 'exam', name: 'Examination', maxMarks: 100, weightBps: 10000, sortOrder: 1 },
        ],
        gradeBands: [
          { label: 'A', minPercent: 70, maxPercent: 100, remark: 'Excellent', sortOrder: 1 },
          { label: 'B', minPercent: 60, maxPercent: 69.99, remark: 'Very good', sortOrder: 2 },
          { label: 'C', minPercent: 50, maxPercent: 59.99, remark: 'Credit', sortOrder: 3 },
          { label: 'D', minPercent: 40, maxPercent: 49.99, remark: 'Pass', sortOrder: 4 },
          { label: 'F', minPercent: 0, maxPercent: 39.99, remark: 'Fail', sortOrder: 5 },
        ],
      };
    }
    return this.mapScheme(ds, rows[0]);
  }

  private async mapScheme(
    ds: { query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>> },
    row: Record<string, unknown>,
  ): Promise<AssessmentSchemeView> {
    const components = await ds.query(
      `
      SELECT code, name, max_marks, weight_bps, sort_order
      FROM exam_assessment_components
      WHERE scheme_id = $1
      ORDER BY sort_order ASC, name ASC
      `,
      [row.id],
    );
    const gradeBands = await ds.query(
      `
      SELECT label, min_percent, max_percent, remark, sort_order
      FROM exam_grade_bands
      WHERE scheme_id = $1
      ORDER BY sort_order ASC, min_percent DESC
      `,
      [row.id],
    );
    return {
      id: String(row.id),
      branchId: row.branch_id,
      code: String(row.code),
      name: String(row.name),
      passMarkPercent: Number(row.pass_mark_percent),
      isDefault: Boolean(row.is_default),
      status: row.status,
      createdAt: row.created_at ? new Date(row.created_at as Date).toISOString() : undefined,
      components: components.map((component: Record<string, unknown>) => ({
        code: String(component.code),
        name: String(component.name),
        maxMarks: Number(component.max_marks),
        weightBps: Number(component.weight_bps),
        sortOrder: Number(component.sort_order),
      })),
      gradeBands: gradeBands.map((band: Record<string, unknown>) => ({
        label: String(band.label),
        minPercent: Number(band.min_percent),
        maxPercent: Number(band.max_percent),
        remark: band.remark == null ? null : String(band.remark),
        sortOrder: Number(band.sort_order),
      })),
    };
  }

  private gradeFromScheme(scheme: AssessmentSchemeView, average: number) {
    const match = scheme.gradeBands.find(
      (band) => average >= band.minPercent && average <= band.maxPercent,
    );
    if (match) {
      return { label: String(match.label), remark: match.remark ? String(match.remark) : null };
    }
    const fallback =
      average >= 70 ? 'A' : average >= 60 ? 'B' : average >= 50 ? 'C' : average >= 40 ? 'D' : 'F';
    return { label: fallback, remark: null };
  }

  async listVirtualSessions(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.lms');
    const scope = this.scope(grants, PermissionKeys.LMS_VIRTUAL_VIEW, branchId);
    if (scope !== 'all' && scope.length === 0) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where = [`active = TRUE`];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`branch_id = ANY($${params.length}::uuid[])`);
    }
    if (branchId) {
      params.push(branchId);
      where.push(`branch_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT v.id, v.branch_id, v.course_id, v.title, v.join_url, v.starts_at, v.ends_at, v.created_at,
             c.code AS course_code, c.title AS course_title
      FROM lms_virtual_sessions v
      LEFT JOIN lms_courses c ON c.id = v.course_id
      WHERE ${where.join(' AND ')}
      ORDER BY v.starts_at DESC
      LIMIT 100
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => this.mapVirtualSession(row));
  }

  async createVirtualSession(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateVirtualClassRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.lms');
    await this.assertVirtualClassManageEnabled(tenantId, input.branchId);
    this.assertBranch(grants, PermissionKeys.LMS_VIRTUAL_MANAGE, input.branchId);
    if (new Date(input.endsAt).getTime() <= new Date(input.startsAt).getTime()) {
      throw new BadRequestException('End time must be after start time');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    if (input.courseId) {
      const courses = await ds.query(`SELECT id, branch_id FROM lms_courses WHERE id = $1`, [
        input.courseId,
      ]);
      if (!courses.length || String(courses[0].branch_id) !== input.branchId) {
        throw new BadRequestException('Course does not belong to this branch');
      }
    }
    const rows = await ds.query(
      `
      INSERT INTO lms_virtual_sessions (
        branch_id, course_id, title, join_url, starts_at, ends_at, created_by
      )
      VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $7)
      RETURNING id, branch_id, course_id, title, join_url, starts_at, ends_at, created_at
      `,
      [
        input.branchId,
        input.courseId ?? null,
        input.title.trim(),
        input.joinUrl.trim(),
        input.startsAt,
        input.endsAt,
        actorId,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'lms.virtual.create',
      resource: `lms_virtual:${rows[0].id}`,
      payload: { title: input.title },
    });
    return this.mapVirtualSession(rows[0]);
  }

  async listCbtOfflinePackages(tenantId: string, grants: GrantTuple[], branchId?: string) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.cbt');
    const scope = this.scope(grants, PermissionKeys.CBT_OFFLINE_MANAGE, branchId);
    if (scope !== 'all' && scope.length === 0) {
      return [];
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const params: unknown[] = [];
    const where: string[] = [];
    if (scope !== 'all') {
      params.push(scope);
      where.push(`p.branch_id = ANY($${params.length}::uuid[])`);
    }
    if (branchId) {
      params.push(branchId);
      where.push(`p.branch_id = $${params.length}`);
    }
    const rows = await ds.query(
      `
      SELECT p.id, p.branch_id, p.session_id, p.package_code, p.expires_at, p.created_at,
             s.paper_id, ep.title AS paper_title,
             (SELECT COUNT(*)::int FROM cbt_offline_sync_receipts r WHERE r.package_id = p.id) AS sync_count
      FROM cbt_offline_packages p
      INNER JOIN cbt_sessions s ON s.id = p.session_id
      INNER JOIN exam_papers ep ON ep.id = s.paper_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY p.created_at DESC
      LIMIT 100
      `,
      params,
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      branchId: row.branch_id,
      sessionId: row.session_id,
      packageCode: row.package_code,
      expiresAt: new Date(row.expires_at as Date).toISOString(),
      createdAt: new Date(row.created_at as Date).toISOString(),
      paperId: row.paper_id,
      paperTitle: row.paper_title,
      syncCount: Number(row.sync_count),
      expired: new Date(row.expires_at as Date).getTime() < Date.now(),
    }));
  }

  async createCbtOfflinePackage(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: CreateCbtOfflinePackageRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.cbt');
    this.assertBranch(grants, PermissionKeys.CBT_OFFLINE_MANAGE, input.branchId);
    const expiresAt = new Date(input.expiresAt);
    if (expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Package expiry must be in the future');
    }
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const sessions = await ds.query(
      `
      SELECT s.id, s.branch_id, s.paper_id, s.opens_at, s.closes_at, s.server_deadline_at,
             p.title, p.total_marks, p.duration_minutes
      FROM cbt_sessions s
      INNER JOIN exam_papers p ON p.id = s.paper_id
      WHERE s.id = $1
      `,
      [input.sessionId],
    );
    if (!sessions.length) {
      throw new NotFoundException('CBT session not found');
    }
    if (String(sessions[0].branch_id) !== input.branchId) {
      throw new BadRequestException('Session does not belong to this branch');
    }
    const questions = await ds.query(
      `
      SELECT id, prompt, marks, sort_order
      FROM exam_questions
      WHERE paper_id = $1
      ORDER BY sort_order ASC
      `,
      [sessions[0].paper_id],
    );
    const packageCode = input.packageCode?.trim() || `cbt-${randomUUID().slice(0, 8)}`;
    const payload = {
      sessionId: sessions[0].id,
      paperId: sessions[0].paper_id,
      paper: {
        id: sessions[0].paper_id,
        title: sessions[0].title,
        totalMarks: Number(sessions[0].total_marks),
        durationMinutes: Number(sessions[0].duration_minutes),
        questions: questions.map((q: Record<string, unknown>) => ({
          id: q.id,
          prompt: q.prompt,
          marks: Number(q.marks),
          sortOrder: Number(q.sort_order),
        })),
      },
      session: {
        opensAt: new Date(sessions[0].opens_at).toISOString(),
        closesAt: new Date(sessions[0].closes_at).toISOString(),
        serverDeadlineAt: new Date(sessions[0].server_deadline_at).toISOString(),
      },
      generatedAt: new Date().toISOString(),
    };
    const rows = await ds.query(
      `
      INSERT INTO cbt_offline_packages (
        branch_id, session_id, package_code, payload_json, expires_at, created_by
      )
      VALUES ($1, $2, $3, $4::jsonb, $5::timestamptz, $6)
      RETURNING id, branch_id, session_id, package_code, expires_at, created_at, payload_json
      `,
      [
        input.branchId,
        input.sessionId,
        packageCode.toLowerCase(),
        JSON.stringify(payload),
        input.expiresAt,
        actorId,
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'cbt.offline.package.create',
      resource: `cbt_offline_package:${rows[0].id}`,
      payload: { sessionId: input.sessionId, packageCode },
    });
    return {
      id: rows[0].id,
      branchId: rows[0].branch_id,
      sessionId: rows[0].session_id,
      packageCode: rows[0].package_code,
      expiresAt: new Date(rows[0].expires_at).toISOString(),
      createdAt: new Date(rows[0].created_at as Date).toISOString(),
      payload: rows[0].payload_json,
    };
  }

  async syncCbtOfflinePackage(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: SyncCbtOfflinePackageRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.cbt');
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const packages = await ds.query(
      `
      SELECT p.id, p.branch_id, p.session_id, p.expires_at, s.paper_id,
             s.closes_at, s.server_deadline_at
      FROM cbt_offline_packages p
      INNER JOIN cbt_sessions s ON s.id = p.session_id
      WHERE p.id = $1
      `,
      [input.packageId],
    );
    if (!packages.length) {
      throw new NotFoundException('Offline package not found');
    }
    const pkg = packages[0];
    this.assertBranch(grants, PermissionKeys.CBT_OFFLINE_MANAGE, String(pkg.branch_id));
    const existingReceipt = await ds.query(
      `
      SELECT id, attempt_id
      FROM cbt_offline_sync_receipts
      WHERE package_id = $1 AND client_receipt = $2
      `,
      [input.packageId, input.clientReceipt],
    );
    if (existingReceipt.length) {
      return {
        receiptId: existingReceipt[0].id,
        attemptId: existingReceipt[0].attempt_id,
        duplicate: true,
      };
    }
    if (new Date(pkg.expires_at).getTime() < Date.now()) {
      throw new ForbiddenException('Offline package has expired');
    }
    // SEC-B16: offline sync must still respect session/server deadline (INV-09).
    const sessionDeadline = Math.min(
      new Date(pkg.closes_at).getTime(),
      new Date(pkg.server_deadline_at).getTime(),
    );
    if (Date.now() > sessionDeadline) {
      throw new ForbiddenException('CBT session deadline has passed; offline sync rejected');
    }
    const students = await ds.query(`SELECT id FROM students WHERE id = $1`, [input.studentId]);
    if (!students.length) {
      throw new NotFoundException('Student not found');
    }
    const result = await ds.transaction(async (manager) => {
      const attemptRows = await manager.query(
        `
        INSERT INTO cbt_attempts (session_id, student_id, answers_json)
        VALUES ($1, $2, $3::jsonb)
        ON CONFLICT (session_id, student_id) DO UPDATE
          SET answers_json = EXCLUDED.answers_json
          WHERE cbt_attempts.submitted_at IS NULL
        RETURNING id, submitted_at
        `,
        [pkg.session_id, input.studentId, JSON.stringify(input.answersJson)],
      );
      if (!attemptRows.length) {
        const locked = await manager.query(
          `
          SELECT id, submitted_at FROM cbt_attempts
          WHERE session_id = $1 AND student_id = $2
          `,
          [pkg.session_id, input.studentId],
        );
        if (!locked.length) {
          throw new BadRequestException('Unable to sync attempt');
        }
        if (locked[0].submitted_at) {
          throw new ForbiddenException('Attempt already submitted; offline sync rejected');
        }
        throw new BadRequestException('Unable to sync attempt');
      }
      const receiptRows = await manager.query(
        `
        INSERT INTO cbt_offline_sync_receipts (package_id, student_id, attempt_id, client_receipt)
        VALUES ($1, $2, $3, $4)
        RETURNING id
        `,
        [input.packageId, input.studentId, attemptRows[0].id, input.clientReceipt],
      );
      return {
        receiptId: receiptRows[0].id,
        attemptId: attemptRows[0].id,
        duplicate: false,
      };
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'cbt.offline.sync',
      resource: `cbt_offline_receipt:${result.receiptId}`,
      payload: {
        packageId: input.packageId,
        studentId: input.studentId,
        clientReceipt: input.clientReceipt,
      },
    });
    return result;
  }

  private mapPeriod(row: Record<string, unknown>) {
    return {
      id: row.id,
      branchId: row.branch_id,
      academicSessionId: row.academic_session_id,
      termId: row.term_id ?? null,
      schemeId: row.scheme_id ?? null,
      code: row.code,
      name: row.name,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      status: row.status,
      closedAt: row.closed_at ? new Date(row.closed_at as Date).toISOString() : null,
      publishedAt: row.published_at ? new Date(row.published_at as Date).toISOString() : null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }

  private mapVirtualSession(row: Record<string, unknown>) {
    return {
      id: row.id,
      branchId: row.branch_id,
      courseId: row.course_id ?? null,
      courseCode: row.course_code ?? null,
      courseTitle: row.course_title ?? null,
      title: row.title,
      joinUrl: row.join_url,
      startsAt: new Date(row.starts_at as Date).toISOString(),
      endsAt: new Date(row.ends_at as Date).toISOString(),
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }

  private async assertVirtualClassManageEnabled(tenantId: string, branchId: string) {
    const setting = await this.tenantSettings.resolve(
      tenantId,
      'modules.lms.virtual_class.enabled',
      'branch',
      branchId,
    );
    if (!isTruthySetting(setting.value)) {
      throw new ForbiddenException('Virtual class is disabled in settings for this scope');
    }
  }

  private async assertPeriodAllowsScoreEntry(
    ds: { query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>> },
    periodId: string | null,
  ) {
    if (!periodId) {
      return;
    }
    const rows = await ds.query(`SELECT status FROM exam_result_periods WHERE id = $1`, [periodId]);
    if (!rows.length) {
      throw new NotFoundException('Result period not found');
    }
    if (String(rows[0].status) !== 'open') {
      throw new ForbiddenException('Result period is closed; score entry is not allowed');
    }
  }

  private async assertFamilyStudentLink(
    ds: { query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>> },
    familyUserId: string,
    studentId: string,
  ) {
    const links = await ds.query(
      `
      SELECT 1 FROM family_student_links
      WHERE family_user_id = $1 AND student_id = $2 AND verified_at IS NOT NULL
      LIMIT 1
      `,
      [familyUserId, studentId],
    );
    if (!links.length) {
      throw new ForbiddenException('Student is not linked to this family account');
    }
  }

  private escapeHtml(value: string) {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private mapPaper(row: Record<string, unknown>, _includeAnswers: boolean) {
    return {
      id: row.id,
      branchId: row.branch_id,
      subjectId: row.subject_id,
      title: row.title,
      totalMarks: Number(row.total_marks),
      durationMinutes: Number(row.duration_minutes),
      status: row.status,
      lockedAt: row.locked_at ? new Date(row.locked_at as Date).toISOString() : null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    };
  }

  private scope(grants: GrantTuple[], permission: string, branchId?: string): 'all' | string[] {
    if (!hasPermissionGrant(grants, permission)) {
      return [];
    }
    if (branchId) {
      if (!grantAllows(grants, permission, 'branch', branchId)) {
        return [];
      }
      return [branchId];
    }
    return resolveAccessibleScopeIds(grants, permission, 'branch');
  }

  private assertBranch(grants: GrantTuple[], permission: string, branchId: string) {
    if (!hasPermissionGrant(grants, permission)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    if (!grantAllows(grants, permission, 'branch', branchId)) {
      throw new ForbiddenException('Branch access denied');
    }
  }
}
