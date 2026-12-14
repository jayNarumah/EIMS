import { Module, forwardRef } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { SettingsModule } from '../settings/settings.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { EntitlementService } from './entitlement.service';
import { PolicyPackService } from './policy-pack.service';

@Module({
  imports: [DatabaseModule, forwardRef(() => TenancyModule), SettingsModule],
  providers: [EntitlementService, PolicyPackService],
  exports: [EntitlementService, PolicyPackService],
})
export class EntitlementsModule {}
