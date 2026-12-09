import { Module, OnModuleInit } from '@nestjs/common';
import { DevSecretStore } from '../secrets/dev-secret-store';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';

@Module({
  providers: [ControlDataSourceService, DevSecretStore],
  exports: [ControlDataSourceService, DevSecretStore],
})
export class DatabaseModule implements OnModuleInit {
  constructor(private readonly controlDb: ControlDataSourceService) {}

  async onModuleInit() {
    if (process.env.SKIP_CONTROL_DB_BOOTSTRAP === 'true') {
      return;
    }
    await this.controlDb.ensureInitialized();
  }
}
