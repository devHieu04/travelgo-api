import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { testAuthEnabled } from './auth/test-auth.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const webOrigin = process.env.TRAVELGO_TEST_WEB_ORIGIN;
  if (testAuthEnabled(process.env) && webOrigin) {
    app.enableCors({
      origin: webOrigin,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    });
  }
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
