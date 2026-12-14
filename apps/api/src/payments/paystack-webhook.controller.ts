import { BadRequestException, Controller, Headers, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { PaystackWebhookService } from './paystack-webhook.service';

@Controller('webhooks')
export class PaystackWebhookController {
  constructor(private readonly webhooks: PaystackWebhookService) {}

  @Post('paystack')
  handle(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-paystack-signature') signature?: string,
  ) {
    const rawBody = req.rawBody;
    if (!rawBody || !Buffer.isBuffer(rawBody)) {
      throw new BadRequestException('Raw request body unavailable for Paystack signature verification');
    }
    return this.webhooks.handle(rawBody, signature);
  }
}
