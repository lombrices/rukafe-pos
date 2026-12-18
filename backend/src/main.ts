import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap() {
  const app = configureApp(await NestFactory.create(AppModule));
  if (process.env.FRONTEND_ORIGIN) app.enableCors({ origin: process.env.FRONTEND_ORIGIN, credentials: true });
  const config = new DocumentBuilder().setTitle('Ruka.fe POS API').setVersion('1').build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
  await app.listen(Number(process.env.PORT ?? 3001));
}
bootstrap().catch((error) => { console.error(error); process.exitCode = 1; });
