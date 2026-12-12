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
import { DataSource, IsNull } from 'typeorm';
import { TripMemberRole, TripStatus } from '../database/enums.js';
import { User } from '../users/user.entity.js';
import { lockedTrip, memberFor } from './trip-access.js';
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
  } = trip;
  return {
    id,
    title,
    startDate,
    daysCount,
    destinationId,
    budgetPerPerson,
    status,
    membershipRole,
  };
}

@Injectable()
export class TripsService {
  constructor(private readonly database: DataSource) {}

  async list(userId: string) {
    const memberships = await this.database.manager.find(TripMember, {
      where: { userId, removedAt: IsNull() },
      relations: { trip: true },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
    return memberships.map((membership) =>
      tripSummary(membership.trip, membership.role),
    );
  }

  async read(tripId: string, userId: string) {
    const member = await memberFor(this.database.manager, tripId, userId);
    const trip = await this.database.manager.findOneBy(Trip, { id: tripId });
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

  async issueInvite(
    tripId: string,
    userId: string,
    targetMemberId: string | undefined,
  ) {
    return this.database.transaction(async (manager) => {
      const trip = await lockedTrip(manager, tripId);
      const owner = await memberFor(manager, tripId, userId);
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
          expiresAt,
        }),
      );
      return { id: invite.id, token, expiresAt };
    });
  }

  async revokeInvite(
    tripId: string,
    inviteId: string,
    userId: string,
  ): Promise<void> {
    await this.database.transaction(async (manager) => {
      await lockedTrip(manager, tripId);
      const owner = await memberFor(manager, tripId, userId);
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
      return { tripId: trip.id, memberId: member.id };
    });
  }
}
