import { sandbox } from './expenses/sepay-config.js';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';

async function bootstrap() {
  sandbox();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  // Sau nginx trên cùng máy: lấy IP người dùng từ X-Forwarded-For để giới hạn
  // tần suất (ThrottlerGuard) tính theo từng người, không gộp chung 127.0.0.1.
  // Chỉ tin proxy loopback nên gọi thẳng vào API không giả được IP.
  app.set('trust proxy', 'loopback');
  // App di động không cần CORS; bản web (Expo web) cần origin được liệt kê.
  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (origins.length) {
    app.enableCors({
      origin: origins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    });
  }
  // Ảnh danh mục (public/catalogue) ở /media; nguồn ảnh trong CREDITS.md.
  app.useStaticAssets(join(import.meta.dirname, '..', 'public'), {
    prefix: '/media/',
    maxAge: '7d',
    index: false,
  });
  app.enableShutdownHooks();
  // HOST=127.0.0.1 trên server: chỉ nginx gọi được, cổng không lộ ra internet.
  const port = process.env.PORT ?? 3000;
  const host = process.env.HOST;
  await (host ? app.listen(port, host) : app.listen(port));
}
await bootstrap();
