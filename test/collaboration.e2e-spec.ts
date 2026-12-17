import { expect, it } from 'vitest';
import { Poll } from '../src/collaboration/collaboration.entity.js';
import { group } from './group.js';
it('authorizes editors, counts only the latest vote, protects notices and decisions', async () => {
  const g = await group();
  const { api, base, owner, guest, guestId, outsider } = g;
  try {
    const post = (body: object, auth = guest.auth) =>
      api()
        .post(base + '/collaboration')
        .set('Authorization', auth)
        .send(body);
    const poll = {
      action: 'poll',
      title: 'Đi đâu?',
      choices: ['Biển', 'Phố cổ'],
      hours: 1,
    };
    await post({ action: 'suggest', title: 'Biển' }).expect(201);
    await post(poll).expect(403);
    const role = { action: 'role', role: 'editor', memberId: guestId };
    await post(role).expect(403);
    await post(role, owner.auth).expect(201);
    const add = () =>
      api()
        .post(base + '/itinerary')
        .set('Authorization', guest.auth)
        .send({ title: 'Biển', dayIndex: 1 });
    await add().expect(201);
    const pollId = (await post(poll).expect(201)).body.id as string;
    const vote = { action: 'vote', pollId, index: 0 };
    await post(vote).expect(201);
    await post({ ...vote, index: 1 }).expect(201);
    const read = () =>
      api()
        .get(base + '/polls')
        .set('Authorization', guest.auth)
        .expect(200);
    expect((await read()).body[0].counts).toEqual([0, 1]);
    const decide = { ...vote, action: 'decide' };
    await post(decide).expect(403);
    await g.database.manager.update(Poll, pollId, { deadline: new Date(0) });
    await post(vote).expect(409);
    await post(decide, owner.auth).expect(201);
    await post(vote).expect(409);
    await post({ ...role, role: 'member' }, owner.auth).expect(201);
    await add().expect(403);
    const notices = await api()
      .get('/notifications')
      .set('Authorization', guest.auth)
      .expect(200);
    const id = notices.body[0].id as string;
    await api()
      .post('/notifications/' + id + '/read')
      .set('Authorization', outsider.auth)
      .expect(404);
    await api()
      .post('/notifications/' + id + '/read')
      .set('Authorization', guest.auth)
      .expect(201);
  } finally {
    await g.close();
  }
});
