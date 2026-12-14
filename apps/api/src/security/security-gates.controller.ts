import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { RequirePermission } from '../auth/permissions.decorator';
import { EntitlementService } from '../entitlements/entitlement.service';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { DomainGatesService } from './domain-gates.service';

/**
 * Optional-module gates. Live payroll payouts are at POST /tenant/payments/payroll/payouts.
 * This legacy path remains a hard deny when called without a configured provider run.
 */
@Controller('tenant/security')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class SecurityGatesController {
  constructor(
    private readonly gates: DomainGatesService,
    private readonly entitlements: EntitlementService,
  ) {}

  @Get('profile')
  async institutionProfile(@CurrentStaff() _actor: StaffActor) {
    return this.entitlements.resolve(getRequestTenant()!.tenantId);
  }

  @Get('islamiyyah/status')
  @RequirePermission(PermissionKeys.SETTINGS_VALUES_VIEW)
  async islamiyyahStatus(@CurrentStaff() _actor: StaffActor) {
    await this.gates.assertIslamiyyahEnabled(getRequestTenant()!.tenantId);
    return { enabled: true };
  }

  @Post('payroll/payouts')
  @RequirePermission(PermissionKeys.PAYROLL_RUNS_MANAGE)
  payout() {
    return this.gates.denyUnbackedPayout();
  }
}
