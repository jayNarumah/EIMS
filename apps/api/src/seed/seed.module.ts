import { Module } from '@nestjs/common';
import { ControlPlaneModule } from '../control-plane/control-plane.module';
import { DatabaseModule } from '../database/database.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { DevDemoSeedService } from './dev-demo-seed.service';

@Module({
  imports: [DatabaseModule, ControlPlaneModule, TenancyModule],
  providers: [DevDemoSeedService],
})
export class SeedModule {}
