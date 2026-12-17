import { notify } from '../collaboration/notify.js';
import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource, IsNull, MoreThan, type EntityManager } from 'typeorm';
import { TripMemberRole, TripStatus } from '../database/enums.js';
import { User } from '../users/user.entity.js';
import { Destination } from '../places/destination.entity.js';
import { ItineraryItem } from './itinerary-item.entity.js';
import {
  lockedTrip,
  memberFor,
  readPayload,
  requireId,
} from './trip-access.js';
import {
  moneyOrNull,
  optionalId,
  tripDate,
  tripDays,
  tripTitle,
} from './trip-input.js';
import { TripInvite } from './trip-invite.entity.js';
import { TripMember } from './trip-member.entity.js';
import { Trip } from './trip.entity.js';

const inviteLifetime = 24 * 60 * 60 * 1000;
const uuidSource = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}';
const invitePattern = new RegExp(
  `^v1\\.([A-Za-z0-9_-]{43})\\.(all|${uuidSource})$`,
);

function inviteHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function tripSummary(trip: Trip, membershipRole: TripMemberRole) {
  const {
    id,
    title,
    startDate,
    daysCount,
    destinationId,
    budgetPerPerson,
    status,
    finalizedAt,
  } = trip;
  return {
    id,
    title,
    startDate,
    daysCount,
    destinationId,
    destinationName: trip.destination?.name ?? null,
    budgetPerPerson,
    status,
    finalizedAt,
    membershipRole,
  };
}

@Injectable()
export class TripsService {
  constructor(private readonly database: DataSource) {}

