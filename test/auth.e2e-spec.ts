import { randomInt } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, In } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthOtpChallenge } from '../src/auth/auth-otp-challenge.entity.js';
import { SmsSender } from '../src/auth/sms-sender.js';
import { User } from '../src/users/user.entity.js';

/** Ghi lại mã đã "gửi" thay vì gửi SMS. */
class RecordingSmsSender extends SmsSender {
  readonly sent = new Map<string, string>();
  sendOtp(phone: string, code: string): Promise<void> {
    this.sent.set(phone, code);
    return Promise.resolve();
  }
}

/** Mỗi lần chạy dùng số ngẫu nhiên để không đụng dữ liệu khác. */
function randomPhone() {
  return `09${randomInt(10_000_000, 99_999_999)}`;
}
function e164(local: string) {
  return `+84${local.slice(1)}`;
}

describe('Phone OTP auth (e2e)', () => {
  const sms = new RecordingSmsSender();
  const phones: string[] = [];
  let app: INestApplication<App>;
  let database: DataSource;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsSender)
      .useValue(sms)
      .compile();
    app = module.createNestApplication();
    await app.init();
    database = app.get(DataSource);
  });

  afterAll(async () => {
    if (database && phones.length) {
      await database.manager.delete(AuthOtpChallenge, { phone: In(phones) });
      await database.manager.delete(User, { phone: In(phones) });
    }
    await app?.close();
  });

  let local: string;
  beforeEach(() => {
    local = randomPhone();
    phones.push(e164(local));
  });

  const api = () => request(app.getHttpServer());

  it('signs up a new phone, reads the profile, then logs out', async () => {
    const sent = await api()
      .post('/auth/otp')
      .send({ phone: local })
      .expect(200);
    expect(sent.body).toMatchObject({
      phone: e164(local),
      resendAfterSeconds: 60,
    });
    const code = sms.sent.get(e164(local))!;
    expect(code).toMatch(/^\d{6}$/);

    // Số mới mà chưa có tên: giữ mã, yêu cầu tên.
    const missing = await api()
      .post('/auth/otp/verify')
      .send({ phone: local, code })
      .expect(422);
    expect(missing.body.code).toBe('PROFILE_REQUIRED');

    await api()
      .post('/auth/otp/verify')
      .send({ phone: local, code, displayName: 'Linh' })
      .expect(422);
    const verified = await api()
      .post('/auth/otp/verify')
      .send({
        phone: local,
        code,
        displayName: '  Linh  ',
        consentVersion: 'v1',
      })
      .expect(200);
    expect(verified.body).toMatchObject({
      isNewUser: true,
      user: { displayName: 'Linh', phone: e164(local) },
    });
    const auth = `Bearer ${verified.body.accessToken as string}`;

    const me = await api().get('/me').set('Authorization', auth).expect(200);
    expect(me.body).toMatchObject({ displayName: 'Linh', phone: e164(local) });

    // Mã đã dùng không dùng lại được.
    await api()
      .post('/auth/otp/verify')
      .send({ phone: local, code, displayName: 'Linh' })
      .expect(400);

    await api().post('/auth/logout').set('Authorization', auth).expect(204);
    await api().get('/me').set('Authorization', auth).expect(401);
  });

  it('signs in an existing phone without asking for a name', async () => {
    await database.manager.insert(User, {
      phone: e164(local),
      displayName: 'Minh',
    });
    await api().post('/auth/otp').send({ phone: local }).expect(200);
    const verified = await api()
      .post('/auth/otp/verify')
      .send({ phone: local, code: sms.sent.get(e164(local)) })
      .expect(200);
    expect(verified.body).toMatchObject({
      isNewUser: false,
      user: { displayName: 'Minh' },
    });
  });

  it('counts wrong codes and locks after five', async () => {
    await api().post('/auth/otp').send({ phone: local }).expect(200);
    const right = sms.sent.get(e164(local))!;
    const wrong = right === '000000' ? '111111' : '000000';
    for (let left = 4; left >= 0; left--) {
      const response = await api()
        .post('/auth/otp/verify')
        .send({ phone: local, code: wrong, displayName: 'X' })
        .expect(400);
      expect(response.body).toMatchObject({
        code: 'OTP_INVALID',
        remainingAttempts: left,
      });
    }
    const locked = await api()
      .post('/auth/otp/verify')
      .send({ phone: local, code: right, displayName: 'X' })
      .expect(429);
    expect(locked.body.code).toBe('OTP_LOCKED');
  });

  it('refuses to resend within a minute and rejects bad phones', async () => {
    await api().post('/auth/otp').send({ phone: local }).expect(200);
    const again = await api()
      .post('/auth/otp')
      .send({ phone: local })
      .expect(429);
    expect(again.body.code).toBe('OTP_RESEND_TOO_SOON');
    expect(again.body.retryAfterSeconds).toBeGreaterThan(0);

    const bad = await api()
      .post('/auth/otp')
      .send({ phone: '12345' })
      .expect(400);
    expect(bad.body.code).toBe('PHONE_INVALID');
    await api()
      .post('/auth/otp')
      .send({ phone: local, extra: true })
      .expect(400);
  });

  it('rejects private routes without a valid session', async () => {
    await api().get('/me').expect(401);
    await api().get('/trips').expect(401);
    await api()
      .get('/trips')
      .set('Authorization', `Bearer ${'a'.repeat(43)}`)
      .expect(401);
    await api().get('/places').expect(200);
  });
});
