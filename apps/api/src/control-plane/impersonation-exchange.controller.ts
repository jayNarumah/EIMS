import { Body, Controller, Post } from '@nestjs/common';
import { z } from 'zod';
import { ImpersonationService } from './impersonation.service';

/**
 * Public one-time exchange for support impersonation (SEC-B13).
 * The staff access token is never placed in a browser URL.
 */
@Controller('platform/impersonation')
export class ImpersonationExchangeController {
  constructor(private readonly impersonation: ImpersonationService) {}

  @Post('exchange')
  exchange(@Body() body: unknown) {
    const parsed = z.object({ code: z.string().min(16).max(128) }).parse(body);
    return this.impersonation.exchange(parsed.code);
  }
}
