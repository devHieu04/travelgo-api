import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { SessionService } from '../src/auth/session.service.js';
import { User } from '../src/users/user.entity.js';

export type TestUser = { id: string; displayName: string; auth: string };

/** App Nest đầy đủ trên DB e2e (DB_DATABASE trong môi trường chạy test). */
export async function createTestApp(): Promise<{
  app: INestApplication<App>;
  database: DataSource;
}> {
  const { AppModule } = await import('../src/app.module.js');
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = module.createNestApplication<INestApplication<App>>({
    rawBody: true,
  });
  await app.init();
  return { app, database: app.get(DataSource) };
}

/** Tạo user có số điện thoại ngẫu nhiên và một phiên đăng nhập cho user đó. */
export async function createTestUser(
  app: INestApplication<App>,
  displayName: string,
): Promise<TestUser> {
  const database = app.get(DataSource);
  const id = randomUUID();
  await database.manager.insert(User, {
    id,
    displayName,
    phone: `+849${randomInt(10_000_000, 99_999_999)}`,
  });
  const session = await app.get(SessionService).issue(id);
  return { id, displayName, auth: `Bearer ${session.accessToken}` };
}
