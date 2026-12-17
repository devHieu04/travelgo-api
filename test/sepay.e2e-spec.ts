import { createHmac, randomUUID, randomInt } from 'node:crypto';
import request from 'supertest';
import { it, expect, vi } from 'vitest';
import { createTestApp, createTestUser } from './helpers.js';
import { Trip } from '../src/trips/trip.entity.js';
import { User } from '../src/users/user.entity.js';
import { SepayPayment } from '../src/expenses/sepay-payment.entity.js';

it('SePay Sandbox: validates debt, signed amount, expiry and concurrent deliveries', async () => {
  const secret = randomUUID(),
    account = '00123456789';
  vi.stubEnv('SEPAY_SANDBOX', 'true');
  vi.stubEnv('SEPAY_TEST_ACCOUNT', account);
  vi.stubEnv('SEPAY_WEBHOOK_SECRET', secret);
  const { app, database } = await createTestApp();
  const api = () => request(app.getHttpServer());
  const owner = await createTestUser(app, 'Test');
  const auth = owner.auth;
  const trip = await api()
    .post('/trips')
    .set('Authorization', auth)
    .send({ title: 'Sandbox', daysCount: 2 })
    .expect(201);
  const tripId = trip.body.id as string;
  const base = '/trips/' + tripId;
  try {
    const info = await api().get(base).set('Authorization', auth);
    const toMemberId = info.body.currentMemberId as string;
    const member = await api()
      .post(base + '/members')
      .set('Authorization', auth)
      .send({ displayName: 'Minh' })
      .expect(201);
    const fromMemberId = member.body.id as string;
    const transfer = { fromMemberId, toMemberId, amount: 50000 };
    const create = (amount = 50000) =>
      api()
        .post(base + '/sepay')
        .set('Authorization', auth)
        .send({ ...transfer, amount });
    const expense = async () => {
      const id = randomUUID();
      await api()
        .post(base + '/expenses')
        .set('Authorization', auth)
        .send({
          id,
          title: 'Ăn',
          amount: 100000,
          paidByMemberId: toMemberId,
          memberIds: [fromMemberId, toMemberId],
          splitMethod: 'equal',
        })
        .expect(201);
      return id;
    };
    await create().expect(409);
    const first = await expense();
    await create(1).expect(409);
    await api()
      .post(base + '/settlements')
      .set('Authorization', auth)
      .send({ ...transfer, id: randomUUID() })
      .expect(403);
    const p = (await create().expect(201)).body as SepayPayment;
    expect((await create()).body.id).toBe(p.id);
    const id = randomInt(1, 10 ** 9);
    function send(
      content: string,
      extra: Record<string, unknown> = {},
      key: string = secret,
      offset = 0,
    ) {
      const raw = JSON.stringify(
        {
          id,
          accountNumber: account,
          transferAmount: 50000,
          transferType: 'in',
          content,
          ...extra,
        },
        null,
        2,
      );
      const ts = String(Math.floor(Date.now() / 1000) + offset);
      const sig = createHmac('sha256', key)
        .update(ts + '.' + raw)
        .digest('hex');
      return api()
        .post('/webhooks/sepay')
        .set('Content-Type', 'application/json')
        .set('X-SePay-Timestamp', ts)
        .set('X-SePay-Signature', 'sha256=' + sig)
        .send(raw);
    }
    const status = (pid: string) =>
      api()
        .get(base + '/sepay/' + pid)
        .set('Authorization', auth)
        .expect(200);
    await send(p.code, {}, 'wrong').expect(401);
    await send(p.code, {}, secret, -600).expect(401);
    for (const extra of [
      { transferAmount: 1 },
      { transferType: 'out' },
      { accountNumber: 'other' },
      { code: 'other' },
      { content: p.code + ' ' + p.code },
    ])
      await send(p.code, extra).expect(200);
    expect((await status(p.id)).body.status).toBe('pending');
    await api()
      .delete(base + '/expenses/' + first)
      .set('Authorization', auth)
      .expect(204);
    await send(p.code).expect(200);
    expect((await status(p.id)).body.status).toBe('expired');
    await expense();
    await send(p.code).expect(200);
    expect((await status(p.id)).body.status).toBe('expired');
    const next = (await create().expect(201)).body as SepayPayment;
    await Promise.all([
      send('TT ' + next.code).expect(200, { success: true }),
      send(next.code).expect(200),
    ]);
    const paid = await status(next.id);
    expect(paid.body.status).toBe('paid');
    const rows = await api()
      .get(base + '/settlements')
      .set('Authorization', auth);
    expect(rows.body).toHaveLength(1);
    expect(rows.body[0]).toMatchObject({
      ...transfer,
      sepaySandbox: true,
      id: paid.body.settlementId,
    });
    await api()
      .delete(base + '/settlements/' + String(paid.body.settlementId))
      .set('Authorization', auth)
      .expect(403);
    expect(
      (
        await api()
          .get(base + '/budget')
          .set('Authorization', auth)
      ).body.suggestedTransfers,
    ).toEqual([]);
    await expense();
    const last = (await create().expect(201)).body as SepayPayment;
    await send(last.code).expect(200);
    expect((await status(last.id)).body.status).toBe('pending');
  } finally {
    await database.manager.delete(Trip, tripId);
    await database.manager.delete(User, owner.id);
    await app.close();
    vi.unstubAllEnvs();
  }
});