  async list(userId: string) {
    const memberships = await this.database.manager.find(TripMember, {
      where: { userId, removedAt: IsNull() },
      relations: { trip: { destination: true } },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
    return memberships.map((membership) =>
      tripSummary(membership.trip, membership.role),
    );
  }

  async read(tripId: string, userId: string) {
    const member = await memberFor(this.database.manager, tripId, userId);
    const trip = await this.database.manager.findOne(Trip, {
      where: { id: tripId },
      relations: { destination: true },
    });
    if (!trip) throw new NotFoundException('Không tìm thấy chuyến đi.');
    const members = await this.database.manager.find(TripMember, {
      where: { tripId, removedAt: IsNull() },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return {
      ...tripSummary(trip, member.role),
      currentMemberId: member.id,
      members: members.map(({ id, displayName, role, userId }) => ({
        id,
        displayName,
        role,
        joined: userId !== null,
      })),
    };
  }

  /** Tạo chuyến; người tạo là chủ chuyến (một dòng `owner` trong `trip_members`). */
  async create(userId: string, body: unknown) {
    const input = readPayload(body, [
      'title',
      'destinationId',
      'startDate',
      'daysCount',
      'requestId',
      'budgetPerPerson',
    ]);
    if (!('title' in input) || !('daysCount' in input))
      throw new BadRequestException('Cần tên chuyến và số ngày.');
    const title = tripTitle(input.title);
    const daysCount = tripDays(input.daysCount);
    const destinationId =
      input.destinationId === undefined
        ? null
        : optionalId(input.destinationId, 'Điểm đến');
    const startDate =
      input.startDate === undefined ? null : tripDate(input.startDate);
    const budgetPerPerson =
      input.budgetPerPerson === undefined
        ? null
        : moneyOrNull(input.budgetPerPerson, 'Ngân sách mỗi người');
    const creationKey =
      input.requestId === undefined
        ? null
        : createHash('sha256')
            .update(userId + ':' + requireId(input.requestId))
            .digest('hex');
    const creationHash = creationKey
      ? createHash('sha256')
          .update(
            JSON.stringify([
              title,
              destinationId,
              startDate,
              daysCount,
              budgetPerPerson,
            ]),
          )
          .digest('hex')
      : null;
    const tripId = await this.database.transaction(async (manager) => {
      if (creationKey) {
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
          [creationKey],
        );
        const prior = await manager.findOneBy(Trip, { creationKey });
        if (prior) {
          if (prior.creationHash !== creationHash)
            throw new ConflictException(
              'Yêu cầu trước đã tạo chuyến với nội dung khác. Kiểm tra danh sách chuyến.',
            );
          return prior.id;
        }
      }
      const owner = await manager.findOneBy(User, { id: userId });
      if (!owner) throw new UnauthorizedException('Phiên không hợp lệ.');
      await this.requireDestination(manager, destinationId);
      const trip = await manager.save(
        manager.create(Trip, {
          creationKey,
          creationHash,
          title,
          destinationId,
          startDate,
          daysCount,
          budgetPerPerson,
          status: TripStatus.Planning,
        }),
      );
      await manager.save(
        manager.create(TripMember, {
          tripId: trip.id,
          userId,
          displayName: owner.displayName,
          role: TripMemberRole.Owner,
          joinedAt: new Date(),
        }),
      );
      return trip.id;
    });
    return this.read(tripId, userId);
  }

  /**
   * Chủ chuyến sửa thông tin, chốt, mở lại hoặc huỷ chuyến. Chuyến đã huỷ chỉ
   * nhận `{status: "planning"}` để khôi phục.
   */
  async update(tripId: string, userId: string, body: unknown) {
    const input = readPayload(body, [
      'title',
      'destinationId',
      'startDate',
      'daysCount',
      'budgetPerPerson',
      'status',
    ]);
    if (Object.keys(input).length === 0)
      throw new BadRequestException('Không có thay đổi nào.');
    const changes: Partial<Trip> = {};
    if ('title' in input) changes.title = tripTitle(input.title);
    if ('destinationId' in input)
      changes.destinationId = optionalId(input.destinationId, 'Điểm đến');
    if ('startDate' in input) changes.startDate = tripDate(input.startDate);
    if ('daysCount' in input) changes.daysCount = tripDays(input.daysCount);
    if ('budgetPerPerson' in input)
      changes.budgetPerPerson = moneyOrNull(
        input.budgetPerPerson,
        'Ngân sách mỗi người',
      );
    let status: TripStatus | undefined;
    if ('status' in input) {
      if (!Object.values(TripStatus).includes(input.status as TripStatus))
        throw new BadRequestException('Trạng thái chuyến không hợp lệ.');
      status = input.status as TripStatus;
    }

    await this.database.transaction(async (manager) => {
      // Kiểm tra tư cách thành viên trước khi khoá dòng chuyến.
      const member = await memberFor(manager, tripId, userId);
      if (member.role !== TripMemberRole.Owner)
        throw new ForbiddenException('Chỉ chủ chuyến được sửa chuyến.');
      const trip = await lockedTrip(manager, tripId);
      if (trip.status === TripStatus.Cancelled) {
        const restoring =
          status === TripStatus.Planning && Object.keys(input).length === 1;
        if (!restoring)
          throw new ConflictException(
            'Chuyến đã huỷ. Khôi phục chuyến trước khi sửa.',
          );
      }
      if (changes.destinationId !== undefined)
        await this.requireDestination(manager, changes.destinationId);
      if (
        changes.daysCount !== undefined &&
        changes.daysCount < trip.daysCount
      ) {
        const lastDay = await manager
          .createQueryBuilder(ItineraryItem, 'item')
          .select('MAX(item.dayIndex)', 'max')
          .where('item.tripId = :tripId', { tripId })
          .getRawOne<{ max: number | null }>();
        if (lastDay?.max && lastDay.max > changes.daysCount)
          throw new ConflictException(
            `Ngày ${lastDay.max} đang có hoạt động. Chuyển hoặc xoá hoạt động trước khi giảm số ngày.`,
          );
      }
      if (status !== undefined && status !== trip.status) {
        changes.status = status;
        changes.finalizedAt =
          status === TripStatus.Finalized ? new Date() : null;
      }
      if (Object.keys(changes).length)
        await manager.update(Trip, { id: tripId }, changes);
    });
    return this.read(tripId, userId);
  }

  private async requireDestination(
    manager: EntityManager,
    destinationId: string | null,
  ): Promise<void> {
    if (
      destinationId &&
      !(await manager.existsBy(Destination, { id: destinationId }))
    )
      throw new BadRequestException('Không tìm thấy điểm đến.');
  }

  async issueInvite(
    tripId: string,
    userId: string,
    targetMemberId: string | undefined,
  ) {
    return this.database.transaction(async (manager) => {
      const owner = await memberFor(manager, tripId, userId);
      const trip = await lockedTrip(manager, tripId);
      if (owner.role !== TripMemberRole.Owner)
        throw new ForbiddenException('Chỉ chủ chuyến được cấp lời mời.');
      if (trip.status === TripStatus.Cancelled)
        throw new ForbiddenException('Chuyến đã hủy.');
      if (targetMemberId) {
        const target = await manager.findOneBy(TripMember, {
          tripId,
          id: targetMemberId,
          removedAt: IsNull(),
        });
        if (!target)
          throw new NotFoundException(
            'Không tìm thấy thành viên trong chuyến.',
          );
        if (target.userId !== null)
          throw new ConflictException('Dòng thành viên này đã có tài khoản.');
      }
      const token = `v1.${randomBytes(32).toString('base64url')}.${targetMemberId ?? 'all'}`;
      const expiresAt = new Date(Date.now() + inviteLifetime);
      const invite = await manager.save(
        manager.create(TripInvite, {
          tripId,
          token: inviteHash(token),
          createdByMemberId: owner.id,
          targetMemberId: targetMemberId ?? null,
          expiresAt,
        }),
      );
      return { id: invite.id, token, expiresAt };
    });
  }

  /** Link mời còn hiệu lực của chuyến (chỉ chủ chuyến). Token gốc không lưu nên không trả lại. */
  async listInvites(tripId: string, userId: string) {
    const owner = await memberFor(this.database.manager, tripId, userId);
    if (owner.role !== TripMemberRole.Owner)
      throw new ForbiddenException('Chỉ chủ chuyến xem được lời mời.');
    const invites = await this.database.manager.find(TripInvite, {
      where: { tripId, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      relations: { targetMember: true },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
    return invites.map((invite) => ({
      id: invite.id,
      targetMemberId: invite.targetMemberId,
      targetDisplayName: invite.targetMember?.displayName ?? null,
      expiresAt: invite.expiresAt,
      createdAt: invite.createdAt,
    }));
  }

  /**
   * Xem trước chuyến từ link mời, trước khi đăng nhập và chấp nhận. Ai có
   * link mới xem được; trả 410 khi link hết hạn hoặc bị thu hồi.
   */
  async previewInvite(token: string) {
    if (!invitePattern.test(token))
      throw new BadRequestException('Mã lời mời không hợp lệ.');
    const invite = await this.database.manager.findOne(TripInvite, {
      where: { token: inviteHash(token) },
      relations: { trip: { destination: true }, targetMember: true },
    });
    if (!invite) throw new NotFoundException('Không tìm thấy lời mời.');
    if (
      invite.revokedAt ||
      !invite.expiresAt ||
      invite.expiresAt.getTime() <= Date.now() ||
      invite.trip.status === TripStatus.Cancelled
    )
      throw new GoneException('Lời mời đã hết hạn hoặc bị thu hồi.');
    const members = await this.database.manager.find(TripMember, {
      where: { tripId: invite.tripId, removedAt: IsNull() },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const owner = members.find((m) => m.role === TripMemberRole.Owner);
    const { trip } = invite;
    return {
      tripId: trip.id,
      title: trip.title,
      destinationName: trip.destination?.name ?? null,
      startDate: trip.startDate,
      daysCount: trip.daysCount,
      ownerName: owner?.displayName ?? null,
      memberCount: members.length,
      memberNames: members.map((m) => m.displayName),
      target: invite.targetMember
        ? {
            memberId: invite.targetMember.id,
            displayName: invite.targetMember.displayName,
          }
        : null,
      expiresAt: invite.expiresAt,
    };
  }

  async revokeInvite(
    tripId: string,
    inviteId: string,
    userId: string,
  ): Promise<void> {
    await this.database.transaction(async (manager) => {
      const owner = await memberFor(manager, tripId, userId);
      await lockedTrip(manager, tripId);
      if (owner.role !== TripMemberRole.Owner)
        throw new ForbiddenException('Chỉ chủ chuyến được thu hồi lời mời.');
      const invite = await manager.findOneBy(TripInvite, {
        id: inviteId,
        tripId,
      });
      if (!invite) throw new NotFoundException('Không tìm thấy lời mời.');
      if (!invite.revokedAt)
        await manager.update(
          TripInvite,
          { id: inviteId, tripId },
          { revokedAt: new Date() },
        );
    });
  }

  async acceptInvite(token: string, userId: string) {
    const parsed = invitePattern.exec(token);
    if (!parsed) throw new BadRequestException('Mã lời mời không hợp lệ.');
    const digest = inviteHash(token);
    return this.database.transaction(async (manager) => {
      const reference = await manager.findOneBy(TripInvite, { token: digest });
      if (!reference) throw new NotFoundException('Không tìm thấy lời mời.');
      const trip = await lockedTrip(manager, reference.tripId);
      const invite = await manager.findOneBy(TripInvite, {
        id: reference.id,
        tripId: trip.id,
        token: digest,
      });
      if (!invite) throw new NotFoundException('Không tìm thấy lời mời.');
      if (
        invite.revokedAt ||
        !invite.expiresAt ||
        invite.expiresAt.getTime() <= Date.now()
      )
        throw new GoneException('Lời mời đã hết hạn hoặc bị thu hồi.');
      if (trip.status === TripStatus.Cancelled)
        throw new ForbiddenException('Chuyến đã hủy.');
      const invitee = await manager.findOneBy(User, { id: userId });
      if (!invitee) throw new UnauthorizedException('Phiên không hợp lệ.');
      const targetId = parsed[2] === 'all' ? undefined : parsed[2];
      const existing = await manager.findOneBy(TripMember, {
        tripId: trip.id,
        userId,
      });
      if (existing?.removedAt)
        throw new ForbiddenException('Tài khoản đã bị loại khỏi chuyến.');
      if (existing) {
        if (targetId && targetId !== existing.id)
          throw new ConflictException(
            'Tài khoản đã có dòng thành viên khác trong chuyến.',
          );
        return { tripId: trip.id, memberId: existing.id };
      }
      if (targetId) {
        const target = await manager.findOneBy(TripMember, {
          id: targetId,
          tripId: trip.id,
          removedAt: IsNull(),
        });
        if (!target)
          throw new NotFoundException(
            'Không tìm thấy dòng thành viên được mời.',
          );
        if (target.userId !== null)
          throw new ConflictException('Lời mời đã được tài khoản khác nhận.');
        await manager.update(
          TripMember,
          { id: target.id, tripId: trip.id },
          { userId, joinedAt: new Date() },
        );
        await notify(
          manager,
          trip.id,
          'members',
          'Một thành viên đã nhận lời mời.',
        );
        return { tripId: trip.id, memberId: target.id };
      }
      const member = await manager.save(
        manager.create(TripMember, {
          tripId: trip.id,
          userId,
          displayName: invitee.displayName,
          joinedAt: new Date(),
          role: TripMemberRole.Member,
        }),
      );
      await notify(
        manager,
        trip.id,
        'members',
        'Một thành viên đã tham gia chuyến.',
      );
      return { tripId: trip.id, memberId: member.id };
    });
  }
}
