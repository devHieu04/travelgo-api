import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, In } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Trip } from '../src/trips/trip.entity.js';
import { User } from '../src/users/user.entity.js';
import { createTestApp, createTestUser, type TestUser } from './helpers.js';

type Member = { id: string; displayName: string; joined: boolean };

describe('Members, invites, settlements and expense deletion (e2e)', () => {
  let app: INestApplication<App>;
  let database: DataSource;
  let owner: TestUser;
  let minhUser: TestUser;
  let friend: TestUser;
  let outsider: TestUser;
  let tripId: string;
  let minhId: string;
  const trips: string[] = [];
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, database } = await createTestApp());
    owner = await createTestUser(app, 'Linh');
    minhUser = await createTestUser(app, 'Minh (tài khoản)');
    friend = await createTestUser(app, 'Ngọc');
    outsider = await createTestUser(app, 'Người ngoài');
    const trip = await api()
      .post('/trips')
      .set('Authorization', owner.auth)
      .send({ title: 'Đà Nẵng 3N2Đ', daysCount: 3 })
      .expect(201);
    tripId = trip.body.id as string;
    trips.push(tripId);
  });

  afterAll(async () => {
    if (database) {
      await database.manager.delete(Trip, { id: In(trips) });
      await database.manager.delete(User, {
        id: In([owner.id, minhUser.id, friend.id, outsider.id]),
      });
    }
    await app?.close();
  });

  async function trip(user = owner) {
    const response = await api()
      .get(`/trips/${tripId}`)
      .set('Authorization', user.auth)
      .expect(200);
    return response.body as { members: Member[]; currentMemberId: string };
  }

  async function budget() {
    const response = await api()
      .get(`/trips/${tripId}/budget`)
      .set('Authorization', owner.auth)
      .expect(200);
    return response.body as {
      spentTotal: number;
      balances: {
        memberId: string;
        paid: number;
        owed: number;
        balance: number;
      }[];
      suggestedTransfers: {
        fromMemberId: string;
        toMemberId: string;
        amount: number;
      }[];
    };
  }

  it('adds a placeholder member and lets them claim it with a targeted invite', async () => {
    const added = await api()
      .post(`/trips/${tripId}/members`)
      .set('Authorization', owner.auth)
      .send({ displayName: ' Minh ' })
      .expect(201);
    expect(added.body).toMatchObject({ displayName: 'Minh', joined: false });
    minhId = added.body.id as string;
    await api()
      .post(`/trips/${tripId}/members`)
      .set('Authorization', friend.auth)
      .send({ displayName: 'X' })
      .expect(404);

    const invite = await api()
      .post(`/trips/${tripId}/invites`)
      .set('Authorization', owner.auth)
      .send({ targetMemberId: minhId })
      .expect(201);
    const listed = await api()
      .get(`/trips/${tripId}/invites`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(listed.body[0]).toMatchObject({
      targetMemberId: minhId,
      targetDisplayName: 'Minh',
    });

    // Trang dự phòng cho link https mở app bằng scheme travelgo://.
    const page = await api()
      .get(`/i/${invite.body.token as string}`)
      .expect(200)
      .expect('Content-Type', /text\/html/);
    expect(page.text).toContain(
      `travelgo://invite/${invite.body.token as string}`,
    );
    await api().get('/i/not-a-token').expect(400);

    // Xem trước không cần đăng nhập.
    const preview = await api()
      .get(`/invites/${invite.body.token as string}`)
      .expect(200);
    expect(preview.body).toMatchObject({
      tripId,
      title: 'Đà Nẵng 3N2Đ',
      ownerName: 'Linh',
      target: { memberId: minhId, displayName: 'Minh' },
    });

    const accepted = await api()
      .post('/invites/accept')
      .set('Authorization', minhUser.auth)
      .send({ token: invite.body.token })
      .expect(200);
    expect(accepted.body.memberId).toBe(minhId);
    const members = (await trip()).members;
    expect(members.find((m) => m.id === minhId)?.joined).toBe(true);

    // Thành viên tự đổi tên của mình, không đổi được tên người khác.
    const me = await trip(minhUser);
    await api()
      .patch(`/trips/${tripId}/members/${me.currentMemberId}`)
      .set('Authorization', minhUser.auth)
      .send({ displayName: 'Minh béo' })
      .expect(200);
    await api()
      .patch(`/trips/${tripId}/members/${(await trip()).currentMemberId}`)
      .set('Authorization', minhUser.auth)
      .send({ displayName: 'Chủ' })
      .expect(403);
  });

  it('records, repeats, rejects and undoes settlements', async () => {
    const ownerMemberId = (await trip()).currentMemberId;
    const expenseId = randomUUID();
    await api()
      .post(`/trips/${tripId}/expenses`)
      .set('Authorization', owner.auth)
      .send({
        id: expenseId,
        title: 'Hải sản',
        amount: 600_000,
        paidByMemberId: ownerMemberId,
        memberIds: [ownerMemberId, minhId],
        splitMethod: 'equal',
      })
      .expect(201);
    let ledger = await budget();
    expect(ledger.balances.find((b) => b.memberId === minhId)).toMatchObject({
      paid: 0,
      owed: 300_000,
      balance: -300_000,
    });
    expect(ledger.suggestedTransfers).toEqual([
      { fromMemberId: minhId, toMemberId: ownerMemberId, amount: 300_000 },
    ]);

    // Còn nợ thì không xoá được.
    await api()
      .delete(`/trips/${tripId}/members/${minhId}`)
      .set('Authorization', owner.auth)
      .expect(409);

    const settlementId = randomUUID();
    const body = {
      id: settlementId,
      fromMemberId: minhId,
      toMemberId: ownerMemberId,
      amount: 300_000,
    };
    await api()
      .post(`/trips/${tripId}/settlements`)
      .set('Authorization', minhUser.auth)
      .send(body)
      .expect(201);
    await api()
      .post(`/trips/${tripId}/settlements`)
      .set('Authorization', minhUser.auth)
      .send(body)
      .expect(201);
    await api()
      .post(`/trips/${tripId}/settlements`)
      .set('Authorization', minhUser.auth)
      .send({ ...body, amount: 1 })
      .expect(409);
    await api()
      .post(`/trips/${tripId}/settlements`)
      .set('Authorization', outsider.auth)
      .send({ ...body, id: randomUUID() })
      .expect(404);
    await api()
      .post(`/trips/${tripId}/settlements`)
      .set('Authorization', minhUser.auth)
      .send({ ...body, id: randomUUID(), toMemberId: minhId })
      .expect(400);
    ledger = await budget();
    expect(ledger.suggestedTransfers).toEqual([]);
    expect(ledger.balances.every((b) => b.balance === 0)).toBe(true);

    const listed = await api()
      .get(`/trips/${tripId}/settlements`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(listed.body).toHaveLength(1);

    await api()
      .delete(`/trips/${tripId}/settlements/${settlementId}`)
      .set('Authorization', minhUser.auth)
      .expect(204);
    ledger = await budget();
    expect(ledger.suggestedTransfers).toHaveLength(1);

    // Người tạo không phải chủ chuyến, chủ chuyến thì xoá được.
    await api()
      .delete(`/trips/${tripId}/expenses/${expenseId}`)
      .set('Authorization', minhUser.auth)
      .expect(403);
    await api()
      .delete(`/trips/${tripId}/expenses/${expenseId}`)
      .set('Authorization', owner.auth)
      .expect(204);
    ledger = await budget();
    expect(ledger.spentTotal).toBe(0);
    expect(ledger.suggestedTransfers).toEqual([]);
  });

  it('caps money at 10^12 đ', async () => {
    const ownerMemberId = (await trip()).currentMemberId;
    await api()
      .post(`/trips/${tripId}/expenses`)
      .set('Authorization', owner.auth)
      .send({
        id: randomUUID(),
        title: 'Quá lớn',
        amount: 10 ** 13,
        paidByMemberId: ownerMemberId,
        memberIds: [ownerMemberId],
        splitMethod: 'equal',
      })
      .expect(400);
  });

  it('lets a settled member leave and the owner remove a settled member', async () => {
    const invite = await api()
      .post(`/trips/${tripId}/invites`)
      .set('Authorization', owner.auth)
      .send({})
      .expect(201);
    await api()
      .post('/invites/accept')
      .set('Authorization', friend.auth)
      .send({ token: invite.body.token })
      .expect(200);
    await api()
      .post(`/trips/${tripId}/leave`)
      .set('Authorization', friend.auth)
      .expect(204);
    await api()
      .get(`/trips/${tripId}`)
      .set('Authorization', friend.auth)
      .expect(404);

    await api()
      .delete(`/trips/${tripId}/members/${minhId}`)
      .set('Authorization', owner.auth)
      .expect(204);
    await api()
      .get(`/trips/${tripId}`)
      .set('Authorization', minhUser.auth)
      .expect(404);
    await api()
      .post(`/trips/${tripId}/leave`)
      .set('Authorization', owner.auth)
      .expect(409);
  });
});
