import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, In } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Region } from '../src/database/enums.js';
import { Destination } from '../src/places/destination.entity.js';
import { ItineraryItem } from '../src/trips/itinerary-item.entity.js';
import { Trip } from '../src/trips/trip.entity.js';
import { User } from '../src/users/user.entity.js';
import { createTestApp, createTestUser, type TestUser } from './helpers.js';

describe('Create and edit trips (e2e)', () => {
  let app: INestApplication<App>;
  let database: DataSource;
  let owner: TestUser;
  let outsider: TestUser;
  const destinationId = randomUUID();
  const trips: string[] = [];
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, database } = await createTestApp());
    owner = await createTestUser(app, 'Linh');
    outsider = await createTestUser(app, 'Người ngoài');
    await database.manager.insert(Destination, {
      id: destinationId,
      slug: `qa-${destinationId}`,
      name: 'Đà Lạt QA',
      region: Region.Central,
      province: 'Lâm Đồng',
    });
  });

  afterAll(async () => {
    if (database) {
      if (trips.length) await database.manager.delete(Trip, { id: In(trips) });
      await database.manager.delete(Destination, destinationId);
      await database.manager.delete(User, [owner.id, outsider.id]);
    }
    await app?.close();
  });

  async function createTrip(body: Record<string, unknown>) {
    const response = await api()
      .post('/trips')
      .set('Authorization', owner.auth)
      .send(body)
      .expect(201);
    trips.push(response.body.id as string);
    return response.body as Record<string, unknown> & { id: string };
  }

  it('deduplicates concurrent create retries for one owner', async () => {
    const body = { requestId: randomUUID(), title: 'Trùng', daysCount: 2 };
    const [a, b] = await Promise.all([createTrip(body), createTrip(body)]);
    expect(a.id).toBe(b.id);
    await api()
      .post('/trips')
      .set('Authorization', owner.auth)
      .send({ ...body, title: 'Khác' })
      .expect(409);
  });

  it('creates a trip with the caller as the only owner', async () => {
    const trip = await createTrip({
      title: '  Đà Lạt 30/4  ',
      destinationId,
      startDate: '2027-04-30',
      daysCount: 3,
      budgetPerPerson: 3_000_000,
    });
    expect(trip).toMatchObject({
      title: 'Đà Lạt 30/4',
      destinationId,
      destinationName: 'Đà Lạt QA',
      startDate: '2027-04-30',
      daysCount: 3,
      budgetPerPerson: 3_000_000,
      status: 'planning',
      membershipRole: 'owner',
      members: [{ displayName: 'Linh', role: 'owner', joined: true }],
    });
    const list = await api()
      .get('/trips')
      .set('Authorization', owner.auth)
      .expect(200);
    expect(list.body.map((t: { id: string }) => t.id)).toContain(trip.id);
  });

  it('validates input', async () => {
    const bad = [
      {},
      { title: '', daysCount: 2 },
      { title: 'X', daysCount: 0 },
      { title: 'X', daysCount: 31 },
      { title: 'X', daysCount: 2, startDate: '2027-02-30' },
      { title: 'X', daysCount: 2, budgetPerPerson: -1 },
      { title: 'X', daysCount: 2, budgetPerPerson: 10 ** 13 },
      { title: 'X', daysCount: 2, destinationId: randomUUID() },
      { title: 'X', daysCount: 2, extra: 1 },
    ];
    for (const body of bad) {
      await api()
        .post('/trips')
        .set('Authorization', owner.auth)
        .send(body)
        .expect(400);
    }
  });

  it('lets only the owner edit, finalize, cancel and restore', async () => {
    const trip = await createTrip({ title: 'Hội An', daysCount: 4 });
    const url = `/trips/${trip.id}`;

    await api()
      .patch(url)
      .set('Authorization', outsider.auth)
      .send({ title: 'X' })
      .expect(404);

    const edited = await api()
      .patch(url)
      .set('Authorization', owner.auth)
      .send({
        title: 'Hội An 2/9',
        startDate: '2027-09-01',
        budgetPerPerson: null,
      })
      .expect(200);
    expect(edited.body).toMatchObject({
      title: 'Hội An 2/9',
      startDate: '2027-09-01',
    });

    const finalized = await api()
      .patch(url)
      .set('Authorization', owner.auth)
      .send({ status: 'finalized' })
      .expect(200);
    expect(finalized.body.status).toBe('finalized');
    expect(finalized.body.finalizedAt).toEqual(expect.any(String));

    await api()
      .patch(url)
      .set('Authorization', owner.auth)
      .send({ status: 'cancelled' })
      .expect(200);
    await api()
      .patch(url)
      .set('Authorization', owner.auth)
      .send({ title: 'Y' })
      .expect(409);
    const restored = await api()
      .patch(url)
      .set('Authorization', owner.auth)
      .send({ status: 'planning' })
      .expect(200);
    expect(restored.body).toMatchObject({
      status: 'planning',
      finalizedAt: null,
    });
  });

  it('refuses to drop days that still have activities', async () => {
    const trip = await createTrip({ title: 'Phú Quốc', daysCount: 3 });
    await database.manager.insert(ItineraryItem, {
      tripId: trip.id,
      dayIndex: 3,
      position: 1,
      title: 'Ngắm hoàng hôn',
    });
    const url = `/trips/${trip.id}`;
    await api()
      .patch(url)
      .set('Authorization', owner.auth)
      .send({ daysCount: 2 })
      .expect(409);
    await api()
      .patch(url)
      .set('Authorization', owner.auth)
      .send({ daysCount: 5 })
      .expect(200);
  });
});
