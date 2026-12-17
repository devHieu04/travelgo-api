import { notify } from '../collaboration/notify.js';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import { TripMemberRole, TripStatus } from '../database/enums.js';
import { Place } from '../places/place.entity.js';
import { ItineraryItem } from './itinerary-item.entity.js';
import { PackingItem } from './packing-item.entity.js';
import {
  lockedTrip,
  memberFor,
  readPayload,
  requireId,
} from './trip-access.js';
import { MAX_MONEY } from './trip-input.js';
import { TripMember } from './trip-member.entity.js';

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
    address: item.place?.address ?? null,
    latitude: item.place?.latitude ?? null,
    longitude: item.place?.longitude ?? null,
    // Postgres TIME trả "09:00:00"; API luôn trả "09:00".
    startTime: startTime ? startTime.slice(0, 5) : null,
    durationMinutes,
    estCostPerPerson,
    note,
  };
}

function packingView(item: PackingItem) {
  const { id, title, assigneeMemberId, isPacked, position } = item;
  return { id, title, assigneeMemberId, isPacked, position };
}

async function packingAssignee(
  manager: EntityManager,
  tripId: string,
  value: unknown,
): Promise<string | null> {
  if (value === undefined || value === null) return null;
  const id = requireId(value);
  const member = await manager.findOneBy(TripMember, {
    id,
    tripId,
    removedAt: IsNull(),
  });
  if (!member)
    throw new BadRequestException('Người mang phải thuộc chuyến này.');
  return id;
}

function itemTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.trim() : '';
  if (!title || Array.from(title).length > 200)
    throw new BadRequestException('Tên hoạt động phải có từ 1 đến 200 ký tự.');
  return title;
}

function packingTitle(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    Array.from(value.trim()).length > 200
  ) {
    throw new BadRequestException('Tên đồ dùng phải có từ 1 đến 200 ký tự.');
  }
  return value.trim();
}

@Injectable()
export class TripItemsService {
  constructor(private readonly db: DataSource) {}

  async itinerary(tripId: string, userId: string) {
    await memberFor(this.db.manager, tripId, userId);
    const items = await this.db.manager.find(ItineraryItem, {
      where: { tripId },
      relations: { place: true },
      order: { dayIndex: 'ASC', position: 'ASC', id: 'ASC' },
    });
    return items.map(itineraryView);
  }

  /** Thêm một hoạt động cuối ngày: từ danh mục (`placeId`) hoặc tự nhập (`title`). */
  async addItineraryPlace(tripId: string, userId: string, body: unknown) {
    const input = readPayload(body, ['dayIndex', 'placeId', 'title']);
    if ('placeId' in input === 'title' in input)
      throw new BadRequestException(
        'Chọn một địa điểm hoặc nhập tên hoạt động.',
      );
    const placeId = 'placeId' in input ? requireId(input.placeId) : null;
    const customTitle = 'title' in input ? itemTitle(input.title) : null;
    return this.db.transaction(async (manager) => {
      const { trip, owner } = await this.plannerOf(manager, tripId, userId);
      const dayIndex = integer(
        input.dayIndex,
        1,
        trip.daysCount,
        'Ngày không nằm trong chuyến.',
      );
      let title = customTitle ?? '';
      let durationMinutes: number | null = null;
      if (placeId) {
        const place = await manager.findOneBy(Place, { id: placeId });
        if (!place)
          throw new NotFoundException('Không còn địa điểm này trong danh mục.');
        title = place.name;
        durationMinutes = place.typicalDurationMinutes;
      }
      const previous = await manager.findOne(ItineraryItem, {
        where: { tripId, dayIndex },
        order: { position: 'DESC' },
      });
      const item = manager.create(ItineraryItem, {
        tripId,
        placeId,
        dayIndex,
        title,
        position: (previous?.position ?? -1) + 1,
        durationMinutes,
        createdByMemberId: owner.id,
      });
      return itineraryView(await manager.save(item));
    });
  }

  /** Xoá hoạt động; phiếu bầu và bình luận của nó bị xoá theo. */
  async removeItinerary(tripId: string, itemId: string, userId: string) {
    await this.db.transaction(async (manager) => {
      await this.plannerOf(manager, tripId, userId);
      const item = await manager.findOneBy(ItineraryItem, {
        id: itemId,
        tripId,
      });
      if (!item) throw new NotFoundException('Không tìm thấy mục lịch trình.');
      await manager.delete(ItineraryItem, { id: itemId, tripId });
      const rest = await manager.find(ItineraryItem, {
        where: { tripId, dayIndex: item.dayIndex },
        order: { position: 'ASC', id: 'ASC' },
      });
      for (const [index, entry] of rest.entries()) entry.position = index;
      await manager.save(rest);
    });
  }

  private async plannerOf(
    manager: EntityManager,
    tripId: string,
    userId: string,
  ) {
    // Kiểm tra tư cách thành viên trước khi khoá dòng chuyến.
    await memberFor(manager, tripId, userId);
    const trip = await lockedTrip(manager, tripId);
    const owner = await memberFor(manager, tripId, userId);
    if (
      owner.role === TripMemberRole.Member ||
      trip.status !== TripStatus.Planning
    )
      throw new ForbiddenException(
        'Chỉ chủ chuyến hoặc biên tập viên đang lập kế hoạch được sửa lịch trình.',
      );
    await notify(
      manager,
      tripId,
      'trip',
      owner.displayName + ' cập nhật lịch trình.',
    );
    return { trip, owner };
  }

