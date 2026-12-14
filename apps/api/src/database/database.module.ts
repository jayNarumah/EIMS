import { Module, OnModuleInit } from '@nestjs/common';
import { DevSecretStore } from '../secrets/dev-secret-store';
import { createSecretStore } from '../secrets/secret-store.factory';
import { SECRET_STORE, type SecretStore } from '../secrets/secret-store';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';

const vault: SecretStore = createSecretStore();

@Module({
  providers: [
    ControlDataSourceService,
    { provide: SECRET_STORE, useValue: vault },
    {
      provide: DevSecretStore,
      useFactory: (): DevSecretStore => {
        if (vault instanceof DevSecretStore) {
          return vault;
        }
        // Env vault selected — keep a file store available only for tests/legacy injectors.
        return new DevSecretStore();
      },
    },
  ],
  exports: [ControlDataSourceService, DevSecretStore, SECRET_STORE],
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
