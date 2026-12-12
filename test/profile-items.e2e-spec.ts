import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, In } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Trip } from '../src/trips/trip.entity.js';
import { User } from '../src/users/user.entity.js';
import { createTestApp, createTestUser, type TestUser } from './helpers.js';

describe('Profile, bank, itinerary/packing editing and per-activity spend (e2e)', () => {
  let app: INestApplication<App>;
  let database: DataSource;
  let owner: TestUser;
  let friend: TestUser;
  let outsider: TestUser;
  let tripId: string;
  let ownerMemberId: string;
  let friendMemberId: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, database } = await createTestApp());
    owner = await createTestUser(app, 'Linh');
    friend = await createTestUser(app, 'Bảo');
    outsider = await createTestUser(app, 'Người ngoài');
    const trip = await api()
      .post('/trips')
      .set('Authorization', owner.auth)
      .send({ title: 'Hội An', daysCount: 2, startDate: '2020-01-01' })
      .expect(201);
    tripId = trip.body.id as string;
    ownerMemberId = trip.body.currentMemberId as string;
    const invite = await api()
      .post(`/trips/${tripId}/invites`)
      .set('Authorization', owner.auth)
      .send({})
      .expect(201);
    const accepted = await api()
      .post('/invites/accept')
      .set('Authorization', friend.auth)
      .send({ token: invite.body.token })
      .expect(200);
    friendMemberId = accepted.body.memberId as string;
  });

  afterAll(async () => {
    if (database) {
      await database.manager.delete(Trip, { id: tripId });
      await database.manager.delete(User, {
        id: In([owner.id, friend.id, outsider.id]),
      });
    }
    await app?.close();
  });

  it('stores a bank account for VietQR and shows it to trip members only', async () => {
    const saved = await api()
      .patch('/me')
      .set('Authorization', owner.auth)
      .send({
        bank: {
          bin: '970436',
          accountNumber: '0123 4567 89',
          accountName: 'Nguyễn Thị Linh',
        },
      })
      .expect(200);
    expect(saved.body.bank).toEqual({
      bin: '970436',
      accountNumber: '0123456789',
      accountName: 'NGUYEN THI LINH',
    });
    await api()
      .patch('/me')
      .set('Authorization', owner.auth)
      .send({ bank: { bin: '97', accountNumber: '1', accountName: 'X' } })
      .expect(400);

    const payee = await api()
      .get(`/trips/${tripId}/members/${ownerMemberId}/payee`)
      .set('Authorization', friend.auth)
      .expect(200);
    expect(payee.body).toMatchObject({
      displayName: 'Linh',
      bank: { accountName: 'NGUYEN THI LINH' },
    });
    await api()
      .get(`/trips/${tripId}/members/${ownerMemberId}/payee`)
      .set('Authorization', outsider.auth)
      .expect(404);

    const cleared = await api()
      .patch('/me')
      .set('Authorization', owner.auth)
      .send({ bank: null })
      .expect(200);
    expect(cleared.body.bank).toBeNull();
  });

  it('propagates a rename to trips that used the old name', async () => {
    await api()
      .patch('/me')
      .set('Authorization', friend.auth)
      .send({ displayName: 'Bảo Ngọc' })
      .expect(200);
    const trip = await api()
      .get(`/trips/${tripId}`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(
      trip.body.members.find((m: { id: string }) => m.id === friendMemberId)
        .displayName,
    ).toBe('Bảo Ngọc');
  });

  it('counts trips for the profile', async () => {
    const stats = await api()
      .get('/me/stats')
      .set('Authorization', owner.auth)
      .expect(200);
    expect(stats.body).toMatchObject({ tripCount: 1, completedTripCount: 1 });
  });

  it('adds free-text activities, normalizes time and re-packs after delete', async () => {
    const base = `/trips/${tripId}/itinerary`;
    const add = (title: string) =>
      api()
        .post(base)
        .set('Authorization', owner.auth)
        .send({ dayIndex: 1, title })
        .expect(201);
    const first = await add('Ăn sáng');
    const second = await add('Phố cổ');
    const third = await add('Chợ đêm');
    expect(third.body).toMatchObject({ position: 2, placeId: null });

    await api()
      .post(base)
      .set('Authorization', owner.auth)
      .send({ dayIndex: 1, title: 'X', placeId: randomUUID() })
      .expect(400);
    await api()
      .post(base)
      .set('Authorization', friend.auth)
      .send({ dayIndex: 1, title: 'X' })
      .expect(403);

    const edited = await api()
      .patch(`${base}/${first.body.id as string}`)
      .set('Authorization', owner.auth)
      .send({ startTime: '07:30', title: 'Ăn sáng cao lầu' })
      .expect(200);
    expect(edited.body).toMatchObject({
      startTime: '07:30',
      title: 'Ăn sáng cao lầu',
    });

    await api()
      .delete(`${base}/${second.body.id as string}`)
      .set('Authorization', owner.auth)
      .expect(204);
    const list = await api()
      .get(base)
      .set('Authorization', friend.auth)
      .expect(200);
    expect(
      list.body.map(
        (i: { title: string; position: number; startTime: string | null }) => [
          i.title,
          i.position,
          i.startTime,
        ],
      ),
    ).toEqual([
      ['Ăn sáng cao lầu', 0, '07:30'],
      ['Chợ đêm', 1, null],
    ]);
  });

  it('keeps packing positions unique when moving and deleting', async () => {
    const base = `/trips/${tripId}/packing-items`;
    const ids: string[] = [];
    for (const title of ['Kem chống nắng', 'Áo mưa', 'Sạc dự phòng']) {
      const item = await api()
        .post(base)
        .set('Authorization', owner.auth)
        .send({ title })
        .expect(201);
      ids.push(item.body.id as string);
    }
    await api()
      .patch(`${base}/${ids[2]}`)
      .set('Authorization', owner.auth)
      .send({ position: 0 })
      .expect(200);
    await api()
      .delete(`${base}/${ids[1]}`)
      .set('Authorization', owner.auth)
      .expect(204);
    await api()
      .delete(`${base}/${ids[0]}`)
      .set('Authorization', friend.auth)
      .expect(403);
    const list = await api()
      .get(base)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(
      list.body.map((i: { title: string; position: number }) => [
        i.title,
        i.position,
      ]),
    ).toEqual([
      ['Sạc dự phòng', 0],
      ['Kem chống nắng', 1],
    ]);
  });

  it('reports actual spend per activity', async () => {
    const items = await api()
      .get(`/trips/${tripId}/itinerary`)
      .set('Authorization', owner.auth)
      .expect(200);
    const itemId = items.body[0].id as string;
    const expense = {
      title: 'Cao lầu',
      amount: 120_000,
      paidByMemberId: ownerMemberId,
      memberIds: [ownerMemberId, friendMemberId],
      splitMethod: 'equal',
    };
    await api()
      .post(`/trips/${tripId}/expenses`)
      .set('Authorization', owner.auth)
      .send({ ...expense, id: randomUUID(), itineraryItemId: randomUUID() })
      .expect(400);
    await api()
      .post(`/trips/${tripId}/expenses`)
      .set('Authorization', owner.auth)
      .send({ ...expense, id: randomUUID(), itineraryItemId: itemId })
      .expect(201);
    const budget = await api()
      .get(`/trips/${tripId}/budget`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(budget.body.actualByItem).toEqual({ [itemId]: 120_000 });
  });
});
