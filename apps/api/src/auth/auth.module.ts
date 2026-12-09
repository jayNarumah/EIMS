import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { PermissionsGuard } from './permissions.guard';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformAuthService } from './platform-auth.service';

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController],
  providers: [PlatformAuthService, PlatformAuditService, AuthGuard, PermissionsGuard],
  exports: [PlatformAuthService, PlatformAuditService, AuthGuard, PermissionsGuard],
})
export class AuthModule {}
