import 'reflect-metadata';
import './database/env';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { isProduction, productionConfigErrors } from './database/env';

async function bootstrap() {
  const production = isProduction();
  if (production) {
    const errors = productionConfigErrors();
    if (errors.length) throw new Error(`Invalid production configuration:\n- ${errors.join('\n- ')}`);
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.enableShutdownHooks();
  // Production is served same-origin behind Caddy (/api), so it needs no CORS; req.ip comes from the trusted proxy only.
  if (production) app.set('trust proxy', process.env.TRUST_PROXY!.split(',').map(value => value.trim()));
  else app.enableCors({ origin: process.env.CORS_ORIGIN ?? 'http://localhost:5180' });
  if (!production) {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Mini ERP API').addBearerAuth().build());
    SwaggerModule.setup('docs', app, doc, { jsonDocumentUrl: 'docs/openapi.json' });
  }
  const port = Number(process.env.API_PORT ?? 3100);
  await app.listen(port);
  console.log(`API listening on port ${port}${production ? '' : ' (OpenAPI: /docs)'}`);
}
void bootstrap();
