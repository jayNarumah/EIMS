import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { ReportQuerySchema } from '@plentywise/contracts';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import type { PlatformActor } from '../auth/request-user';
import { ReportingService } from './reporting.service';

@Controller('platform/reports')
@UseGuards(AuthGuard, PermissionsGuard)
export class PlatformReportingController {
  constructor(private readonly reporting: ReportingService) {}

  @Get('catalog')
  @RequirePermission(PermissionKeys.PLATFORM_REPORTS_VIEW)
  catalog(@CurrentUser() actor: PlatformActor) {
    return this.reporting.authorizedPlatformCatalog(actor.grants, 'landlord');
  }

  @Get('oversight/government/catalog')
  @RequirePermission(PermissionKeys.OVERSIGHT_REPORTS_VIEW)
  governmentCatalog(@CurrentUser() actor: PlatformActor) {
    return this.reporting.authorizedPlatformCatalog(actor.grants, 'government');
  }

  @Get('oversight/ngo/catalog')
  @RequirePermission(PermissionKeys.OVERSIGHT_REPORTS_VIEW)
  ngoCatalog(@CurrentUser() actor: PlatformActor) {
    return this.reporting.authorizedPlatformCatalog(actor.grants, 'ngo');
  }

  @Get('oversight/government/dashboard')
  @RequirePermission(PermissionKeys.OVERSIGHT_REPORTS_VIEW)
  async governmentDashboard(
    @CurrentUser() actor: PlatformActor,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    return this.dashboardResponse(actor, 'government', { from, to, format }, res);
  }

  @Get('oversight/ngo/dashboard')
  @RequirePermission(PermissionKeys.OVERSIGHT_REPORTS_VIEW)
  async ngoDashboard(
    @CurrentUser() actor: PlatformActor,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    return this.dashboardResponse(actor, 'ngo', { from, to, format }, res);
  }

  @Get('oversight/government/:reportKey')
  @RequirePermission(PermissionKeys.OVERSIGHT_REPORTS_VIEW)
  async runGovernment(
    @CurrentUser() actor: PlatformActor,
    @Param('reportKey') reportKey: string,
    @Query() queryParams: Record<string, string | undefined>,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.runOversight(actor, reportKey, queryParams, res, 'government');
  }

  @Get('oversight/ngo/:reportKey')
  @RequirePermission(PermissionKeys.OVERSIGHT_REPORTS_VIEW)
  async runNgo(
    @CurrentUser() actor: PlatformActor,
    @Param('reportKey') reportKey: string,
    @Query() queryParams: Record<string, string | undefined>,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.runOversight(actor, reportKey, queryParams, res, 'ngo');
  }

  @Get(':reportKey')
  @RequirePermission(PermissionKeys.PLATFORM_REPORTS_VIEW)
  async run(
    @CurrentUser() actor: PlatformActor,
    @Param('reportKey') reportKey: string,
    @Query() queryParams: Record<string, string | undefined>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const query = ReportQuerySchema.parse({
      from: queryParams['from'],
      to: queryParams['to'],
      compareFrom: queryParams['compareFrom'],
      compareTo: queryParams['compareTo'],
      groupBy: queryParams['groupBy'],
      drilldownKey: queryParams['drilldownKey'],
      format: queryParams['format'] ?? 'json',
    });
    const result = await this.reporting.runLandlordReport(actor.grants, reportKey, query);
    if ('body' in result && 'contentType' in result) {
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      return new StreamableFile(Buffer.from(result.body, 'utf8'));
    }
    return result;
  }

  private async dashboardResponse(
    actor: PlatformActor,
    orgType: 'government' | 'ngo',
    query: { from?: string; to?: string; format?: string },
    res?: Response,
  ) {
    const format = query.format === 'csv' ? 'csv' : 'json';
    const result = await this.reporting.oversightDashboard(actor.grants, orgType, actor.id, {
      from: query.from,
      to: query.to,
      format,
    });
    if (res && result && typeof result === 'object' && 'body' in result && 'contentType' in result) {
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      return new StreamableFile(Buffer.from(result.body, 'utf8'));
    }
    return result;
  }

  private async runOversight(
    actor: PlatformActor,
    reportKey: string,
    queryParams: Record<string, string | undefined>,
    res: Response,
    orgType: 'government' | 'ngo',
  ) {
    const query = ReportQuerySchema.parse({
      from: queryParams['from'],
      to: queryParams['to'],
      compareFrom: queryParams['compareFrom'],
      compareTo: queryParams['compareTo'],
      groupBy: queryParams['groupBy'],
      drilldownKey: queryParams['drilldownKey'],
      jurisdictionCode: queryParams['jurisdictionCode'],
      schoolType: queryParams['schoolType'],
      metrics: queryParams['metrics'],
      seriesMetric: queryParams['seriesMetric'],
      format: queryParams['format'] ?? 'json',
    });
    const result = await this.reporting.runOversightReport(
      actor.grants,
      reportKey,
      query,
      orgType,
      actor.id,
    );
    if ('body' in result && 'contentType' in result) {
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      return new StreamableFile(Buffer.from(result.body, 'utf8'));
    }
    return result;
  }
}
