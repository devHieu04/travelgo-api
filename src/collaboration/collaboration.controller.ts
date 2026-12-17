import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import { CurrentUserId } from '../auth/auth.decorators.js';
import { TripMemberRole as Role, TripStatus } from '../database/enums.js';
import {
  memberFor,
  readPayload,
  requireId,
  lockedTrip,
} from '../trips/trip-access.js';
import { TripMember } from '../trips/trip-member.entity.js';
import { Notice, Poll } from './collaboration.entity.js';
import { notify } from './notify.js';

function label(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 150)
    throw new BadRequestException('Nhập nội dung từ 1 đến 150 ký tự.');
  return value.trim();
}
@Controller()
export class CollaborationController {
  constructor(private readonly db: DataSource) {}
  @Get('notifications')
  @Header('Cache-Control', 'no-store')
  async inbox(@CurrentUserId() userId: string) {
    const rows = await this.db.manager.find(Notice, {
      where: { member: { userId, removedAt: IsNull() } },
      relations: { trip: true },
      order: { createdAt: 'DESC' },
      take: 100,
    });
    return rows.map(
      ({ id, text, tripId, trip, screen, readAt, createdAt }) => ({
        id,
        text,
        tripId,
        title: trip.title,
        screen,
        readAt,
        createdAt,
      }),
    );
  }
  @Post('notifications/:id/read')
  async read(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUserId() userId: string,
  ) {
    const n = await this.db.manager.findOne(Notice, {
      where: { id, member: { userId, removedAt: IsNull() } },
    });
    if (!n) throw new NotFoundException();
    if (!n.readAt)
      await this.db.manager.update(Notice, id, { readAt: new Date() });
    return { id };
  }
  @Get('trips/:tripId/polls')
  @Header('Cache-Control', 'no-store')
  async polls(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    const me = await memberFor(this.db.manager, tripId, userId);
    const people = await this.db.manager.findBy(TripMember, {
      tripId,
      removedAt: IsNull(),
    });
    const polls = await this.db.manager.find(Poll, {
      where: { tripId },
      relations: { member: true },
      order: { createdAt: 'DESC' },
    });
    return polls.map(
      ({ id, title, choices, ballots, member, deadline, decision }) => ({
        id,
        title,
        choices,
        deadline,
        decision,
        author: member.displayName,
        mine: ballots[me.id] ?? null,
        expired: !!deadline && deadline.getTime() <= Date.now(),
        counts: choices.map(
          (_, i) => people.filter((p) => ballots[p.id] === i).length,
        ),
      }),
    );
  }
  @Post('trips/:tripId/collaboration')
  async write(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    const input = readPayload(body, [
      'action',
      'title',
      'choices',
      'hours',
      'memberId',
      'role',
      'pollId',
      'index',
    ]);
    return this.db.transaction(async (m) => {
      await memberFor(m, tripId, userId);
      const trip = await lockedTrip(m, tripId);
      const me = await memberFor(m, tripId, userId);
      const owner = me.role === Role.Owner;
      const action = input.action;
      if (trip.status === TripStatus.Cancelled) throw new ForbiddenException();
      if (action === 'role') {
        if (!owner) throw new ForbiddenException();
        const role = input.role;
        if (role !== Role.Editor && role !== Role.Member)
          throw new BadRequestException();
        const target = await m.findOneBy(TripMember, {
          tripId,
          id: requireId(input.memberId),
          removedAt: IsNull(),
        });
        if (!target?.userId || target.role === Role.Owner)
          throw new ForbiddenException();
        if (target.role !== role) {
          await m.update(TripMember, target.id, { role });
          await notify(
            m,
            tripId,
            'members',
            target.displayName +
              (role === Role.Editor
                ? ' được cấp quyền sửa lịch.'
                : ' trở về vai trò thành viên.'),
          );
        }
        return { id: target.id };
      }
      if (trip.status !== TripStatus.Planning)
        throw new ForbiddenException('Lịch trình đã chốt.');
      if (action === 'suggest' || action === 'poll') {
        const title = label(input.title);
        const choices: string[] = [];
        let deadline: Date | null = null;
        if (action === 'poll') {
          if (me.role === Role.Member) throw new ForbiddenException();
          if (
            !Array.isArray(input.choices) ||
            input.choices.length < 2 ||
            input.choices.length > 10
          )
            throw new BadRequestException('Chọn từ 2 đến 10 phương án.');
          choices.push(...input.choices.map(label));
          if (
            new Set(choices.map((s) => s.toLocaleLowerCase('vi'))).size !==
            choices.length
          )
            throw new BadRequestException('Phương án bị trùng.');
          const hours = input.hours;
          if (
            typeof hours !== 'number' ||
            !Number.isInteger(hours) ||
            hours < 1 ||
            hours > 720
          )
            throw new BadRequestException('Hạn từ 1 đến 720 giờ.');
          deadline = new Date(Date.now() + hours * 3600000);
        }
        const row = await m.save(
          m.create(Poll, {
            tripId,
            memberId: me.id,
            title,
            choices,
            deadline,
            ballots: {},
          }),
        );
        await notify(
          m,
          tripId,
          'polls',
          (deadline ? 'Bình chọn mới · ' : 'Đề xuất mới · ') + title,
        );
        return { id: row.id };
      }
      if (action !== 'vote' && action !== 'decide')
        throw new BadRequestException();
      const row = await m.findOneBy(Poll, {
        tripId,
        id: requireId(input.pollId),
      });
      if (!row?.deadline) throw new NotFoundException();
      if (row.decision !== null)
        throw new ConflictException('Chủ chuyến đã chốt.');
      const index = input.index;
      if (
        typeof index !== 'number' ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= row.choices.length
      )
        throw new BadRequestException();
      if (action === 'decide') {
        if (!owner) throw new ForbiddenException();
        row.decision = index;
        await notify(m, tripId, 'polls', 'Đã chốt · ' + row.choices[index]);
      } else {
        if (row.deadline.getTime() <= Date.now())
          throw new ConflictException('Đã hết hạn bỏ phiếu.');
        row.ballots = { ...row.ballots, [me.id]: index };
      }
      await m.save(row);
      return { id: row.id };
    });
  }
}
