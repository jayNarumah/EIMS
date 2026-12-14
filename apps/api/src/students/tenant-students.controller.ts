import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  AdmissionTransitionRequestSchema,
  CreateAdmissionRequestSchema,
  CreateEnrollmentRequestSchema,
  CreateStudentRequestSchema,
  ReviewFamilyAdmissionRequestSchema,
  TransferStudentRequestSchema,
  UpdateStudentRequestSchema,
} from '@plentywise/contracts';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { StudentsService } from './students.service';

@Controller('tenant')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantStudentsController {
  constructor(private readonly students: StudentsService) {}

  @Get('students')
  @RequirePermission(PermissionKeys.STUDENTS_RECORDS_VIEW)
  listStudents(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
  ) {
    return this.students.listStudents(getRequestTenant()!.tenantId, actor.grants, {
      branchId,
      status,
    });
  }

  @Post('students')
  @RequirePermission(PermissionKeys.STUDENTS_RECORDS_MANAGE)
  createStudent(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreateStudentRequestSchema.parse(body);
    return this.students.createStudent(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Put('students/:studentId')
  @RequirePermission(PermissionKeys.STUDENTS_RECORDS_MANAGE)
  updateStudent(
    @CurrentStaff() actor: StaffActor,
    @Param('studentId') studentId: string,
    @Body() body: unknown,
  ) {
    const input = UpdateStudentRequestSchema.parse(body);
    return this.students.updateStudent(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      studentId,
      input,
    );
  }

  @Get('students/:studentId')
  @RequirePermission(PermissionKeys.STUDENTS_RECORDS_VIEW)
  getStudent(@CurrentStaff() actor: StaffActor, @Param('studentId') studentId: string) {
    return this.students.getStudent(getRequestTenant()!.tenantId, actor.grants, studentId);
  }

  @Get('students/:studentId/enrollments')
  @RequirePermission(PermissionKeys.STUDENTS_RECORDS_VIEW)
  listEnrollments(@CurrentStaff() actor: StaffActor, @Param('studentId') studentId: string) {
    return this.students.listEnrollments(getRequestTenant()!.tenantId, actor.grants, studentId);
  }

  @Get('students/:studentId/transfers')
  @RequirePermission(PermissionKeys.STUDENTS_RECORDS_VIEW)
  listTransfers(@CurrentStaff() actor: StaffActor, @Param('studentId') studentId: string) {
    return this.students.listTransfers(getRequestTenant()!.tenantId, actor.grants, studentId);
  }

  @Post('students/:studentId/transfers')
  @RequirePermission(PermissionKeys.STUDENTS_RECORDS_MANAGE)
  transfer(
    @CurrentStaff() actor: StaffActor,
    @Param('studentId') studentId: string,
    @Body() body: unknown,
  ) {
    return this.students.transferStudent(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      studentId,
      TransferStudentRequestSchema.parse(body),
    );
  }

  @Post('students/:studentId/enrollments')
  @RequirePermission(PermissionKeys.STUDENTS_RECORDS_MANAGE)
  enroll(
    @CurrentStaff() actor: StaffActor,
    @Param('studentId') studentId: string,
    @Body() body: unknown,
  ) {
    const input = CreateEnrollmentRequestSchema.parse(body);
    return this.students.enrollStudent(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      studentId,
      input,
    );
  }

  @Get('admissions')
  @RequirePermission(PermissionKeys.STUDENTS_ADMISSIONS_VIEW)
  listAdmissions(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
  ) {
    return this.students.listAdmissions(getRequestTenant()!.tenantId, actor.grants, {
      branchId,
      status,
    });
  }

  @Post('admissions')
  @RequirePermission(PermissionKeys.STUDENTS_ADMISSIONS_MANAGE)
  createAdmission(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreateAdmissionRequestSchema.parse(body);
    return this.students.createAdmission(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Get('family/admissions')
  @RequirePermission(PermissionKeys.STUDENTS_ADMISSIONS_FAMILY_REVIEW)
  listFamilyAdmissions(
    @CurrentStaff() actor: StaffActor,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
  ) {
    return this.students.listFamilyAdmissionApplications(getRequestTenant()!.tenantId, actor.grants, {
      branchId,
      status,
    });
  }

  @Post('family/admissions/:applicationId/review')
  @RequirePermission(PermissionKeys.STUDENTS_ADMISSIONS_FAMILY_REVIEW)
  reviewFamilyAdmission(
    @CurrentStaff() actor: StaffActor,
    @Param('applicationId') applicationId: string,
    @Body() body: unknown,
  ) {
    return this.students.reviewFamilyAdmissionApplication(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      applicationId,
      ReviewFamilyAdmissionRequestSchema.parse(body),
    );
  }

  @Post('admissions/:admissionId/transition')
  @RequirePermission(PermissionKeys.STUDENTS_ADMISSIONS_MANAGE)
  transition(
    @CurrentStaff() actor: StaffActor,
    @Param('admissionId') admissionId: string,
    @Body() body: unknown,
  ) {
    const input = AdmissionTransitionRequestSchema.parse(body);
    return this.students.transitionAdmission(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      admissionId,
      input,
    );
  }

  @Get('reports/students')
  @RequirePermission(PermissionKeys.STUDENTS_REPORTS_EXPORT)
  studentReport(@CurrentStaff() actor: StaffActor) {
    return this.students.studentReport(getRequestTenant()!.tenantId, actor.grants);
  }
}
