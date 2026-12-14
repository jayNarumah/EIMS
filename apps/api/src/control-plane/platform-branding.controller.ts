import { Controller, Get, Query } from '@nestjs/common';
import { PlatformBrandingService } from './platform-branding.service';

@Controller('platform/public')
export class PlatformBrandingController {
  constructor(private readonly branding: PlatformBrandingService) {}

  /** GEO-06: optional ?jurisdiction=NG-ZA scopes labels/login lists to one tree. */
  @Get('branding')
  get(@Query('jurisdiction') jurisdiction?: string) {
    return this.branding.getPublicBranding(jurisdiction);
  }
}

@Controller('platform/branding')
export class PlatformBrandingAuthController {
  constructor(private readonly branding: PlatformBrandingService) {}

  @Get()
  get(@Query('jurisdiction') jurisdiction?: string) {
    return this.branding.getPublicBranding(jurisdiction);
  }
}
