import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import {
  InitiateFeeCheckoutRequestSchema,
  InitiateGroupFeeCheckoutRequestSchema,
  VerifyFeeCheckoutRequestSchema,
} from '@plentywise/contracts';
import type { Request } from 'express';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { FamilyAuthGuard, getFamilyActor } from '../family/family-auth.guard';
import { PaymentsService } from './payments.service';

@Controller('family/payments')
@UseGuards(FamilyAuthGuard)
export class FamilyPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('fees/checkout')
  checkout(@Req() req: Request & Record<string, unknown>, @Body() body: unknown) {
    const actor = getFamilyActor(req);
    return this.payments.initiateFeeCheckout(
      getRequestTenant()!.tenantId,
      { familyUserId: actor.id },
      null,
      InitiateFeeCheckoutRequestSchema.parse(body),
    );
  }

  @Post('fees/group-checkout')
  groupCheckout(@Req() req: Request & Record<string, unknown>, @Body() body: unknown) {
    const actor = getFamilyActor(req);
    return this.payments.initiateGroupFeeCheckout(
      getRequestTenant()!.tenantId,
      { familyUserId: actor.id },
      null,
      InitiateGroupFeeCheckoutRequestSchema.parse(body),
    );
  }

  @Post('fees/verify')
  verify(@Req() req: Request & Record<string, unknown>, @Body() body: unknown) {
    const actor = getFamilyActor(req);
    return this.payments.verifyFeeCheckout(
      getRequestTenant()!.tenantId,
      actor.id,
      null,
      VerifyFeeCheckoutRequestSchema.parse(body),
      { familyUserId: actor.id, source: 'api' },
    );
  }
}
