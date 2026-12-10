import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { User } from '../src/users/user.entity.js';

describe('Test authentication (e2e)', () => {
  const userId = randomUUID();
  const otherUserId = randomUUID();
  const email = `${userId}@example.test`;
  const password = randomBytes(16).toString('hex');
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64).toString('hex');
  let app: INestApplication<App> | undefined;

  beforeAll(async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('TRAVELGO_TEST_AUTH_ENABLED', 'true');
    vi.stubEnv(
      'TRAVELGO_TEST_AUTH_ACCOUNTS',
      JSON.stringify([{ userId, email, salt: salt.toString('hex'), hash }]),
    );
    const { AppModule } = await import('../src/app.module.js');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    await app
      .get(DataSource)
      .getRepository(User)
      .insert([
        { id: userId, email, displayName: 'Khách kiểm thử' },
        {
          id: otherUserId,
          email: `${otherUserId}@example.test`,
          displayName: 'Người dùng khác',
        },
      ]);
  });

  afterAll(async () => {
    try {
      if (app)
        await app
          .get(DataSource)
          .getRepository(User)
          .delete([userId, otherUserId]);
    } finally {
      await app?.close();
      vi.unstubAllEnvs();
    }
  });

  it('supports the approved contract, and never turns a demo OTP into a session', async () => {
    if (!app) throw new Error('Test backend has not started.');
    const api = request(app.getHttpServer());
    await api.get('/').expect(200, 'Hello World!');
    await api.post('/test-auth/login').send({ email }).expect(400);
    await api
      .post('/test-auth/login')
      .send({ email, password: '123456' })
      .expect(401);
    await api.post('/test-auth/logout').expect(401);
    const login = await api
      .post('/test-auth/login')
      .send({ email, password })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(login.body).toEqual({
      accessToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      expiresAt: expect.any(String),
    });
    const authorization = `Bearer ${login.body.accessToken as string}`;
    await api
      .post('/test-auth/logout')
      .set('Authorization', authorization)
      .expect(204)
      .expect('Cache-Control', 'no-store');
    await api
      .post('/test-auth/logout')
      .set('Authorization', authorization)
      .expect(401);
  });

  it('reads and updates only the profile identified by the test session', async () => {
    if (!app) throw new Error('Test backend has not started.');
    const api = request(app.getHttpServer());
    await api.get('/me').expect(401);
    const login = await api
      .post('/test-auth/login')
      .send({ email, password })
      .expect(200);
    const authorization = `Bearer ${login.body.accessToken as string}`;
    await api.get('/me').set('Authorization', authorization).expect(200, {
      id: userId,
      displayName: 'Khách kiểm thử',
      avatarUrl: null,
    });
    await api
      .patch('/me')
      .set('Authorization', authorization)
      .send({ displayName: ' ' })
      .expect(400);
    await api
      .patch('/me')
      .set('Authorization', authorization)
      .send({ id: otherUserId, displayName: 'Tên sai' })
      .expect(400);
    await api
      .patch('/me')
      .set('Authorization', authorization)
      .send({ displayName: ' Khách đã sửa ' })
      .expect(200, {
        id: userId,
        displayName: 'Khách đã sửa',
        avatarUrl: null,
      });
    await api.get('/me').set('Authorization', authorization).expect(200, {
      id: userId,
      displayName: 'Khách đã sửa',
      avatarUrl: null,
    });
    const users = app.get(DataSource).getRepository(User);
    expect((await users.findOneBy({ id: otherUserId }))?.displayName).toBe(
      'Người dùng khác',
    );
    await users.delete(userId);
    await api.get('/me').set('Authorization', authorization).expect(404);
  });
});
