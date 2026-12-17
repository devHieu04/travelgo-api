import { randomUUID } from 'node:crypto';
import { it, vi, expect } from 'vitest';
import { Place } from '../src/places/place.entity.js';
import { Destination } from '../src/places/destination.entity.js';
import { Region } from '../src/database/enums.js';
import { AdminAudit } from '../src/admin/admin.entity.js';
import { group } from './group.js';

it('guards operations, verifies sources, resolves reports and revokes sessions', async () => {
  const root = randomUUID(),
    op = randomUUID();
  vi.stubEnv('TRAVELGO_ADMIN_KEY', root);
  vi.stubEnv('TRAVELGO_OPERATOR_KEY', op);
  const g = await group();
  const { api, owner, database } = g;
  const destinationId = randomUUID();
  try {
    await database.manager.insert(Destination, {
      id: destinationId,
      slug: destinationId,
      name: 'Admin test',
      region: Region.Central,
      province: 'Đà Nẵng',
    });
    await api().get('/admin/api').expect(401);
    await api().get('/admin/api').set('Authorization', owner.auth).expect(401);
    const body = {
      name: 'Test',
      address: 'Đà Nẵng',
      kind: 'cafe',
      destinationId,
      latitude: 16,
      longitude: 108,
      sourceUrl: 'https://example.org/place',
      verified: true,
      rating: 4.5,
      priceMin: 10000,
      priceMax: 50000,
    };
    const { body: place } = await api()
      .post('/admin/api/places')
      .set('Authorization', 'Bearer ' + op)
      .send(body)
      .expect(201);
    const id = place.id as string;
    const view = await api()
      .get('/places/' + id)
      .expect(200);
    expect(view.body.dataVerifiedAt).toBeTruthy();
    await api()
      .post('/places/' + id + '/reports')
      .set('Authorization', owner.auth)
      .send({ reason: 'Sai tọa độ' })
      .expect(201);
    const summary = await api()
      .get('/admin/api')
      .set('Authorization', 'Bearer ' + op)
      .expect(200);
    const report = (
      summary.body.reports as { id: string; placeId: string }[]
    ).find((r) => r.placeId === id)!;
    await api()
      .post('/admin/api/reports/' + report.id + '/resolve')
      .set('Authorization', 'Bearer ' + op)
      .expect(201);
    const disable = (key: string) =>
      api()
        .post('/admin/api/users/' + owner.id)
        .set('Authorization', 'Bearer ' + key)
        .send({ role: 'user', disabled: true });
    await disable(op).expect(403);
    await disable(root).expect(201);
    await api().get('/me').set('Authorization', owner.auth).expect(401);
    for (const target of [owner.id, id, report.id])
      await database.manager.delete(AdminAudit, { target });
  } finally {
    await database.manager.delete(Place, { destinationId });
    await database.manager.delete(Destination, destinationId);
    await g.close();
    vi.unstubAllEnvs();
  }
});
