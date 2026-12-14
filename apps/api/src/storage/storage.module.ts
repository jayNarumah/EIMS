import { Global, Module } from '@nestjs/common';
import { TenantAuthModule } from '../tenant-auth/tenant-auth.module';
import { MediaController } from './media.controller';
import { ObjectStorageService } from './object-storage.service';

@Global()
@Module({
  imports: [TenantAuthModule],
  controllers: [MediaController],
  providers: [ObjectStorageService],
  exports: [ObjectStorageService],
})
export class StorageModule {}
