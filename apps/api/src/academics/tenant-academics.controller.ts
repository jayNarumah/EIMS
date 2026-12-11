import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  CreateAcademicClassGroupRequestSchema,
  CreateAcademicClassRequestSchema,
  CreateAcademicSectionRequestSchema,
  CreateAcademicSessionRequestSchema,
  CreateAcademicSubjectRequestSchema,
  CreateAcademicTermRequestSchema,
  PromoteSessionEnrollmentsRequestSchema,
  UpdateAcademicClassGroupSuccessorRequestSchema,
  UpdateAcademicSessionSuccessorRequestSchema,
} from '@plentywise/contracts';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { AcademicService } from './academic.service';

@Controller('tenant/academics')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantAcademicsController {
  constructor(private readonly academics: AcademicService) {}

  @Get('sessions')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_VIEW)
  listSessions() {
    return this.academics.listSessions(getRequestTenant()!.tenantId);
  }

  @Post('sessions')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_MANAGE)
  createSession(@Body() body: unknown) {
    const input = CreateAcademicSessionRequestSchema.parse(body);
    return this.academics.createSession(getRequestTenant()!.tenantId, input);
  }

  @Put('sessions/:id/successor')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_MANAGE)
  updateSessionSuccessor(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const input = UpdateAcademicSessionSuccessorRequestSchema.parse(body);
    return this.academics.updateSessionSuccessor(getRequestTenant()!.tenantId, id, input);
  }

  @Post('sessions/:id/promote')
  @RequirePermission(PermissionKeys.ACADEMICS_PROMOTION_MANAGE)
  promoteSession(
    @CurrentStaff() actor: StaffActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const input = PromoteSessionEnrollmentsRequestSchema.parse(body);
    return this.academics.promoteSessionEnrollments(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      id,
      input,
    );
  }

  @Get('terms')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_VIEW)
  listTerms(@Query('sessionId') sessionId?: string) {
    return this.academics.listTerms(getRequestTenant()!.tenantId, sessionId);
  }

  @Post('terms')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_MANAGE)
  createTerm(@Body() body: unknown) {
    const input = CreateAcademicTermRequestSchema.parse(body);
    return this.academics.createTerm(getRequestTenant()!.tenantId, input);
  }

  @Get('sections')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_VIEW)
  listSections() {
    return this.academics.listSections(getRequestTenant()!.tenantId);
  }

  @Post('sections')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_MANAGE)
  createSection(@Body() body: unknown) {
    const input = CreateAcademicSectionRequestSchema.parse(body);
    return this.academics.createSection(getRequestTenant()!.tenantId, input);
  }

  @Get('class-groups')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_VIEW)
  listClassGroups(@Query('sectionId') sectionId?: string) {
    return this.academics.listClassGroups(getRequestTenant()!.tenantId, sectionId);
  }

  @Post('class-groups')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_MANAGE)
  createClassGroup(@Body() body: unknown) {
    const input = CreateAcademicClassGroupRequestSchema.parse(body);
    return this.academics.createClassGroup(getRequestTenant()!.tenantId, input);
  }

  @Put('class-groups/:id/successor')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_MANAGE)
  updateClassGroupSuccessor(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const input = UpdateAcademicClassGroupSuccessorRequestSchema.parse(body);
    return this.academics.updateClassGroupSuccessor(getRequestTenant()!.tenantId, id, input);
  }

  @Get('subjects')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_VIEW)
  listSubjects() {
    return this.academics.listSubjects(getRequestTenant()!.tenantId);
  }

  @Post('subjects')
  @RequirePermission(PermissionKeys.ACADEMICS_STRUCTURE_MANAGE)
  createSubject(@Body() body: unknown) {
    const input = CreateAcademicSubjectRequestSchema.parse(body);
    return this.academics.createSubject(getRequestTenant()!.tenantId, input);
  }

  @Get('classes')
  @RequirePermission(PermissionKeys.ACADEMICS_CLASSES_VIEW)
  listClasses(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('sessionId') sessionId?: string,
  ) {
    return this.academics.listClasses(getRequestTenant()!.tenantId, actor.grants, {
      branchId,
      sessionId,
    });
  }

  @Post('classes')
  @RequirePermission(PermissionKeys.ACADEMICS_CLASSES_MANAGE)
  createClass(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreateAcademicClassRequestSchema.parse(body);
    return this.academics.createClass(getRequestTenant()!.tenantId, actor.grants, input);
  }
}
