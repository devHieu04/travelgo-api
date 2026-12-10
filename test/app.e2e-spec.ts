import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('TRAVELGO_TEST_AUTH_ENABLED', 'true');
    const { AppModule } = await import('./../src/app.module.js');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('keeps private test routes disabled in production even when the flag is set', async () => {
    const api = request(app.getHttpServer());
    await api
      .post('/test-auth/login')
      .send({ email: 'demo@example.test', password: 'demo' })
      .expect(404);
    await api
      .post('/test-auth/logout')
      .set('Authorization', 'Bearer test-session')
      .expect(404);
    await api
      .get('/me')
      .set('Authorization', 'Bearer test-session')
      .expect(404);
    await api
      .get('/trips')
      .set('Authorization', 'Bearer test-session')
      .expect(404);
    await api.get('/destinations').expect(200);
  });

  afterEach(async () => {
    try {
      await app?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
