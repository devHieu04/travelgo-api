import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PlaceKind, Region, TripMemberRole } from '../src/database/enums.js';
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
    await database.manager.insert(TripMember, [
      {
        tripId,
        userId: owner.userId,
        role: TripMemberRole.Owner,
        displayName: 'Chủ chuyến kiểm thử',
      },
      { id: placeholder, tripId, displayName: 'Bạn nhập trước' },
    ]);
  });

  afterAll(async () => {
    try {
      if (database) {
        await database.manager.delete(Trip, tripId);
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
});
