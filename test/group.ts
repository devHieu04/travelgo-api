import request from 'supertest';
import { createTestApp, createTestUser } from './helpers.js';
import { Trip } from '../src/trips/trip.entity.js';
import { User } from '../src/users/user.entity.js';
export async function group() {
  const { app, database } = await createTestApp();
  const owner = await createTestUser(app, 'Linh');
  const guest = await createTestUser(app, 'Minh');
  const outsider = await createTestUser(app, 'Người ngoài');
  const api = () => request(app.getHttpServer());
  const trip = (
    await api()
      .post('/trips')
      .set('Authorization', owner.auth)
      .send({ title: 'Đà Nẵng', daysCount: 3 })
      .expect(201)
  ).body as { id: string; currentMemberId: string };
  const base = '/trips/' + trip.id;
  const invite = await api()
    .post(base + '/invites')
    .set('Authorization', owner.auth)
    .send({})
    .expect(201);
  const accepted = await api()
    .post('/invites/accept')
    .set('Authorization', guest.auth)
    .send({ token: invite.body.token })
    .expect(200);
  const guestId = accepted.body.memberId as string;
  return {
    app,
    database,
    owner,
    guest,
    outsider,
    api,
    base,
    trip,
    guestId,
    async close() {
      await database.manager.delete(Trip, trip.id);
      await database.manager.delete(User, [owner.id, guest.id, outsider.id]);
      await app.close();
    },
  };
}
