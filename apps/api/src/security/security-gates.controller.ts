import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { DomainGatesService } from './domain-gates.service';

/**
 * Explicit deny endpoints so scanners and clients cannot assume exam/offline/payout surfaces exist.
 */
@Controller('tenant/security')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class SecurityGatesController {
  constructor(private readonly gates: DomainGatesService) {}

  @Get('islamiyyah/status')
  @RequirePermission(PermissionKeys.SETTINGS_VALUES_VIEW)
  async islamiyyahStatus(@CurrentStaff() _actor: StaffActor) {
    await this.gates.assertIslamiyyahEnabled(getRequestTenant()!.tenantId);
    return { enabled: true };
  }

  @Post('exams/session')
  @RequirePermission(PermissionKeys.REPORTS_RUN)
  startExam() {
    return this.gates.denyExamApis();
  }

  @Post('offline/sync')
  @RequirePermission(PermissionKeys.REPORTS_RUN)
  offlineSync() {
    return this.gates.denyOfflineSync();
  }

  @Post('payroll/payouts')
  @RequirePermission(PermissionKeys.PAYROLL_RUNS_MANAGE)
  payout() {
    return this.gates.denyUnbackedPayout();
  }
}
