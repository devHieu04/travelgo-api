import { journal, summarize } from '../funds/fund.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import { TripMemberRole, TripStatus } from '../database/enums.js';
import { loadLedger } from '../expenses/load-ledger.js';
import { bankOf } from '../users/bank.js';
import { PackingItem } from './packing-item.entity.js';
import { lockedTrip, memberFor, readPayload } from './trip-access.js';
import { TripInvite } from './trip-invite.entity.js';
import { TripMember } from './trip-member.entity.js';

function memberName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || Array.from(name).length > 100)
    throw new BadRequestException('Tên thành viên phải có từ 1 đến 100 ký tự.');
  return name;
}

function view(member: TripMember) {
  return {
    id: member.id,
    displayName: member.displayName,
    role: member.role,
    joined: member.userId !== null,
  };
}

/**
 * Thành viên của chuyến (backlog #1, #2): thêm tên bạn chưa vào app, đổi
 * tên, xoá, tự rời chuyến. Xoá/rời chỉ đặt `removed_at` để giữ lịch sử chi.
 */
@Injectable()
export class TripMembersService {
  constructor(private readonly db: DataSource) {}

  /**
   * Tài khoản nhận tiền của một thành viên, để hiện VietQR khi quyết toán.
   * Chỉ thành viên cùng chuyến xem được; trả `bank: null` nếu chưa khai báo.
   */
  async payee(tripId: string, userId: string, memberId: string) {
    await memberFor(this.db.manager, tripId, userId);
    const member = await this.db.manager.findOne(TripMember, {
      where: { id: memberId, tripId },
      relations: { user: true },
    });
    if (!member) throw new NotFoundException('Không tìm thấy thành viên.');
    return {
      memberId: member.id,
      displayName: member.displayName,
      bank: member.user ? bankOf(member.user) : null,
    };
  }

  async add(tripId: string, userId: string, body: unknown) {
    const { displayName } = readPayload(body, ['displayName']);
    const name = memberName(displayName);
    return this.db.transaction(async (manager) => {
      await this.ownerOf(manager, tripId, userId);
      const member = await manager.save(
        manager.create(TripMember, {
          tripId,
          userId: null,
          displayName: name,
          role: TripMemberRole.Member,
          joinedAt: null,
        }),
      );
      return view(member);
    });
  }

  /** Chủ chuyến đổi tên bất kỳ ai; thành viên đổi tên của chính mình. */
  async rename(
    tripId: string,
    userId: string,
    memberId: string,
    body: unknown,
  ) {
    const { displayName } = readPayload(body, ['displayName']);
    const name = memberName(displayName);
    return this.db.transaction(async (manager) => {
      const caller = await memberFor(manager, tripId, userId);
      const trip = await lockedTrip(manager, tripId);
      if (trip.status === TripStatus.Cancelled)
        throw new ForbiddenException('Chuyến đã huỷ.');
      if (caller.role !== TripMemberRole.Owner && caller.id !== memberId)
        throw new ForbiddenException('Bạn chỉ đổi được tên của mình.');
      const target = await this.activeMember(manager, tripId, memberId);
      target.displayName = name;
      await manager.update(TripMember, { id: memberId }, { displayName: name });
      return view(target);
    });
  }

  async remove(tripId: string, userId: string, memberId: string) {
    await this.db.transaction(async (manager) => {
      await this.ownerOf(manager, tripId, userId);
      const target = await this.activeMember(manager, tripId, memberId);
      if (target.role === TripMemberRole.Owner)
        throw new ConflictException('Không xoá được chủ chuyến.');
      await this.requireSettled(manager, tripId, target);
      await this.markRemoved(manager, target);
    });
  }

  async leave(tripId: string, userId: string) {
    await this.db.transaction(async (manager) => {
      const member = await memberFor(manager, tripId, userId);
      await lockedTrip(manager, tripId);
      if (member.role === TripMemberRole.Owner)
        throw new ConflictException(
          'Chủ chuyến không rời được chuyến. Huỷ chuyến nếu không đi nữa.',
        );
      await this.requireSettled(manager, tripId, member);
      await this.markRemoved(manager, member);
    });
  }

  private async ownerOf(
    manager: EntityManager,
    tripId: string,
    userId: string,
  ) {
    const member = await memberFor(manager, tripId, userId);
    if (member.role !== TripMemberRole.Owner)
      throw new ForbiddenException('Chỉ chủ chuyến được quản lý thành viên.');
    const trip = await lockedTrip(manager, tripId);
    if (trip.status === TripStatus.Cancelled)
      throw new ForbiddenException('Chuyến đã huỷ.');
    return member;
  }

  private async activeMember(
    manager: EntityManager,
    tripId: string,
    memberId: string,
  ) {
    const member = await manager.findOneBy(TripMember, {
      id: memberId,
      tripId,
      removedAt: IsNull(),
    });
    if (!member) throw new NotFoundException('Không tìm thấy thành viên.');
    return member;
  }

  private async requireSettled(
    manager: EntityManager,
    tripId: string,
    member: TripMember,
  ) {
    const fund = summarize(await journal(manager, tripId), [member.id]);
    if (
      fund.opened &&
      !fund.closed &&
      (fund.people[0].paid || fund.people[0].pending)
    )
      throw new ConflictException(
        'Thành viên đã góp hoặc đang chờ xác minh. Cần xử lý quỹ trước khi rời.',
      );
    const { balances } = await loadLedger(manager, tripId);
    const balance = balances.get(member.id)?.balance ?? 0n;
    if (balance !== 0n)
      throw new ConflictException(
        'Thành viên còn khoản chưa quyết toán. Ghi nhận chuyển khoản trước.',
      );
  }

  private async markRemoved(manager: EntityManager, member: TripMember) {
    await manager.update(
      TripMember,
      { id: member.id },
      { removedAt: new Date() },
    );
    // Đồ đang giao cho người này trở về chưa phân công.
    await manager.update(
      PackingItem,
      { assigneeMemberId: member.id },
      { assigneeMemberId: null },
    );
    // Link riêng cho người này không dùng được nữa.
    await manager.update(
      TripInvite,
      { targetMemberId: member.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }
}
