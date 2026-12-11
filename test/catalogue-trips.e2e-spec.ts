import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  PlaceKind,
  Region,
  TemplateStatus,
  TripMemberRole,
  TripStatus,
} from '../src/database/enums.js';
import { Settlement } from '../src/expenses/settlement.entity.js';
import { ItineraryTemplateItem } from '../src/itinerary-templates/itinerary-template-item.entity.js';
import { ItineraryTemplate } from '../src/itinerary-templates/itinerary-template.entity.js';
import { Destination } from '../src/places/destination.entity.js';
import { HolidayPeriod } from '../src/places/holiday-period.entity.js';
import { PlaceOpeningHour } from '../src/places/place-opening-hour.entity.js';
import { Place } from '../src/places/place.entity.js';
import { ItineraryItem } from '../src/trips/itinerary-item.entity.js';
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
  const extraTrips: string[] = [];
  const templates: string[] = [];
  const holidays: string[] = [];
  const tokens = new Map<string, string>();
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
        if (extraTrips.length) await database.manager.delete(Trip, extraTrips);
        await database.manager.delete(Trip, tripId);
        await database.manager.delete(Trip, otherTripId);
        if (templates.length)
          await database.manager.delete(ItineraryTemplate, templates);
        if (holidays.length)
          await database.manager.delete(HolidayPeriod, holidays);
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
    const cached = tokens.get(account.userId);
    if (cached) return cached;
    const response = await request(app.getHttpServer())
      .post('/test-auth/login')
      .send({ email: account.email, password: account.password })
      .expect(200);
    const token = `Bearer ${response.body.accessToken as string}`;
    tokens.set(account.userId, token);
    return token;
  }

  async function additionalTrip(startDate: string | null = null) {
    const id = randomUUID();
    extraTrips.push(id);
    await database.manager.insert(Trip, {
      id,
      title: 'Lịch kiểm thử bổ sung',
      destinationId,
      daysCount: 3,
      startDate,
    });
    await database.manager.insert(TripMember, [
      {
        tripId: id,
        userId: owner.userId,
        displayName: 'Chủ chuyến mẫu',
        role: TripMemberRole.Owner,
      },
      { tripId: id, userId: member.userId, displayName: 'Thành viên mẫu' },
    ]);
    return id;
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
    const ownerMember = await database.manager.findOneByOrFail(TripMember, {
      tripId,
      userId: owner.userId,
    });
    const ownerDetail = await api
      .get(`/trips/${tripId}`)
      .set('Authorization', ownerToken)
      .expect(200);
    expect(ownerDetail.body.currentMemberId).toBe(ownerMember.id);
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
    expect(detail.body.currentMemberId).toBe(placeholder);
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

  it('applies only matching published templates and copies itinerary without private records', async () => {
    const api = request(app.getHttpServer());
    const selectedTrip = await additionalTrip();
    const ownerToken = await authorization(owner);
    const memberToken = await authorization(member);
    const published = randomUUID();
    const draft = randomUUID();
    const otherDays = randomUUID();
    const templateItemId = randomUUID();
    templates.push(published, draft, otherDays);
    await database.manager.insert(ItineraryTemplate, [
      {
        id: published,
        slug: published,
        title: 'Mẫu công bố đúng ngày',
        destinationId,
        daysCount: 3,
        status: TemplateStatus.Published,
      },
      {
        id: draft,
        slug: draft,
        title: 'Mẫu nháp',
        destinationId,
        daysCount: 3,
      },
      {
        id: otherDays,
        slug: otherDays,
        title: 'Mẫu khác số ngày',
        destinationId,
        daysCount: 2,
        status: TemplateStatus.Published,
      },
    ]);
    await database.manager.insert(ItineraryTemplateItem, {
      id: templateItemId,
      templateId: published,
      dayIndex: 3,
      position: 0,
      title: 'Hoạt động mẫu',
      note: 'Ghi chú mẫu',
      estCostPerPerson: 500,
    });
    const base = `/trips/${selectedTrip}`;
    const list = await api
      .get(`${base}/itinerary-templates`)
      .set('Authorization', memberToken)
      .expect(200);
    expect(list.body).toMatchObject([
      {
        id: published,
        items: [{ id: templateItemId, dayIndex: 3, estCostPerPerson: 500 }],
      },
    ]);
    await api
      .post(`${base}/itinerary/from-template`)
      .set('Authorization', memberToken)
      .send({ templateId: published })
      .expect(403);
    await api
      .post(`${base}/itinerary/from-template`)
      .set('Authorization', ownerToken)
      .send({ templateId: draft })
      .expect(404);
    await api
      .post(`${base}/itinerary/from-template`)
      .set('Authorization', ownerToken)
      .send({ templateId: otherDays })
      .expect(409);
    const applied = await api
      .post(`${base}/itinerary/from-template`)
      .set('Authorization', ownerToken)
      .send({ templateId: published })
      .expect(201);
    const itemId = (applied.body as { id: string }[])[0].id;
    expect(
      await database.manager.findOneByOrFail(ItineraryItem, { id: itemId }),
    ).toMatchObject({ sourceTemplateItemId: templateItemId });
    expect(
      await database.manager.findOneByOrFail(Trip, { id: selectedTrip }),
    ).toMatchObject({ sourceTemplateId: published });
    await api
      .post(`${base}/itinerary/from-template`)
      .set('Authorization', ownerToken)
      .send({ templateId: published })
      .expect(409);

    await api
      .patch(`${base}/itinerary/${itemId}`)
      .set('Authorization', ownerToken)
      .send({ note: 'Ghi chú nhóm riêng', estCostPerPerson: 620 })
      .expect(200);
    await api
      .post(`${base}/copy`)
      .set('Authorization', memberToken)
      .send({ title: 'Không được phép' })
      .expect(403);
    await api
      .post(`${base}/copy`)
      .set('Authorization', ownerToken)
      .send({ title: 'Không đủ ngày', daysCount: 2 })
      .expect(409);
    await api
      .post(`${base}/copy`)
      .set('Authorization', ownerToken)
      .send({ title: 'Sai ngày', startDate: '2040-02-31' })
      .expect(400);
    const copied = await api
      .post(`${base}/copy`)
      .set('Authorization', ownerToken)
      .send({ title: 'Bản sao', daysCount: 4, startDate: '2040-11-09' })
      .expect(201);
    const copyId = copied.body.id as string;
    extraTrips.push(copyId);
    expect(
      await database.manager.findOneByOrFail(Trip, { id: copyId }),
    ).toMatchObject({
      sourceTripId: selectedTrip,
      sourceTemplateId: null,
      startDate: '2040-11-09',
    });
    const newItems = await api
      .get(`/trips/${copyId}/itinerary`)
      .set('Authorization', ownerToken)
      .expect(200);
    expect(newItems.body).toMatchObject([
      { dayIndex: 3, position: 0, note: null, estCostPerPerson: 620 },
    ]);
    await api
      .get(`/trips/${copyId}`)
      .set('Authorization', memberToken)
      .expect(404);
    expect(
      await database.manager.findOneByOrFail(ItineraryTemplateItem, {
        id: templateItemId,
      }),
    ).toMatchObject({ note: 'Ghi chú mẫu', estCostPerPerson: 500 });
  });

  it('limits item feedback to members and lets only the author edit or remove a comment', async () => {
    const api = request(app.getHttpServer());
    const selectedTrip = await additionalTrip();
    const ownerToken = await authorization(owner);
    const memberToken = await authorization(member);
    const outsiderToken = await authorization(outsider);
    const add = await api
      .post(`/trips/${selectedTrip}/itinerary`)
      .set('Authorization', ownerToken)
      .send({ dayIndex: 1, placeId })
      .expect(201);
    const path = `/trips/${selectedTrip}/itinerary/${add.body.id as string}`;
    await api
      .get(`${path}/feedback`)
      .set('Authorization', outsiderToken)
      .expect(404);
    await api
      .put(`${path}/vote`)
      .set('Authorization', memberToken)
      .send({ value: 2 })
      .expect(400);
    await api
      .put(`${path}/vote`)
      .set('Authorization', memberToken)
      .send({ value: 1 })
      .expect(204);
    await api
      .put(`${path}/vote`)
      .set('Authorization', memberToken)
      .send({ value: -1 })
      .expect(204);
    await api
      .get(`${path}/feedback`)
      .set('Authorization', memberToken)
      .expect(200, { yes: 0, no: 1, myVote: -1, comments: [] });
    await api
      .put(`${path}/vote`)
      .set('Authorization', memberToken)
      .send({ value: null })
      .expect(204);
    await api
      .post(`${path}/comments`)
      .set('Authorization', memberToken)
      .send({ body: '  ' })
      .expect(400);
    const created = await api
      .post(`${path}/comments`)
      .set('Authorization', memberToken)
      .send({ body: 'Chọn lúc ít đông' })
      .expect(201);
    const commentPath = `${path}/comments/${created.body.id as string}`;
    await api
      .patch(commentPath)
      .set('Authorization', ownerToken)
      .send({ body: 'Sửa hộ' })
      .expect(403);
    await api
      .patch(commentPath)
      .set('Authorization', memberToken)
      .send({ body: 'Đổi giờ xuất phát' })
      .expect(200);
    const feedback = await api
      .get(`${path}/feedback`)
      .set('Authorization', ownerToken)
      .expect(200);
    expect(feedback.body).toMatchObject({
      yes: 0,
      no: 0,
      myVote: null,
      comments: [{ body: 'Đổi giờ xuất phát', editable: false }],
    });
    await api.delete(commentPath).set('Authorization', memberToken).expect(204);
    await database.manager.update(Trip, selectedTrip, {
      status: TripStatus.Finalized,
      finalizedAt: new Date(),
    });
    await api
      .post(`${path}/comments`)
      .set('Authorization', memberToken)
      .send({ body: 'Sau khi chốt' })
      .expect(403);
    await api
      .get(`${path}/feedback`)
      .set('Authorization', memberToken)
      .expect(200, { yes: 0, no: 0, myVote: null, comments: [] });
  });

  it('shows each holiday overlapping the inclusive trip dates and hides rates without a source', async () => {
    const api = request(app.getHttpServer());
    const memberToken = await authorization(member);
    const selectedTrip = await additionalTrip();
    const path = `/trips/${selectedTrip}/holiday-advisories`;
    await api
      .get(path)
      .set('Authorization', memberToken)
      .expect(200, { hasStartDate: false, periods: [] });
    await database.manager.update(Trip, selectedTrip, {
      startDate: '2039-04-26',
    });
    holidays.push(randomUUID(), randomUUID(), randomUUID());
    await database.manager.insert(HolidayPeriod, [
      {
        id: holidays[0],
        name: 'Giao tại đầu chuyến',
        startsOn: '2039-04-24',
        endsOn: '2039-04-26',
        surchargePercentMin: 10,
        sourceUrl: 'https://example.test/lich-le',
      },
      {
        id: holidays[1],
        name: 'Giao tại cuối chuyến',
        startsOn: '2039-04-28',
        endsOn: '2039-04-29',
        surchargePercentMax: 20,
      },
      {
        id: holidays[2],
        name: 'Ngoài chuyến',
        startsOn: '2039-04-29',
        endsOn: '2039-05-02',
      },
    ]);
    const advisory = await api
      .get(path)
      .set('Authorization', memberToken)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(advisory.body).toMatchObject({
      hasStartDate: true,
      periods: [
        { id: holidays[0], surchargePercentMin: 10 },
        { id: holidays[1], surchargePercentMax: null, sourceUrl: null },
      ],
    });
  });
});
