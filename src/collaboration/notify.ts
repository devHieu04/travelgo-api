import { IsNull, Not, type EntityManager } from 'typeorm';
import { TripMember } from '../trips/trip-member.entity.js';
import { Notice } from './collaboration.entity.js';

export async function notify(
  m: EntityManager,
  tripId: string,
  screen: Notice['screen'],
  text: string,
) {
  const members = await m.findBy(TripMember, {
    tripId,
    removedAt: IsNull(),
    userId: Not(IsNull()),
  });
  if (members.length)
    await m.insert(
      Notice,
      members.map((member) => ({ tripId, memberId: member.id, text, screen })),
    );
}
