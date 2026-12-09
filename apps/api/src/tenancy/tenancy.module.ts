import { Module, forwardRef } from '@nestjs/common';
import { ControlPlaneModule } from '../control-plane/control-plane.module';
import { DatabaseModule } from '../database/database.module';
import { TenantConnectionRegistry } from './tenant-connection.registry';
import { TenantHostMiddleware } from './tenant-host.middleware';
import { TenantRuntimeService } from './tenant-runtime.service';

@Module({
  imports: [DatabaseModule, forwardRef(() => ControlPlaneModule)],
  providers: [TenantConnectionRegistry, TenantHostMiddleware, TenantRuntimeService],
  exports: [TenantConnectionRegistry, TenantHostMiddleware, TenantRuntimeService, DatabaseModule],
})
export class TenancyModule {}