  async editItinerary(
    tripId: string,
    itemId: string,
    userId: string,
    body: unknown,
  ) {
    const input = readPayload(body, [
      'title',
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
      const { trip } = await this.plannerOf(manager, tripId, userId);
      const item = await manager.findOneBy(ItineraryItem, {
        id: itemId,
        tripId,
      });
      if (!item) throw new NotFoundException('Không tìm thấy mục lịch trình.');
      if ('title' in input) item.title = itemTitle(input.title);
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
                MAX_MONEY,
                'Dự trù phải từ 0 đến 1.000.000.000.000 đ.',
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

  async packing(tripId: string, userId: string) {
    await memberFor(this.db.manager, tripId, userId);
    const list = await this.db.manager.find(PackingItem, {
      where: { tripId },
      order: { position: 'ASC', id: 'ASC' },
    });
    return list.map(packingView);
  }

  async addPacking(tripId: string, userId: string, body: unknown) {
    const input = readPayload(body, ['title', 'assigneeMemberId']);
    const title = packingTitle(input.title);
    return this.db.transaction(async (manager) => {
      const member = await memberFor(manager, tripId, userId);
      const trip = await lockedTrip(manager, tripId);
      if (
        trip.status === TripStatus.Cancelled ||
        member.role !== TripMemberRole.Owner
      )
        throw new ForbiddenException(
          'Bạn không được thêm hành lý cho chuyến này.',
        );
      const assigneeMemberId = await packingAssignee(
        manager,
        tripId,
        input.assigneeMemberId,
      );
      const previous = await manager.findOne(PackingItem, {
        where: { tripId },
        order: { position: 'DESC' },
      });
      return packingView(
        await manager.save(
          manager.create(PackingItem, {
            tripId,
            title,
            assigneeMemberId,
            position: (previous?.position ?? -1) + 1,
          }),
        ),
      );
    });
  }

  async editPacking(
    tripId: string,
    itemId: string,
    userId: string,
    body: unknown,
  ) {
    const input = readPayload(body, [
      'title',
      'assigneeMemberId',
      'isPacked',
      'position',
    ]);
    const fields = Object.keys(input);
    if (!fields.length)
      throw new BadRequestException('Chưa có thay đổi hành lý.');
    return this.db.transaction(async (manager) => {
      const member = await memberFor(manager, tripId, userId);
      const trip = await lockedTrip(manager, tripId);
      const item = await manager.findOneBy(PackingItem, { id: itemId, tripId });
      if (!item) throw new NotFoundException('Không tìm thấy đồ dùng.');
      if (
        trip.status === TripStatus.Cancelled ||
        (member.role !== TripMemberRole.Owner &&
          (item.assigneeMemberId !== member.id ||
            fields.length !== 1 ||
            fields[0] !== 'isPacked'))
      ) {
        throw new ForbiddenException('Bạn không được sửa đồ dùng này.');
      }
      if ('title' in input) item.title = packingTitle(input.title);
      if ('assigneeMemberId' in input)
        item.assigneeMemberId = await packingAssignee(
          manager,
          tripId,
          input.assigneeMemberId,
        );
      if ('isPacked' in input) {
        if (typeof input.isPacked !== 'boolean')
          throw new BadRequestException('Trạng thái hành lý không hợp lệ.');
        item.isPacked = input.isPacked;
      }
      if ('position' in input) {
        // Chèn vào vị trí mới và đánh số lại cả danh sách để không trùng.
        const others = (
          await manager.find(PackingItem, {
            where: { tripId },
            order: { position: 'ASC', id: 'ASC' },
          })
        ).filter(({ id }) => id !== item.id);
        const position = integer(
          input.position,
          0,
          others.length,
          'Thứ tự không hợp lệ.',
        );
        others.splice(position, 0, item);
        for (const [index, entry] of others.entries()) entry.position = index;
        await manager.save(others);
        return packingView(item);
      }
      return packingView(await manager.save(item));
    });
  }

  async removePacking(tripId: string, itemId: string, userId: string) {
    await this.db.transaction(async (manager) => {
      const member = await memberFor(manager, tripId, userId);
      const trip = await lockedTrip(manager, tripId);
      if (
        trip.status === TripStatus.Cancelled ||
        member.role !== TripMemberRole.Owner
      )
        throw new ForbiddenException('Chỉ chủ chuyến được xoá đồ dùng.');
      const deleted = await manager.delete(PackingItem, { id: itemId, tripId });
      if (!deleted.affected)
        throw new NotFoundException('Không tìm thấy đồ dùng.');
      const rest = await manager.find(PackingItem, {
        where: { tripId },
        order: { position: 'ASC', id: 'ASC' },
      });
      for (const [index, entry] of rest.entries()) entry.position = index;
      await manager.save(rest);
    });
  }
}
