import { randomUUID } from 'node:crypto';
import { it, expect, vi } from 'vitest';
import sharp from 'sharp';
import { group } from './group.js';
it('isolates private photos and limits the lifetime of shared positions', async () => {
  const g = await group();
  const { owner, guest, outsider, base, api } = g;
  try {
    const path = base + '/memories';
    const image = await sharp({
      create: { width: 16, height: 16, channels: 3, background: 'blue' },
    })
      .jpeg()
      .toBuffer();
    const entry = {
      id: randomUUID(),
      day: 1,
      shared: false,
      text: 'Biển xanh',
      photo: image.toString('base64'),
    };
    const add = (body: object) =>
      api().post(path).set('Authorization', owner.auth).send(body);
    await add({ ...entry, photo: 'not an image' }).expect(400);
    await add(entry).expect(201);
    await add(entry).expect(201);
    const read = (auth: string) =>
      api().get(path).set('Authorization', auth).expect(200);
    expect((await read(guest.auth)).body).toEqual([]);
    expect((await read(owner.auth)).body).toHaveLength(1);
    const id = randomUUID();
    await add({ ...entry, id, shared: true }).expect(201);
    expect((await read(guest.auth)).body).toHaveLength(1);
    await api()
      .delete(path + '/' + id)
      .set('Authorization', guest.auth)
      .expect(404);
    await api()
      .delete(path + '/' + id)
      .set('Authorization', owner.auth)
      .expect(200);
    const url = base + '/locations';
    const share = (args: object) =>
      api()
        .post(url)
        .set('Authorization', guest.auth)
        .send({ latitude: 16, longitude: 108, ...args });
    await share({ minutes: 61 }).expect(400);
    const start = await share({ minutes: 60 }).expect(201);
    await api().get(url).set('Authorization', outsider.auth).expect(404);
    const positions = () =>
      api().get(url).set('Authorization', owner.auth).expect(200);
    expect((await positions()).body).toHaveLength(1);
    await api().delete(url).set('Authorization', guest.auth).expect(200);
    await share({ id: start.body.id }).expect(409);
    expect((await positions()).body).toEqual([]);
    await share({ minutes: 15 }).expect(201);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000);
    expect((await positions()).body).toEqual([]);
  } finally {
    vi.restoreAllMocks();
    await g.close();
  }
});
