import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  CreateCbtSessionRequestSchema,
  CreateExamPaperRequestSchema,
  CreateHifzRecordRequestSchema,
  AutosaveCbtAttemptRequestSchema,
  CreateLmsAssignmentRequestSchema,
  CreateLmsCourseRequestSchema,
  PublishExamPaperRequestSchema,
  RecordExamResultRequestSchema,
  StartCbtAttemptRequestSchema,
  SubmitCbtAttemptRequestSchema,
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
}
