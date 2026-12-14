import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  AutosaveCbtAttemptRequestSchema,
  FamilyLoginRequestSchema,
  GrantFamilyAccessRequestSchema,
  PublishFamilyNoticeRequestSchema,
  StartCbtAttemptRequestSchema,
  SubmitCbtAttemptRequestSchema,
  SubmitFamilyAdmissionRequestSchema,
  SubmitLmsAssignmentRequestSchema,
} from '@plentywise/contracts';
import type { Request } from 'express';
import { RequirePermission } from '../auth/permissions.decorator';
import { LearningService } from '../learning/learning.service';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { FamilyAuthGuard, getFamilyActor } from './family-auth.guard';
import { FamilyAuthService } from './family-auth.service';
import { FamilyService } from './family.service';

@Controller()
export class FamilyController {
  constructor(
    private readonly familyAuth: FamilyAuthService,
    private readonly family: FamilyService,
    private readonly learning: LearningService,
  ) {}

  @Post('family/auth/login')
  login(@Req() req: Request, @Body() body: unknown) {
    const tenant = getRequestTenant()!;
    const input = FamilyLoginRequestSchema.parse(body);
    return this.familyAuth.login(tenant.tenantId, input, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('family/auth/logout')
  @UseGuards(FamilyAuthGuard)
  async logout(@Req() req: Request) {
    const tenant = getRequestTenant()!;
    const header = req.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : null;
    await this.familyAuth.logout(tenant.tenantId, token);
    return { ok: true };
  }

  @Get('family/auth/me')
  @UseGuards(FamilyAuthGuard)
  me(@Req() req: Request & Record<string, unknown>) {
    return this.familyAuth.me(getFamilyActor(req));
  }

  @Get('family/children')
  @UseGuards(FamilyAuthGuard)
  children(@Req() req: Request & Record<string, unknown>) {
    const actor = getFamilyActor(req);
    return this.family.listChildren(getRequestTenant()!.tenantId, actor.id);
  }

  @Get('family/children/:studentId/fees')
  @UseGuards(FamilyAuthGuard)
  childFees(@Req() req: Request & Record<string, unknown>, @Param('studentId') studentId: string) {
    const actor = getFamilyActor(req);
    return this.family.listChildFees(getRequestTenant()!.tenantId, actor.id, studentId);
  }

  @Get('family/fees/open')
  @UseGuards(FamilyAuthGuard)
  openFees(@Req() req: Request & Record<string, unknown>) {
    const actor = getFamilyActor(req);
    return this.family.listOpenFamilyFees(getRequestTenant()!.tenantId, actor.id);
  }

  @Get('family/children/:studentId/attendance')
  @UseGuards(FamilyAuthGuard)
  childAttendance(
    @Req() req: Request & Record<string, unknown>,
    @Param('studentId') studentId: string,
  ) {
    const actor = getFamilyActor(req);
    return this.family.listChildAttendance(getRequestTenant()!.tenantId, actor.id, studentId);
  }

  @Get('family/children/:studentId/transport')
  @UseGuards(FamilyAuthGuard)
  childTransport(
    @Req() req: Request & Record<string, unknown>,
    @Param('studentId') studentId: string,
  ) {
    const actor = getFamilyActor(req);
    return this.family.getChildTransport(getRequestTenant()!.tenantId, actor.id, studentId);
  }

  @Get('family/notices')
  @UseGuards(FamilyAuthGuard)
  notices(@Req() req: Request & Record<string, unknown>) {
    const actor = getFamilyActor(req);
    return this.family.listNotices(getRequestTenant()!.tenantId, actor.id);
  }

  @Get('family/admission-branches')
  @UseGuards(FamilyAuthGuard)
  admissionBranches() {
    return this.family.listAdmissionBranches(getRequestTenant()!.tenantId);
  }

  @Get('family/admissions')
  @UseGuards(FamilyAuthGuard)
  myAdmissions(@Req() req: Request & Record<string, unknown>) {
    const actor = getFamilyActor(req);
    return this.family.listMyAdmissionApplications(getRequestTenant()!.tenantId, actor.id);
  }

  @Post('family/admissions')
  @UseGuards(FamilyAuthGuard)
  submitAdmission(@Req() req: Request & Record<string, unknown>, @Body() body: unknown) {
    const actor = getFamilyActor(req);
    const input = SubmitFamilyAdmissionRequestSchema.parse(body);
    return this.family.submitAdmissionApplication(
      getRequestTenant()!.tenantId,
      actor.id,
      input,
    );
  }

  @Get('family/children/:studentId/exams')
  @UseGuards(FamilyAuthGuard)
  childExams(
    @Req() req: Request & Record<string, unknown>,
    @Param('studentId') studentId: string,
  ) {
    const actor = getFamilyActor(req);
    return this.family.listChildExamResults(
      getRequestTenant()!.tenantId,
      actor.id,
      studentId,
    );
  }

  @Get('family/children/:studentId/hifz')
  @UseGuards(FamilyAuthGuard)
  childHifz(
    @Req() req: Request & Record<string, unknown>,
    @Param('studentId') studentId: string,
  ) {
    const actor = getFamilyActor(req);
    return this.learning.listFamilyHifz(getRequestTenant()!.tenantId, actor.id, studentId);
  }

  @Get('family/children/:studentId/report-cards')
  @UseGuards(FamilyAuthGuard)
  childReportCards(
    @Req() req: Request & Record<string, unknown>,
    @Param('studentId') studentId: string,
  ) {
    const actor = getFamilyActor(req);
    return this.learning.listFamilyReportCards(
      getRequestTenant()!.tenantId,
      actor.id,
      studentId,
    );
  }

  @Get('family/children/:studentId/assignments')
  @UseGuards(FamilyAuthGuard)
  childAssignments(
    @Req() req: Request & Record<string, unknown>,
    @Param('studentId') studentId: string,
  ) {
    const actor = getFamilyActor(req);
    return this.learning.listFamilyAssignments(
      getRequestTenant()!.tenantId,
      actor.id,
      studentId,
    );
  }

  @Post('family/lms/submissions')
  @UseGuards(FamilyAuthGuard)
  submitAssignment(@Req() req: Request & Record<string, unknown>, @Body() body: unknown) {
    const actor = getFamilyActor(req);
    return this.learning.submitLmsAssignment(
      getRequestTenant()!.tenantId,
      actor.id,
      null,
      SubmitLmsAssignmentRequestSchema.parse(body),
      { familyUserId: actor.id },
    );
  }

  @Get('family/children/:studentId/cbt/sessions')
  @UseGuards(FamilyAuthGuard)
  childCbtSessions(
    @Req() req: Request & Record<string, unknown>,
    @Param('studentId') studentId: string,
  ) {
    const actor = getFamilyActor(req);
    return this.learning.listOpenCbtSessionsForStudent(
      getRequestTenant()!.tenantId,
      actor.id,
      studentId,
    );
  }

  @Post('family/cbt/attempts/start')
  @UseGuards(FamilyAuthGuard)
  startCbt(@Req() req: Request & Record<string, unknown>, @Body() body: unknown) {
    const actor = getFamilyActor(req);
    return this.learning.startCbtAttemptForFamily(
      getRequestTenant()!.tenantId,
      actor.id,
      StartCbtAttemptRequestSchema.parse(body),
    );
  }

  @Post('family/cbt/attempts/:attemptId/autosave')
  @UseGuards(FamilyAuthGuard)
  autosaveCbt(
    @Req() req: Request & Record<string, unknown>,
    @Param('attemptId') attemptId: string,
    @Body() body: unknown,
  ) {
    const actor = getFamilyActor(req);
    const input = AutosaveCbtAttemptRequestSchema.parse(body);
    return this.learning.autosaveCbtAttemptForFamily(
      getRequestTenant()!.tenantId,
      actor.id,
      attemptId,
      input.answers,
    );
  }

  @Post('family/cbt/attempts/:attemptId/submit')
  @UseGuards(FamilyAuthGuard)
  submitCbt(
    @Req() req: Request & Record<string, unknown>,
    @Param('attemptId') attemptId: string,
    @Body() body: unknown,
  ) {
    const actor = getFamilyActor(req);
    return this.learning.submitCbtAttemptForFamily(
      getRequestTenant()!.tenantId,
      actor.id,
      attemptId,
      SubmitCbtAttemptRequestSchema.parse(body),
    );
  }

  @Post('tenant/family/access')
  @UseGuards(StaffAuthGuard, StaffPermissionsGuard)
  @RequirePermission(PermissionKeys.FAMILY_ACCESS_GRANT)
  grant(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = GrantFamilyAccessRequestSchema.parse(body);
    return this.family.grantAccess(getRequestTenant()!.tenantId, actor.id, actor.grants, input);
  }

  @Post('tenant/family/notices')
  @UseGuards(StaffAuthGuard, StaffPermissionsGuard)
  @RequirePermission(PermissionKeys.FAMILY_NOTICES_PUBLISH)
  publishNotice(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.family.publishNotice(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      PublishFamilyNoticeRequestSchema.parse(body),
    );
  }
}
