import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PlaceKind, Region, TripMemberRole } from '../src/database/enums.js';
import { Settlement } from '../src/expenses/settlement.entity.js';
import { Destination } from '../src/places/destination.entity.js';
import { PlaceOpeningHour } from '../src/places/place-opening-hour.entity.js';
import { Place } from '../src/places/place.entity.js';
import { TripInvite } from '../src/trips/trip-invite.entity.js';
import { TripMember } from '../src/trips/trip-member.entity.js';
import { Trip } from '../src/trips/trip.entity.js';
import { User } from '../src/users/user.entity.js';

function testAccount() {
  const userId = randomUUID();
  const salt = randomBytes(16);
  const password = randomBytes(16).toString('hex');
  return {
    userId,
    email: `${userId}@example.test`,
    password,
    salt: salt.toString('hex'),
    hash: scryptSync(password, salt, 64).toString('hex'),
  };
}

describe('Catalogue and trip/invitation API (e2e)', () => {
  const owner = testAccount();
  const member = testAccount();
  const outsider = testAccount();
  const destinationId = randomUUID();
  const placeId = randomUUID();
  const tripId = randomUUID();
  const otherTripId = randomUUID();
  const foreignMemberId = randomUUID();
  const placeholder = randomUUID();
  const slug = `qa-${randomUUID()}`;
  let app: INestApplication<App>;
  let database: DataSource;

  beforeAll(async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('TRAVELGO_TEST_AUTH_ENABLED', 'true');
    vi.stubEnv(
      'TRAVELGO_TEST_AUTH_ACCOUNTS',
      JSON.stringify(
        [owner, member, outsider].map(({ email, userId, salt, hash }) => ({
          email,
          userId,
          salt,
          hash,
        })),
      ),
    );
    const { AppModule } = await import('../src/app.module.js');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    database = app.get(DataSource);
    await database.manager.insert(
      User,
      [owner, member, outsider].map(({ userId, email }) => ({
        id: userId,
        email,
        displayName: 'Khách kiểm thử',
      })),
    );
    await database.manager.insert(Destination, {
      id: destinationId,
      name: 'Điểm đến thử nghiệm',
      slug,
      province: 'Đà Nẵng',
      region: Region.Central,
    });
    await database.manager.insert(Place, {
      id: placeId,
      destinationId,
      name: `Bãi biển ${slug}`,
      kind: PlaceKind.Attraction,
    });
    await database.manager.insert(PlaceOpeningHour, {
      placeId,
      weekday: 1,
      opensAt: '07:00',
      closesAt: '19:00',
    });
    await database.manager.insert(Trip, {
      id: tripId,
      destinationId,
      title: 'Chuyến kiểm thử',
      daysCount: 3,
    });
    await database.manager.insert(Trip, {
      id: otherTripId,
      title: 'Chuyến khác để kiểm quyền',
      daysCount: 2,
    });
    await database.manager.insert(TripMember, [
      {
        tripId,
        userId: owner.userId,
        role: TripMemberRole.Owner,
        displayName: 'Chủ chuyến kiểm thử',
      },
      { id: placeholder, tripId, displayName: 'Bạn nhập trước' },
      {
        id: foreignMemberId,
        tripId: otherTripId,
        displayName: 'Thành viên chuyến khác',
      },
    ]);
  });

  afterAll(async () => {
    try {
      if (database) {
        await database.manager.delete(Trip, tripId);
        await database.manager.delete(Trip, otherTripId);
        await database.manager.delete(Place, placeId);
        await database.manager.delete(Destination, destinationId);
        await database.manager.delete(User, [
          owner.userId,
          member.userId,
          outsider.userId,
        ]);
      }
    } finally {
      await app?.close();
      vi.unstubAllEnvs();
    }
  });

  async function authorization(account: ReturnType<typeof testAccount>) {
    const response = await request(app.getHttpServer())
      .post('/test-auth/login')
      .send({ email: account.email, password: account.password })
      .expect(200);
    return `Bearer ${response.body.accessToken as string}`;
  }

  it('exposes stable IDs, public filters, typed errors and opening hours for guests', async () => {
    const api = request(app.getHttpServer());
    const destinations = await api
      .get('/destinations')
      .expect(200)
      .expect('Access-Control-Allow-Origin', '*');
    expect(destinations.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: destinationId, slug }),
      ]),
    );
    const page = await api
      .get('/places')
      .query({ q: slug, kind: 'attraction', destinationId, limit: 1 })
      .expect(200);
    expect(page.body).toMatchObject({
      total: 1,
      limit: 1,
      offset: 0,
      items: [{ id: placeId, openingHours: [{ weekday: 1 }] }],
    });
    await api
      .get('/places')
      .query({ q: slug, offset: 1 })
      .expect(200, { items: [], total: 1, limit: 20, offset: 1 });
    await api.get('/places').query({ kind: 'unsupported' }).expect(400);
    await api.get('/places').query({ limit: 101 }).expect(400);
    await api.get('/places/invalid').expect(400);
    await api.get(`/places/${randomUUID()}`).expect(404);
    await database.manager.update(Place, placeId, {
      name: 'Tên địa điểm đã sửa',
    });
    const detail = await api.get(`/places/${placeId}`).expect(200);
    expect(detail.body).toMatchObject({
      id: placeId,
      name: 'Tên địa điểm đã sửa',
      destinationId,
    });
  });

  it('isolates trips and keeps the invited placeholder and membership on repeat', async () => {
    const api = request(app.getHttpServer());
    const ownerToken = await authorization(owner);
    const memberToken = await authorization(member);
    const outsiderToken = await authorization(outsider);
    await api.get('/trips').expect(401);
    await api.get('/trips').set('Authorization', outsiderToken).expect(200, []);
    await api
      .get(`/trips/${tripId}`)
      .set('Authorization', outsiderToken)
      .expect(404);
    const issued = await api
      .post(`/trips/${tripId}/invites`)
      .set('Authorization', ownerToken)
      .send({ targetMemberId: placeholder })
      .expect(201);
    const token = issued.body.token as string;
    const accepted = await Promise.all([
      api
        .post('/invites/accept')
        .set('Authorization', memberToken)
        .send({ token })
        .expect(200),
      api
        .post('/invites/accept')
        .set('Authorization', memberToken)
        .send({ token })
        .expect(200),
    ]);
    expect(accepted.map(({ body }) => body)).toEqual([
      { tripId, memberId: placeholder },
      { tripId, memberId: placeholder },
    ]);
    await api
      .post('/invites/accept')
      .set('Authorization', outsiderToken)
      .send({ token })
      .expect(409);
    await api
      .post(`/trips/${tripId}/invites`)
      .set('Authorization', memberToken)
      .send({})
      .expect(403);
    const detail = await api
      .get(`/trips/${tripId}`)
      .set('Authorization', memberToken)
      .expect(200);
    expect(detail.body.members).toEqual(
      expect.arrayContaining([
        {
          id: placeholder,
          displayName: 'Bạn nhập trước',
          role: 'member',
          joined: true,
        },
      ]),
    );
    expect(JSON.stringify(detail.body)).not.toContain(member.email);
    expect(
      await database.manager.countBy(TripMember, {
        tripId,
        userId: member.userId,
      }),
    ).toBe(1);
    const stored = await database.manager.findOneByOrFail(TripInvite, {
      id: issued.body.id as string,
    });
    expect(stored.token).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.token).not.toBe(token);
    await api
      .delete(`/trips/${tripId}/invites/${stored.id}`)
      .set('Authorization', ownerToken)
      .expect(204);
    await api
      .post('/invites/accept')
      .set('Authorization', memberToken)
      .send({ token })
      .expect(410);
    const expired = await api
      .post(`/trips/${tripId}/invites`)
      .set('Authorization', ownerToken)
      .send({})
      .expect(201);
    await database.manager.update(TripInvite, expired.body.id as string, {
      expiresAt: new Date(Date.now() - 1000),
    });
    await api
      .post('/invites/accept')
      .set('Authorization', outsiderToken)
      .send({ token: expired.body.token as string })
      .expect(410);
    const general = await api
      .post(`/trips/${tripId}/invites`)
      .set('Authorization', ownerToken)
      .send({})
      .expect(201);
    await api
      .post('/invites/accept')
      .set('Authorization', outsiderToken)
      .send({ token: general.body.token as string })
      .expect(200);
    await api
      .get(`/trips/${tripId}`)
      .set('Authorization', outsiderToken)
      .expect(200);
  });

  it('persists itinerary estimates and permits packing changes only on the right trip', async () => {
    const api = request(app.getHttpServer());
    const ownerToken = await authorization(owner);
    const memberToken = await authorization(member);
    const itinerary = `/trips/${tripId}/itinerary`;
    const packing = `/trips/${tripId}/packing-items`;
    await database.manager.update(TripMember, placeholder, {
      userId: member.userId,
      joinedAt: new Date(),
    });
    await api
      .post(itinerary)
      .set('Authorization', memberToken)
      .send({ dayIndex: 1, placeId })
      .expect(403);
    await api
      .post(itinerary)
      .set('Authorization', ownerToken)
      .send({ dayIndex: 4, placeId })
      .expect(400);
    const entry = await api
      .post(itinerary)
      .set('Authorization', ownerToken)
      .send({ dayIndex: 1, placeId })
      .expect(201);
    const itemId = entry.body.id as string;
    await api
      .patch(`${itinerary}/${itemId}`)
      .set('Authorization', ownerToken)
      .send({ estCostPerPerson: 900, dayIndex: 2 })
      .expect(200);
    const itineraryResult = await api
      .get(itinerary)
      .set('Authorization', memberToken)
      .expect(200);
    expect(itineraryResult.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: itemId,
          dayIndex: 2,
          estCostPerPerson: 900,
        }),
      ]),
    );

    await api
      .post(packing)
      .set('Authorization', ownerToken)
      .send({ title: '   ' })
      .expect(400);
    await api
      .post(packing)
      .set('Authorization', ownerToken)
      .send({ title: 'Sai chuyến', assigneeMemberId: foreignMemberId })
      .expect(400);
    await api
      .post(packing)
      .set('Authorization', memberToken)
      .send({ title: 'Sai quyền' })
      .expect(403);
    const unassigned = await api
      .post(packing)
      .set('Authorization', ownerToken)
      .send({ title: 'Đồ chung' })
      .expect(201);
    expect(unassigned.body).toMatchObject({
      assigneeMemberId: null,
      isPacked: false,
      position: 0,
    });
    const assigned = await api
      .post(packing)
      .set('Authorization', ownerToken)
      .send({ title: 'Áo khoác', assigneeMemberId: placeholder })
      .expect(201);
    const assignedId = assigned.body.id as string;
    await api
      .patch(`${packing}/${unassigned.body.id as string}`)
      .set('Authorization', memberToken)
      .send({ isPacked: true })
      .expect(403);
    await api
      .patch(`${packing}/${assignedId}`)
      .set('Authorization', memberToken)
      .send({ assigneeMemberId: null })
      .expect(403);
    await api
      .patch(`${packing}/${assignedId}`)
      .set('Authorization', memberToken)
      .send({ isPacked: true })
      .expect(200);
    const packingResult = await api
      .get(packing)
      .set('Authorization', memberToken)
      .expect(200);
    expect(packingResult.body).toEqual([
      expect.objectContaining({
        title: 'Đồ chung',
        isPacked: false,
        position: 0,
      }),
      expect.objectContaining({
        title: 'Áo khoác',
        isPacked: true,
        position: 1,
      }),
    ]);
  });

  it('keeps a single ledger entry on retries and recalculates balances without counting estimates', async () => {
    const api = request(app.getHttpServer());
    const ownerToken = await authorization(owner);
    const ownerMember = await database.manager.findOneByOrFail(TripMember, {
      tripId,
      userId: owner.userId,
    });
    const expenses = `/trips/${tripId}/expenses`;
    const budget = `/trips/${tripId}/budget`;
    const memberIds = [ownerMember.id, placeholder].sort();
    const id = randomUUID();
    const entry = {
      id,
      title: 'Ăn tối',
      amount: 101,
      paidByMemberId: ownerMember.id,
      memberIds,
      splitMethod: 'equal',
    };
    await api
      .post(expenses)
      .set('Authorization', ownerToken)
      .send({ ...entry, memberIds: [ownerMember.id, foreignMemberId] })
      .expect(400);
    await api
      .post(expenses)
      .set('Authorization', ownerToken)
      .send({
        ...entry,
        splitMethod: 'exact',
        shares: memberIds.map((memberId) => ({ memberId, amount: 1 })),
      })
      .expect(400);
    await api.get(expenses).set('Authorization', ownerToken).expect(200, []);
    const first = await api
      .post(expenses)
      .set('Authorization', ownerToken)
      .send(entry)
      .expect(201);
    expect(first.body).toMatchObject({
      id,
      shares: [
        { memberId: memberIds[0], amount: 51 },
        { memberId: memberIds[1], amount: 50 },
      ],
    });
    await api
      .post(expenses)
      .set('Authorization', ownerToken)
      .send(entry)
      .expect(201, first.body);
    await api
      .post(expenses)
      .set('Authorization', ownerToken)
      .send({ ...entry, title: 'Đổi nội dung' })
      .expect(409);
    const patch = {
      title: entry.title,
      paidByMemberId: entry.paidByMemberId,
      memberIds,
      amount: 200,
      splitMethod: 'exact',
      shares: memberIds.map((memberId) => ({ memberId, amount: 100 })),
    };
    await api
      .patch(`${expenses}/${id}`)
      .set('Authorization', ownerToken)
      .send({ ...patch, amount: 201 })
      .expect(400);
    await api
      .get(expenses)
      .set('Authorization', ownerToken)
      .expect(200, [first.body]);
    await api
      .patch(`${expenses}/${id}`)
      .set('Authorization', ownerToken)
      .send(patch)
      .expect(200);

    const original = await api
      .get(budget)
      .set('Authorization', ownerToken)
      .expect(200);
    expect(original.body.spentTotal).toBe(200);
    expect(original.body.balances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ memberId: ownerMember.id, balance: 100 }),
        expect.objectContaining({ memberId: placeholder, balance: -100 }),
      ]),
    );
    const estimate = await api
      .post(`/trips/${tripId}/itinerary`)
      .set('Authorization', ownerToken)
      .send({ dayIndex: 3, placeId })
      .expect(201);
    const estimateId = estimate.body.id as string;
    await api
      .patch(`/trips/${tripId}/itinerary/${estimateId}`)
      .set('Authorization', ownerToken)
      .send({ estCostPerPerson: 700 })
      .expect(200);
    const estimated = await api
      .get(budget)
      .set('Authorization', ownerToken)
      .expect(200);
    expect(estimated.body).toMatchObject({
      estimatedPerPerson: (original.body.estimatedPerPerson ?? 0) + 700,
      spentTotal: 200,
    });

    await api
      .post(`/trips/${tripId}/settlements`)
      .set('Authorization', ownerToken)
      .send({ amount: 100 })
      .expect(404);
    await database.manager.insert(Settlement, {
      tripId,
      fromMemberId: placeholder,
      toMemberId: ownerMember.id,
      amount: 100,
    });
    await database.manager.insert(Settlement, {
      tripId,
      fromMemberId: placeholder,
      toMemberId: ownerMember.id,
      amount: 50,
      deletedAt: new Date(),
    });
    const settled = await api
      .get(budget)
      .set('Authorization', ownerToken)
      .expect(200);
    expect(settled.body.balances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          memberId: ownerMember.id,
          balance: 0,
          settledReceived: 100,
        }),
        expect.objectContaining({
          memberId: placeholder,
          balance: 0,
          settledPaid: 100,
        }),
      ]),
    );
  });
});
