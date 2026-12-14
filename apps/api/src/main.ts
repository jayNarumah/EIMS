import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { createCorsOriginDelegate } from './common/cors-origin';
import { assertProductionSecurityConfig } from './common/security-boot';
import { LandlordRegistryService } from './control-plane/landlord-registry.service';

async function bootstrap() {
  assertProductionSecurityConfig();
  const app = await NestFactory.create(AppModule, {
    abortOnError: false,
    rawBody: true,
  });
  app.setGlobalPrefix('api/v1');

  if ((process.env.TRUST_PROXY ?? '').toLowerCase() === 'true') {
    const httpAdapter = app.getHttpAdapter();
    const instance = httpAdapter.getInstance?.() as { set?: (key: string, value: unknown) => void } | undefined;
    instance?.set?.('trust proxy', 1);
  }

  const registry = app.get(LandlordRegistryService);
  app.enableCors({
    origin: createCorsOriginDelegate(registry),
    credentials: true,
  });

  const port = Number(process.env.API_PORT ?? 3100);
  await app.listen(port);
}

void bootstrap();
