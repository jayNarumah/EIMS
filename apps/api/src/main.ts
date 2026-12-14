import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    abortOnError: false,
    rawBody: true,
  });
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:4300,http://localhost:4301,http://localhost:4302')
      .split(',')
      .map((value) => value.trim()),
    credentials: true,
  });
  const port = Number(process.env.API_PORT ?? 3100);
  await app.listen(port);
}

void bootstrap();
