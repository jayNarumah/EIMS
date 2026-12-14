import { Controller, Get } from '@nestjs/common';
import { PlatformBrandingService } from './platform-branding.service';

@Controller('platform/public')
export class PlatformBrandingController {
  constructor(private readonly branding: PlatformBrandingService) {}

  @Get('branding')
  get() {
    return this.branding.getPublicBranding();
  }
}

@Controller('platform/branding')
export class PlatformBrandingAuthController {
  constructor(private readonly branding: PlatformBrandingService) {}

  @Get()
  get() {
    return this.branding.getPublicBranding();
  }
}
