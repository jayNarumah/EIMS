import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  ApproveReportCardsRequestSchema,
  AutosaveCbtAttemptRequestSchema,
  BulkRecordExamScoresRequestSchema,
  CreateCbtSessionRequestSchema,
  CreateExamPaperRequestSchema,
  CreateExamResultPeriodRequestSchema,
  CreateHifzRecordRequestSchema,
  CreateLmsAssignmentRequestSchema,
  CreateLmsCourseRequestSchema,
  GenerateReportCardsRequestSchema,
  GradeLmsSubmissionRequestSchema,
  PublishExamPaperRequestSchema,
  RecordExamResultRequestSchema,
  StartCbtAttemptRequestSchema,
  SubmitCbtAttemptRequestSchema,
  SubmitLmsAssignmentRequestSchema,
  TransitionExamResultsRequestSchema,
  UpsertAssessmentSchemeRequestSchema,
  UpsertExamPaperWeightingRequestSchema,
} from '@plentywise/contracts';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { LearningService } from './learning.service';

@Controller('tenant')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantLearningController {
  constructor(private readonly learning: LearningService) {}

  @Get('islamiyyah/hifz')
  @RequirePermission(PermissionKeys.ISLAMIYYAH_RECORDS_VIEW)
  listHifz(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.learning.listHifz(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('islamiyyah/hifz')
  @RequirePermission(PermissionKeys.ISLAMIYYAH_RECORDS_MANAGE)
  createHifz(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.createHifz(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateHifzRecordRequestSchema.parse(body),
    );
  }

  @Get('exams/papers')
  @RequirePermission(PermissionKeys.EXAMS_PAPERS_VIEW)
  listPapers(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.learning.listExamPapers(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('exams/papers')
  @RequirePermission(PermissionKeys.EXAMS_PAPERS_MANAGE)
  createPaper(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.createExamPaper(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateExamPaperRequestSchema.parse(body),
    );
  }

  @Get('exams/papers/:paperId')
  @RequirePermission(PermissionKeys.EXAMS_PAPERS_VIEW)
  getPaper(@CurrentStaff() actor: StaffActor, @Param('paperId') paperId: string) {
    return this.learning.getExamPaperForAttempt(
      getRequestTenant()!.tenantId,
      actor.grants,
      paperId,
    );
  }

  @Post('exams/papers/:paperId/publish')
  @RequirePermission(PermissionKeys.EXAMS_PAPERS_MANAGE)
  publish(
    @CurrentStaff() actor: StaffActor,
    @Param('paperId') paperId: string,
    @Body() body: unknown,
  ) {
    const input = PublishExamPaperRequestSchema.parse(body ?? {});
    return this.learning.publishExamPaper(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      paperId,
      input.lock,
    );
  }

  @Get('exams/results')
  @RequirePermission(PermissionKeys.EXAMS_RESULTS_VIEW)
  listResults(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('paperId') paperId?: string,
    @Query('studentId') studentId?: string,
  ) {
    return this.learning.listExamResults(getRequestTenant()!.tenantId, actor.grants, {
      branchId,
      paperId,
      studentId,
    });
  }

  @Post('exams/results')
  @RequirePermission(PermissionKeys.EXAMS_RESULTS_MANAGE)
  recordResult(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.recordExamResult(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      RecordExamResultRequestSchema.parse(body),
    );
  }

  @Post('exams/results/bulk')
  @RequirePermission(PermissionKeys.EXAMS_RESULTS_MANAGE)
  bulkResults(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.bulkRecordExamScores(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      BulkRecordExamScoresRequestSchema.parse(body),
    );
  }

  @Get('exams/score-entry')
  @RequirePermission(PermissionKeys.EXAMS_RESULTS_VIEW)
  scoreEntry(
    @CurrentStaff() actor: StaffActor,
    @Query('paperId') paperId?: string,
    @Query('classId') classId?: string,
    @Query('periodId') periodId?: string,
  ) {
    if (!paperId || !classId) {
      return { paper: null, scheme: null, students: [] };
    }
    return this.learning.scoreEntryRoster(getRequestTenant()!.tenantId, actor.grants, {
      paperId,
      classId,
      periodId,
    });
  }

  @Post('exams/results/submit')
  @RequirePermission(PermissionKeys.EXAMS_RESULTS_MANAGE)
  submitResults(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.submitExamResults(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      TransitionExamResultsRequestSchema.parse(body),
    );
  }

  @Post('exams/results/approve')
  @RequirePermission(PermissionKeys.EXAMS_RESULTS_APPROVE)
  approveResults(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.approveExamResults(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      TransitionExamResultsRequestSchema.parse(body),
    );
  }

  @Post('exams/results/reject')
  @RequirePermission(PermissionKeys.EXAMS_RESULTS_APPROVE)
  rejectResults(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.rejectExamResults(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      TransitionExamResultsRequestSchema.parse(body),
    );
  }

  @Get('exams/schemes')
  @RequirePermission(PermissionKeys.EXAMS_SCHEMES_VIEW)
  listSchemes(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.learning.listAssessmentSchemes(
      getRequestTenant()!.tenantId,
      actor.grants,
      branchId,
    );
  }

  @Post('exams/schemes')
  @RequirePermission(PermissionKeys.EXAMS_SCHEMES_MANAGE)
  upsertScheme(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.upsertAssessmentScheme(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      UpsertAssessmentSchemeRequestSchema.parse(body),
    );
  }

  @Get('cbt/sessions')
  @RequirePermission(PermissionKeys.CBT_SESSIONS_VIEW)
  listCbt(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
  ) {
    return this.learning.listCbtSessions(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('cbt/sessions')
  @RequirePermission(PermissionKeys.CBT_SESSIONS_MANAGE)
  createCbt(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.createCbtSession(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateCbtSessionRequestSchema.parse(body),
    );
  }

  @Post('cbt/attempts/start')
  @RequirePermission(PermissionKeys.CBT_ATTEMPT_TAKE)
  startAttempt(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.startCbtAttempt(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      StartCbtAttemptRequestSchema.parse(body),
    );
  }

  @Post('cbt/attempts/:attemptId/autosave')
  @RequirePermission(PermissionKeys.CBT_ATTEMPT_TAKE)
  autosaveAttempt(
    @CurrentStaff() actor: StaffActor,
    @Param('attemptId') attemptId: string,
    @Body() body: unknown,
  ) {
    const input = AutosaveCbtAttemptRequestSchema.parse(body);
    return this.learning.autosaveCbtAttempt(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      attemptId,
      input.answers,
    );
  }

  @Post('cbt/attempts/:attemptId/submit')
  @RequirePermission(PermissionKeys.CBT_ATTEMPT_TAKE)
  submitAttempt(
    @CurrentStaff() actor: StaffActor,
    @Param('attemptId') attemptId: string,
    @Body() body: unknown,
  ) {
    return this.learning.submitCbtAttempt(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      attemptId,
      SubmitCbtAttemptRequestSchema.parse(body),
    );
  }

  @Get('lms/courses')
  @RequirePermission(PermissionKeys.LMS_COURSES_VIEW)
  listCourses(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.learning.listCourses(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('lms/courses')
  @RequirePermission(PermissionKeys.LMS_COURSES_MANAGE)
  createCourse(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.createCourse(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateLmsCourseRequestSchema.parse(body),
    );
  }

  @Get('lms/assignments')
  @RequirePermission(PermissionKeys.LMS_COURSES_VIEW)
  listAssignments(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('courseId') courseId?: string,
  ) {
    return this.learning.listAssignments(getRequestTenant()!.tenantId, actor.grants, {
      branchId,
      courseId,
    });
  }

  @Post('lms/assignments')
  @RequirePermission(PermissionKeys.LMS_COURSES_MANAGE)
  createAssignment(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.createAssignment(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateLmsAssignmentRequestSchema.parse(body),
    );
  }

  @Get('exams/periods')
  @RequirePermission(PermissionKeys.EXAMS_REPORT_CARDS_VIEW)
  listPeriods(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.learning.listResultPeriods(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('exams/periods')
  @RequirePermission(PermissionKeys.EXAMS_REPORT_CARDS_MANAGE)
  createPeriod(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.createResultPeriod(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      CreateExamResultPeriodRequestSchema.parse(body),
    );
  }

  @Post('exams/weightings')
  @RequirePermission(PermissionKeys.EXAMS_REPORT_CARDS_MANAGE)
  upsertWeighting(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.upsertPaperWeighting(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      UpsertExamPaperWeightingRequestSchema.parse(body),
    );
  }

  @Post('exams/report-cards/generate')
  @RequirePermission(PermissionKeys.EXAMS_REPORT_CARDS_MANAGE)
  generateCards(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.generateReportCards(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      GenerateReportCardsRequestSchema.parse(body),
    );
  }

  @Get('exams/report-cards')
  @RequirePermission(PermissionKeys.EXAMS_REPORT_CARDS_VIEW)
  listCards(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('periodId') periodId?: string,
    @Query('studentId') studentId?: string,
  ) {
    return this.learning.listReportCards(getRequestTenant()!.tenantId, actor.grants, {
      branchId,
      periodId,
      studentId,
    });
  }

  @Post('exams/report-cards/approve')
  @RequirePermission(PermissionKeys.EXAMS_RESULTS_APPROVE)
  approveCards(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.approveReportCards(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      ApproveReportCardsRequestSchema.parse(body),
    );
  }

  @Get('lms/submissions')
  @RequirePermission(PermissionKeys.LMS_SUBMISSIONS_VIEW)
  listSubmissions(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('assignmentId') assignmentId?: string,
  ) {
    return this.learning.listLmsSubmissions(getRequestTenant()!.tenantId, actor.grants, {
      branchId,
      assignmentId,
    });
  }

  @Post('lms/submissions')
  @RequirePermission(PermissionKeys.LMS_COURSES_MANAGE)
  staffSubmit(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.learning.submitLmsAssignment(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      SubmitLmsAssignmentRequestSchema.parse(body),
    );
  }

  @Post('lms/submissions/:id/grade')
  @RequirePermission(PermissionKeys.LMS_SUBMISSIONS_MANAGE)
  gradeSubmission(
    @CurrentStaff() actor: StaffActor,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.learning.gradeLmsSubmission(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      id,
      GradeLmsSubmissionRequestSchema.parse(body),
    );
  }
}
