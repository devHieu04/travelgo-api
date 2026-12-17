import { randomUUID, createHmac, randomInt } from 'node:crypto';
import { it, expect, vi } from 'vitest';
import { group } from './group.js';
import { distribute } from '../src/funds/fund.js';

it('distributes whole VND equally in either direction', () => {
  for (const n of [1, -1, 200003, -300002, 0]) {
    const shares = distribute(n, ['c', 'a', 'b']).map((p) => p.share);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(n);
    expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
  }
});
it('separates confirmed funds from personal expenses, pending deposits and adjustments', async () => {
  const g = await group();
  const { api, base, owner, guest, outsider } = g;
  try {
    const post = (
      version: number,
      action: string,
      body: Record<string, unknown> = {},
      auth = owner.auth,
    ) =>
      api()
        .post(base + '/fund')
        .set('Authorization', auth)
        .send({ version, action, id: randomUUID(), ...body });
    await api()
      .get(base + '/fund')
      .set('Authorization', outsider.auth)
      .expect(404);
    await post(0, 'open', { amount: 500000 }, guest.auth).expect(403);
    const open = await post(0, 'open', {
      amount: 500000,
      deadline: '2027-02-12',
    }).expect(201);
    expect(open.body.target).toBe(1000000);
    await post(1, 'due', { memberId: g.guestId, amount: 400000 }).expect(201);
    const id = randomUUID();
    const a = await post(2, 'deposit', {
      id,
      amount: 500000,
      note: 'A',
    }).expect(201);
    expect(a.body.deposits).toBe(0);
    await post(2, 'deposit', { id, amount: 500000, note: 'A' }).expect(201);
    await post(2, 'deposit', { id, amount: 1, note: 'A' }).expect(409);
    await post(3, 'approve', { originalId: id }, guest.auth).expect(403);
    await post(3, 'approve', { originalId: id }).expect(201);
    const other = randomUUID();
    await post(
      4,
      'deposit',
      { id: other, amount: 200000, note: 'B' },
      guest.auth,
    ).expect(201);
    const spend = randomUUID();
    const state = await post(5, 'spend', {
      id: spend,
      amount: 150000,
      note: 'Xe',
    }).expect(201);
    expect(state.body).toMatchObject({
      balance: 350000,
      pending: 1,
      target: 900000,
    });
    await post(6, 'close').expect(409);
    await post(6, 'reject', { originalId: other, note: 'Chưa nhận' }).expect(
      201,
    );
    await post(7, 'reverse', { originalId: spend, note: 'Nhập sai' }).expect(
      201,
    );
    await post(8, 'reverse', { originalId: spend, note: 'Lặp' }).expect(409);
    await post(8, 'spend', { amount: 500003, note: 'Vé' }).expect(201);
    const closed = await post(9, 'close').expect(201);
    expect(closed.body.balance).toBe(-3);
    expect(closed.body.people.map((p: { share: number }) => p.share)).toEqual([
      -2, -1,
    ]);
    await post(10, 'spend', { amount: 5, note: 'X' }).expect(409);
    const ledger = await api()
      .get(base + '/budget')
      .set('Authorization', guest.auth)
      .expect(200);
    expect(ledger.body.spentTotal).toBe(0);
  } finally {
    await g.close();
  }
});
it('credits only a signed matching sandbox contribution once', async () => {
  const secret = randomUUID();
  vi.stubEnv('SEPAY_SANDBOX', 'true');
  vi.stubEnv('SEPAY_TEST_ACCOUNT', '00001234');
  vi.stubEnv('SEPAY_WEBHOOK_SECRET', secret);
  const g = await group();
  const { api, base, owner, guest } = g;
  try {
    const post = (version: number, action: string, auth = owner.auth) =>
      api()
        .post(base + '/fund')
        .set('Authorization', auth)
        .send({ version, action, amount: 50000, id: randomUUID() })
        .expect(201);
    await post(0, 'open');
    const p = await post(1, 'sandbox', guest.auth);
    const content = p.body.entries[1].code as string;
    expect(content).toMatch(/^QG/);
    const id = randomInt(1, 1_000_000_000);
    function notify(amount: number) {
      const raw = JSON.stringify({
        id,
        transferType: 'in',
        transferAmount: amount,
        accountNumber: '00001234',
        content,
      });
      const time = String(Math.floor(Date.now() / 1000));
      return api()
        .post('/webhooks/sepay')
        .set('Content-Type', 'application/json')
        .set('X-SePay-Timestamp', time)
        .set(
          'X-SePay-Signature',
          'sha256=' +
            createHmac('sha256', secret)
              .update(time + '.' + raw)
              .digest('hex'),
        )
        .send(raw)
        .expect(200);
    }
    const read = () =>
      api()
        .get(base + '/fund')
        .set('Authorization', owner.auth)
        .expect(200);
    await notify(500);
    expect((await read()).body.deposits).toBe(0);
    await Promise.all([notify(50000), notify(50000)]);
    expect((await read()).body).toMatchObject({
      deposits: 50000,
      version: 3,
      pending: 0,
    });
  } finally {
    await g.close();
    vi.unstubAllEnvs();
  }
});
