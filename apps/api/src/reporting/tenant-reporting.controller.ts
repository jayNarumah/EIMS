import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { CreateReportScheduleRequestSchema, ReportQuerySchema } from '@plentywise/contracts';
import type { Response } from 'express';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { ReportingService } from './reporting.service';

@Controller('tenant/reports')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantReportingController {
  constructor(private readonly reporting: ReportingService) {}

  @Get('catalog')
  @RequirePermission(PermissionKeys.REPORTS_CATALOG_VIEW)
  catalog(@CurrentStaff() actor: StaffActor) {
    return this.reporting.authorizedSchoolCatalog(getRequestTenant()!.tenantId, actor.grants);
  }

  @Get('schedules')
  @RequirePermission(PermissionKeys.REPORTS_CATALOG_VIEW)
  schedules(@CurrentStaff() actor: StaffActor) {
    return this.reporting.listSchedules(getRequestTenant()!.tenantId, actor.grants);
  }

  @Post('schedules')
  @RequirePermission(PermissionKeys.REPORTS_SCHEDULE_MANAGE)
  createSchedule(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreateReportScheduleRequestSchema.parse(body);
    return this.reporting.createSchedule(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Get(':reportKey')
  @RequirePermission(PermissionKeys.REPORTS_CATALOG_VIEW)
  async run(
    @CurrentStaff() actor: StaffActor,
    @Param('reportKey') reportKey: string,
    @Query() queryParams: Record<string, string | undefined>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const query = ReportQuerySchema.parse({
      branchId: queryParams['branchId'],
      from: queryParams['from'],
      to: queryParams['to'],
      compareFrom: queryParams['compareFrom'],
      compareTo: queryParams['compareTo'],
      groupBy: queryParams['groupBy'],
      drilldownKey: queryParams['drilldownKey'],
      format: queryParams['format'] ?? 'json',
    });
    const result = await this.reporting.runSchoolReport(
      getRequestTenant()!.tenantId,
      actor.grants,
      reportKey,
      query,
      actor.id,
    );
    if ('body' in result && 'contentType' in result) {
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      const body = result.body;
      return new StreamableFile(Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8'));
    }
    return result;
  }
}
