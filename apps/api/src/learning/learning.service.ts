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
import type {
  CreateCbtSessionRequest,
  CreateExamPaperRequest,
  CreateHifzRecordRequest,
  CreateLmsAssignmentRequest,
  CreateLmsCourseRequest,
  RecordExamResultRequest,
  StartCbtAttemptRequest,
  SubmitCbtAttemptRequest,
} from '@plentywise/contracts';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { DomainGatesService } from '../security/domain-gates.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

@Injectable()
export class LearningService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly gates: DomainGatesService,
    private readonly audit: TenantAuditService,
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
    const rows = await ds.query(
      `
      INSERT INTO exam_results (paper_id, student_id, score_marks, locked)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (paper_id, student_id) DO UPDATE
        SET score_marks = EXCLUDED.score_marks,
            locked = EXCLUDED.locked,
            graded_at = NOW()
        WHERE exam_results.locked = FALSE
      RETURNING id, paper_id, student_id, score_marks, locked, graded_at
      `,
      [input.paperId, input.studentId, input.scoreMarks, input.lock],
    );
    if (!rows.length) {
      throw new ForbiddenException('Result is locked and cannot be changed');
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
      SELECT r.id, r.paper_id, r.student_id, r.score_marks, r.locked, r.graded_at,
             p.title AS paper_title, p.total_marks, p.branch_id,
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
      studentId: row.student_id,
      admissionNumber: row.admission_number,
      studentName: `${row.first_name} ${row.last_name}`,
      branchId: row.branch_id,
      scoreMarks: Number(row.score_marks),
      totalMarks: Number(row.total_marks),
      locked: Boolean(row.locked),
      gradedAt: new Date(row.graded_at as Date).toISOString(),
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
