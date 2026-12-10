import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TripMemberRole, TripStatus } from '../database/enums.js';
import { Place } from '../places/place.entity.js';
import { ItineraryItem } from './itinerary-item.entity.js';
import {
  lockedTrip,
  memberFor,
  readPayload,
  requireId,
} from './trip-access.js';

function integer(
  value: unknown,
  min: number,
  max: number,
  message: string,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    throw new BadRequestException(message);
  return value;
}

function itineraryView(item: ItineraryItem) {
  const {
    id,
    dayIndex,
    position,
    placeId,
    title,
    startTime,
    durationMinutes,
    estCostPerPerson,
    note,
  } = item;
  return {
    id,
    dayIndex,
    position,
    placeId,
    title,
    startTime,
    durationMinutes,
    estCostPerPerson,
    note,
  };
}

@Injectable()
export class TripItemsService {
  constructor(private readonly db: DataSource) {}

  async itinerary(tripId: string, userId: string) {
    await memberFor(this.db.manager, tripId, userId);
    const items = await this.db.manager.find(ItineraryItem, {
      where: { tripId },
      order: { dayIndex: 'ASC', position: 'ASC', id: 'ASC' },
    });
    return items.map(itineraryView);
  }

  async addItineraryPlace(tripId: string, userId: string, body: unknown) {
    const input = readPayload(body, ['dayIndex', 'placeId']);
    const placeId = requireId(input.placeId);
    return this.db.transaction(async (manager) => {
      const trip = await lockedTrip(manager, tripId);
      const owner = await memberFor(manager, tripId, userId);
      if (
        owner.role !== TripMemberRole.Owner ||
        trip.status !== TripStatus.Planning
      )
        throw new ForbiddenException(
          'Chỉ chủ chuyến đang lập kế hoạch được sửa lịch trình.',
        );
      const dayIndex = integer(
        input.dayIndex,
        1,
        trip.daysCount,
        'Ngày không nằm trong chuyến.',
      );
      const place = await manager.findOneBy(Place, { id: placeId });
      if (!place)
        throw new NotFoundException('Không còn địa điểm này trong danh mục.');
      const previous = await manager.findOne(ItineraryItem, {
        where: { tripId, dayIndex },
        order: { position: 'DESC' },
      });
      const item = manager.create(ItineraryItem, {
        tripId,
        placeId,
        dayIndex,
        title: place.name,
        position: (previous?.position ?? -1) + 1,
        durationMinutes: place.typicalDurationMinutes,
        createdByMemberId: owner.id,
      });
      return itineraryView(await manager.save(item));
    });
  }

  async editItinerary(
    tripId: string,
    itemId: string,
    userId: string,
    body: unknown,
  ) {
    const input = readPayload(body, [
      'dayIndex',
      'position',
      'startTime',
      'durationMinutes',
      'estCostPerPerson',
      'note',
    ]);
    if (!Object.keys(input).length)
      throw new BadRequestException('Chưa có thay đổi lịch trình.');
    return this.db.transaction(async (manager) => {
      const trip = await lockedTrip(manager, tripId);
      const owner = await memberFor(manager, tripId, userId);
      if (
        owner.role !== TripMemberRole.Owner ||
        trip.status !== TripStatus.Planning
      )
        throw new ForbiddenException(
          'Chỉ chủ chuyến đang lập kế hoạch được sửa lịch trình.',
        );
      const item = await manager.findOneBy(ItineraryItem, {
        id: itemId,
        tripId,
      });
      if (!item) throw new NotFoundException('Không tìm thấy mục lịch trình.');
      if ('startTime' in input) {
        if (
          input.startTime !== null &&
          (typeof input.startTime !== 'string' ||
            !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.startTime))
        )
          throw new BadRequestException('Giờ bắt đầu không hợp lệ.');
        item.startTime = input.startTime;
      }
      if ('durationMinutes' in input)
        item.durationMinutes =
          input.durationMinutes === null
            ? null
            : integer(
                input.durationMinutes,
                1,
                32767,
                'Thời lượng không hợp lệ.',
              );
      if ('estCostPerPerson' in input)
        item.estCostPerPerson =
          input.estCostPerPerson === null
            ? null
            : integer(
                input.estCostPerPerson,
                0,
                Number.MAX_SAFE_INTEGER,
                'Dự trù không hợp lệ.',
              );
      if ('note' in input) {
        if (
          input.note !== null &&
          (typeof input.note !== 'string' || input.note.length > 1000)
        )
          throw new BadRequestException('Ghi chú không hợp lệ.');
        item.note = input.note;
      }
      const destinationDay =
        'dayIndex' in input
          ? integer(
              input.dayIndex,
              1,
              trip.daysCount,
              'Ngày không nằm trong chuyến.',
            )
          : item.dayIndex;
      if (destinationDay !== item.dayIndex || 'position' in input) {
        const readDay = (dayIndex: number) =>
          manager.find(ItineraryItem, {
            where: { tripId, dayIndex },
            order: { position: 'ASC', id: 'ASC' },
          });
        const ordered = (await readDay(destinationDay)).filter(
          ({ id }) => id !== item.id,
        );
        const position =
          'position' in input
            ? integer(input.position, 0, ordered.length, 'Thứ tự không hợp lệ.')
            : ordered.length;
        const previousDay = item.dayIndex;
        item.dayIndex = destinationDay;
        ordered.splice(position, 0, item);
        const previous =
          destinationDay === previousDay
            ? []
            : (await readDay(previousDay)).filter(({ id }) => id !== item.id);
        for (const [index, entry] of ordered.entries()) entry.position = index;
        for (const [index, entry] of previous.entries()) entry.position = index;
        await manager.save([...ordered, ...previous]);
        return itineraryView(item);
      }
      return itineraryView(await manager.save(item));
    });
  }

}
