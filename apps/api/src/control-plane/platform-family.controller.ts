import { Body, Controller, Get, Headers, Post } from '@nestjs/common';
import { PlatformFamilyService } from './platform-family.service';

/**
 * FAM-04 / INV-01: multi-school parent identity on the platform control plane.
 * Operational child data remains in each tenant DB; login to school family portals stays host-scoped.
 */
@Controller('platform/family')
export class PlatformFamilyController {
  constructor(private readonly family: PlatformFamilyService) {}

  @Post('identities/register')
  register(@Body() body: unknown) {
    return this.family.register(body);
  }

  @Post('identities/login')
  login(@Body() body: unknown) {
    return this.family.login(body);
  }

  @Post('identities/link')
  link(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    return this.family.linkTenant(authorization, body);
  }

  @Get('identities/me/schools')
  schools(@Headers('authorization') authorization: string | undefined) {
    return this.family.listLinkedSchools(authorization);
  }
}
