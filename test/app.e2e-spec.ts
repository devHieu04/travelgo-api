import { randomInt } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AuthOtpChallenge } from '../src/auth/auth-otp-challenge.entity.js';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';

describe('AppController (e2e, production config)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('AUTH_OTP_SECRET', 'x'.repeat(32));
    vi.stubEnv('SMS_PROVIDER', 'none');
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

  it('serves private routes behind the session guard and has no test login', async () => {
    const api = request(app.getHttpServer());
    await api.get('/trips').expect(401);
    await api.get('/me').expect(401);
    await api
      .post('/test-auth/login')
      .send({ email: 'demo@example.test', password: 'demo' })
      .expect(404);
  });

  it('answers 503 for OTP until an SMS provider is configured', async () => {
    // A failed delivery still consumes the per-phone cooldown.
    const phone = '+849' + randomInt(10_000_000, 100_000_000);
    try {
      await request(app.getHttpServer())
        .post('/auth/otp')
        .send({ phone })
        .expect(503);
      await request(app.getHttpServer())
        .post('/auth/otp')
        .send({ phone })
        .expect(429);
    } finally {
      await app.get(DataSource).manager.delete(AuthOtpChallenge, { phone });
    }
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });
});
