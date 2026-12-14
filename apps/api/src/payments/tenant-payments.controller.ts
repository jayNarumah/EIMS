import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import {
  ExecutePayrollPayoutRequestSchema,
  InitiateFeeCheckoutRequestSchema,
  VerifyFeeCheckoutRequestSchema,
} from '@plentywise/contracts';
import { RequireAnyPermission, RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { PaymentsService } from './payments.service';

@Controller('tenant/payments')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('config')
  @RequireAnyPermission(
    PermissionKeys.FEES_CHECKOUT_INITIATE,
    PermissionKeys.FEES_CHECKOUT_VERIFY,
  )
  config() {
    return this.payments.publicConfig();
  }

  @Post('fees/checkout')
  @RequirePermission(PermissionKeys.FEES_CHECKOUT_INITIATE)
  checkout(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.payments.initiateFeeCheckout(
      getRequestTenant()!.tenantId,
      { staffId: actor.id },
      actor.grants,
      InitiateFeeCheckoutRequestSchema.parse(body),
    );
  }

  @Post('fees/verify')
  @RequireAnyPermission(
    PermissionKeys.FEES_CHECKOUT_VERIFY,
    PermissionKeys.FEES_CHECKOUT_INITIATE,
  )
  verify(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.payments.verifyFeeCheckout(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      VerifyFeeCheckoutRequestSchema.parse(body),
    );
  }

  @Post('payroll/payouts')
  @RequirePermission(PermissionKeys.PAYROLL_PAYOUTS_EXECUTE)
  payout(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    return this.payments.executePayrollPayouts(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      ExecutePayrollPayoutRequestSchema.parse(body),
    );
  }
}
