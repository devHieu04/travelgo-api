import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import {
  TemplateStatus,
  TripMemberRole,
  TripStatus,
} from '../database/enums.js';
import { ItineraryTemplateItem } from '../itinerary-templates/itinerary-template-item.entity.js';
import { ItineraryTemplate } from '../itinerary-templates/itinerary-template.entity.js';
import { ItineraryItem } from './itinerary-item.entity.js';
import {
  lockedTrip,
  memberFor,
  readPayload,
  requireId,
} from './trip-access.js';
import { TripMember } from './trip-member.entity.js';
import { Trip } from './trip.entity.js';

const order = { dayIndex: 'ASC', position: 'ASC', id: 'ASC' } as const;

function itemFields(item: ItineraryItem | ItineraryTemplateItem) {
  const {
    dayIndex,
    position,
    title,
    placeId,
    startTime,
    durationMinutes,
    estCostPerPerson,
  } = item;
  return {
    dayIndex,
    position,
    title,
    placeId,
    startTime,
    durationMinutes,
    estCostPerPerson,
  };
}

function dateInput(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith('0000')
  )
    throw new BadRequestException('Ngày khởi hành không hợp lệ.');
  const day = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(day.valueOf()) || day.toISOString().slice(0, 10) !== value)
    throw new BadRequestException('Ngày khởi hành không hợp lệ.');
  return value;
}

@Injectable()
export class ItinerarySourcesService {
  constructor(private readonly database: DataSource) {}

  async templates(tripId: string, userId: string) {
    const manager = this.database.manager;
    await memberFor(manager, tripId, userId);
    const trip = await manager.findOneBy(Trip, { id: tripId });
    if (!trip) throw new NotFoundException('Không tìm thấy chuyến đi.');
    if (!trip.destinationId) return [];
    const templates = await manager.find(ItineraryTemplate, {
      where: {
        destinationId: trip.destinationId,
        daysCount: trip.daysCount,
        status: TemplateStatus.Published,
      },
      order: { title: 'ASC', id: 'ASC' },
    });
    if (!templates.length) return [];
    const items = await manager.find(ItineraryTemplateItem, {
      where: { templateId: In(templates.map(({ id }) => id)) },
      order,
    });
    const byTemplate = new Map<string, ItineraryTemplateItem[]>();
    for (const item of items) {
      const group = byTemplate.get(item.templateId) ?? [];
      group.push(item);
      byTemplate.set(item.templateId, group);
    }
    return templates.map(
      ({ id, title, summary, daysCount, estCostPerPerson }) => ({
        id,
        title,
        summary,
        daysCount,
        estCostPerPerson,
        items: (byTemplate.get(id) ?? []).map((item) => ({
          id: item.id,
          ...itemFields(item),
          note: item.note,
        })),
      }),
    );
  }

  async applyTemplate(tripId: string, userId: string, body: unknown) {
    const templateId = requireId(readPayload(body, ['templateId']).templateId);
    return this.database.transaction(async (manager) => {
      const trip = await lockedTrip(manager, tripId);
      const member = await memberFor(manager, tripId, userId);
      if (
        member.role !== TripMemberRole.Owner ||
        trip.status !== TripStatus.Planning
      )
        throw new ForbiddenException(
          'Chỉ chủ chuyến đang lập kế hoạch được áp dụng lịch trình mẫu.',
        );
      const template = await manager.findOneBy(ItineraryTemplate, {
        id: templateId,
        status: TemplateStatus.Published,
      });
      if (!template)
        throw new NotFoundException('Không tìm thấy lịch trình mẫu.');
      if (
        template.destinationId !== trip.destinationId ||
        template.daysCount !== trip.daysCount ||
        trip.sourceTripId ||
        trip.sourceTemplateId ||
        (await manager.existsBy(ItineraryItem, { tripId }))
      ) {
        throw new ConflictException(
          'Chỉ áp dụng mẫu phù hợp vào chuyến có lịch trống và chưa có nguồn.',
        );
      }
      const items = await manager.find(ItineraryTemplateItem, {
        where: { templateId },
        order,
      });
      if (
        !items.length ||
        items.some(({ dayIndex }) => dayIndex < 1 || dayIndex > trip.daysCount)
      )
        throw new ConflictException(
          'Lịch trình mẫu chưa có các mục ngày hợp lệ.',
        );
      const created = await manager.save(
        items.map((item) =>
          manager.create(ItineraryItem, {
            ...itemFields(item),
            tripId,
            note: item.note,
            sourceTemplateItemId: item.id,
            createdByMemberId: member.id,
          }),
        ),
      );
      await manager.update(
        Trip,
        { id: tripId },
        { sourceTemplateId: templateId },
      );
      return created.map((item) => ({
        id: item.id,
        ...itemFields(item),
        note: item.note,
      }));
    });
  }

  async copyTrip(tripId: string, userId: string, body: unknown) {
    const { title, startDate, daysCount } = readPayload(body, [
      'title',
      'startDate',
      'daysCount',
    ]);
    if (
      typeof title !== 'string' ||
      !title.trim() ||
      Array.from(title.trim()).length > 200 ||
      (daysCount !== undefined &&
        (typeof daysCount !== 'number' ||
          !Number.isInteger(daysCount) ||
          daysCount < 1 ||
          daysCount > 30))
    ) {
      throw new BadRequestException(
        'Tên hoặc số ngày của chuyến mới không hợp lệ.',
      );
    }
    const start = dateInput(startDate);
    return this.database.transaction(async (manager) => {
      const source = await lockedTrip(manager, tripId);
      const member = await memberFor(manager, tripId, userId);
      if (member.role !== TripMemberRole.Owner)
        throw new ForbiddenException(
          'Chỉ chủ chuyến nguồn được sao chép lịch trình.',
        );
      const days = daysCount ?? source.daysCount;
      const items = await manager.find(ItineraryItem, {
        where: { tripId },
        order,
      });
      if (items.some(({ dayIndex }) => dayIndex > days))
        throw new ConflictException(
          'Số ngày mới không đủ để giữ các mục lịch trình.',
        );
      const trip = await manager.save(
        manager.create(Trip, {
          title: title.trim(),
          destinationId: source.destinationId,
          startDate: start,
          daysCount: days,
          sourceTripId: source.id,
        }),
      );
      const owner = await manager.save(
        manager.create(TripMember, {
          tripId: trip.id,
          userId,
          displayName: member.displayName,
          role: TripMemberRole.Owner,
          joinedAt: new Date(),
        }),
      );
      if (items.length)
        await manager.insert(
          ItineraryItem,
          items.map((item) => ({
            ...itemFields(item),
            tripId: trip.id,
            createdByMemberId: owner.id,
          })),
        );
      return { id: trip.id };
    });
  }
}
