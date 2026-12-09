import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';

async function bootstrap() {
  const app = await NestFactory.create(WorkerModule, { abortOnError: false });
  app.setGlobalPrefix('api/v1');
  const port = Number(process.env.WORKER_PORT ?? 3101);
  await app.listen(port);
}

void bootstrap();
