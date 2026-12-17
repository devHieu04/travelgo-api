import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  type OnModuleDestroy,
} from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import sharp from 'sharp';
import { CurrentUserId } from '../auth/auth.decorators.js';
import { memberFor, readPayload, requireId } from '../trips/trip-access.js';
import { TripMember } from '../trips/trip-member.entity.js';
import { TripMemory } from './memory.entity.js';
import { writeAccess } from '../funds/fund.js';
import { Trip } from '../trips/trip.entity.js';

type Position = {
  id: string;
  latitude: number;
  longitude: number;
  updated: number;
  until: number;
};
async function photo(input: unknown) {
  if (!input) return null;
  if (
    typeof input !== 'string' ||
    input.length > 85000 ||
    !input.startsWith('/9j/')
  )
    throw new BadRequestException('Ảnh JPEG quá lớn hoặc không hợp lệ.');
  try {
    const image = sharp(Buffer.from(input, 'base64'), {
      limitInputPixels: 2_000_000,
      failOn: 'warning',
    });
    if ((await image.metadata()).format !== 'jpeg') throw new Error();
    const data = await image
      .rotate()
      .resize({
        width: 640,
        height: 640,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 72 })
      .toBuffer();
    return data.toString('base64');
  } catch {
    throw new BadRequestException('Không thể đọc ảnh.');
  }
}

@Controller('trips/:tripId')
export class ExperienceController implements OnModuleDestroy {
  constructor(private readonly db: DataSource) {}
  // Only the last fix is held in memory. A failed stop or loss of connectivity expires automatically.
  private readonly live = new Map<string, Position>();
  private readonly timer = setInterval(() => this.prune(), 10000).unref();
  onModuleDestroy() {
    clearInterval(this.timer);
    this.live.clear();
  }
  private prune() {
    const now = Date.now();
    for (const [key, p] of this.live)
      if (p.until <= now || now - p.updated >= 60000) this.live.delete(key);
  }
  @Get('locations')
  @Header('Cache-Control', 'no-store')
  async locations(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    const me = await memberFor(this.db.manager, tripId, userId);
    const members = await this.db.manager.findBy(TripMember, {
      tripId,
      removedAt: IsNull(),
    });
    this.prune();
    return members.flatMap((m) => {
      const point = this.live.get(m.id);
      if (!point) return [];
      const { latitude, longitude, updated, until } = point;
      return [
        {
          name: m.displayName,
          memberId: m.id,
          mine: m.id === me.id,
          latitude,
          longitude,
          updated,
          until,
        },
      ];
    });
  }
  @Post('locations')
  @Header('Cache-Control', 'no-store')
  async publish(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    const { id, latitude, longitude, minutes } = readPayload(body, [
      'id',
      'latitude',
      'longitude',
      'minutes',
    ]);
    if (
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude + longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    )
      throw new BadRequestException();
    const member = await memberFor(this.db.manager, tripId, userId);
    this.prune();
    const existing = this.live.get(member.id);
    const now = Date.now();
    let position: Position;
    if (id !== undefined) {
      if (!existing || existing.id !== id)
        throw new ConflictException('Phiên chia sẻ đã dừng.');
      position = { ...existing, latitude, longitude, updated: now };
    } else {
      if (
        typeof minutes !== 'number' ||
        !Number.isInteger(minutes) ||
        minutes < 1 ||
        minutes > 60
      )
        throw new BadRequestException();
      position = {
        id: randomUUID(),
        latitude,
        longitude,
        updated: now,
        until: now + minutes * 60000,
      };
    }
    this.live.set(member.id, position);
    return { id: position.id, until: position.until };
  }
  @Delete('locations')
  async stop(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    const member = await memberFor(this.db.manager, tripId, userId);
    this.live.delete(member.id);
    return { stopped: true };
  }
  @Get('memories')
  @Header('Cache-Control', 'no-store')
  async list(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    const me = await memberFor(this.db.manager, tripId, userId);
    const rows = await this.db.manager.find(TripMemory, {
      where: [
        { tripId, shared: true },
        { tripId, memberId: me.id },
      ],
      relations: { member: true },
      order: { createdAt: 'DESC' },
    });
    return rows.map(({ id, day, text, shared, photo, member, createdAt }) => ({
      id,
      day,
      text,
      shared,
      photo,
      createdAt,
      author: member.displayName,
      mine: member.id === me.id,
    }));
  }
  @Post('memories')
  @Header('Cache-Control', 'no-store')
  async add(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    const x = readPayload(body, ['id', 'day', 'text', 'shared', 'photo']);
    const { day, text, shared } = x;
    const id = requireId(x.id);
    if (
      typeof day !== 'number' ||
      !Number.isInteger(day) ||
      day < 1 ||
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 1500 ||
      typeof shared !== 'boolean'
    )
      throw new BadRequestException(
        'Kiểm tra ngày, nội dung và quyền riêng tư.',
      );
    await memberFor(this.db.manager, tripId, userId);
    const jpeg = await photo(x.photo);
    return this.db.transaction(async (m) => {
      const me = await writeAccess(m, tripId, userId);
      const trip = await m.findOneByOrFail(Trip, { id: tripId });
      if (day > trip.daysCount)
        throw new BadRequestException('Ngày ngoài chuyến đi.');
      const entry = await m.findOneBy(TripMemory, { id });
      if (entry) {
        if (
          entry.tripId !== tripId ||
          entry.memberId !== me.id ||
          entry.day !== day ||
          entry.text !== text.trim() ||
          entry.shared !== shared ||
          entry.photo !== jpeg
        )
          throw new ConflictException();
      } else
        await m.insert(TripMemory, {
          id,
          tripId,
          day,
          memberId: me.id,
          text: text.trim(),
          shared,
          photo: jpeg,
        });
      return { id };
    });
  }
  @Delete('memories/:id')
  async remove(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const member = await memberFor(this.db.manager, tripId, userId);
    if (
      !(
        await this.db.manager.delete(TripMemory, {
          id,
          memberId: member.id,
          tripId,
        })
      ).affected
    )
      throw new NotFoundException();
    return { id };
  }
}
