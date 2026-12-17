import { sandbox } from './sepay-config.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { TripMemberRole, TripStatus } from '../database/enums.js';
import {
  lockedTrip,
  memberFor,
  readPayload,
  requireId,
} from '../trips/trip-access.js';
import { MAX_MONEY } from '../trips/trip-input.js';
import { TripMember } from '../trips/trip-member.entity.js';
import { Settlement } from './settlement.entity.js';

function view(settlement: Settlement) {
  const {
    id,
    fromMemberId,
    toMemberId,
    amount,
    note,
    settledAt,
    createdByMemberId,
  } = settlement;
  return {
    sepaySandbox: !!settlement.sepayTransactionId,
    id,
    fromMemberId,
    toMemberId,
    amount,
    note,
    settledAt,
    createdByMemberId,
  };
}

/**
 * Ghi nhận một lần chuyển khoản trả nợ ngoài app (backlog #3). App không
 * chuyển tiền; người trả hoặc người nhận (hoặc chủ chuyến) xác nhận đã chuyển.
 */
@Injectable()
export class SettlementsService {
  constructor(private readonly db: DataSource) {}

  async list(tripId: string, userId: string) {
    await memberFor(this.db.manager, tripId, userId);
    const rows = await this.db.manager.find(Settlement, {
      where: { tripId },
      order: { settledAt: 'DESC', id: 'ASC' },
    });
    return rows.map(view);
  }

  async record(tripId: string, userId: string, body: unknown) {
    if (sandbox())
      throw new ForbiddenException('Cần xác nhận từ SePay Sandbox.');
    const input = readPayload(body, [
      'id',
      'fromMemberId',
      'toMemberId',
      'amount',
      'note',
    ]);
    const id = requireId(input.id);
    const fromMemberId = requireId(input.fromMemberId);
    const toMemberId = requireId(input.toMemberId);
    if (fromMemberId === toMemberId)
      throw new BadRequestException('Người trả và người nhận phải khác nhau.');
    const amount = input.amount;
    if (
      typeof amount !== 'number' ||
      !Number.isSafeInteger(amount) ||
      amount < 1 ||
      amount > MAX_MONEY
    )
      throw new BadRequestException('Số tiền chuyển không hợp lệ.');
    const note =
      input.note === undefined || input.note === null
        ? null
        : typeof input.note === 'string' && input.note.length <= 500
          ? input.note.trim() || null
          : (() => {
              throw new BadRequestException('Ghi chú không hợp lệ.');
            })();

    return this.db.transaction(async (manager) => {
      const member = await memberFor(manager, tripId, userId);
      const trip = await lockedTrip(manager, tripId);
      if (trip.status === TripStatus.Cancelled)
        throw new ForbiddenException('Chuyến đã huỷ.');
      const owner = member.role === TripMemberRole.Owner;
      if (!owner && member.id !== fromMemberId && member.id !== toMemberId)
        throw new ForbiddenException(
          'Chỉ người trả, người nhận hoặc chủ chuyến được ghi nhận.',
        );
      const existing = await manager.findOne(Settlement, {
        where: { id },
        withDeleted: true,
      });
      if (existing) {
        const same =
          existing.tripId === tripId &&
          !existing.deletedAt &&
          existing.fromMemberId === fromMemberId &&
          existing.toMemberId === toMemberId &&
          existing.amount === amount;
        if (!same)
          throw new ConflictException(
            'UUID chuyển khoản đã được dùng với dữ liệu khác.',
          );
        return view(existing);
      }
      const parties = await manager.findBy(TripMember, {
        id: In([fromMemberId, toMemberId]),
        tripId,
      });
      if (parties.length !== 2 || parties.some((p) => p.removedAt))
        throw new BadRequestException(
          'Người trả và người nhận phải là thành viên của chuyến.',
        );
      const saved = await manager.save(
        manager.create(Settlement, {
          id,
          tripId,
          fromMemberId,
          toMemberId,
          amount,
          note,
          createdByMemberId: member.id,
        }),
      );
      return view(saved);
    });
  }

  async undo(tripId: string, userId: string, settlementId: string) {
    await this.db.transaction(async (manager) => {
      const member = await memberFor(manager, tripId, userId);
      await lockedTrip(manager, tripId);
      const settlement = await manager.findOneBy(Settlement, {
        id: settlementId,
        tripId,
      });
      if (!settlement)
        throw new NotFoundException('Không tìm thấy chuyển khoản.');
      if (settlement.sepayTransactionId)
        throw new ForbiddenException('Không thể hoàn tác giao dịch SePay.');
      const allowed =
        member.role === TripMemberRole.Owner ||
        [
          settlement.fromMemberId,
          settlement.toMemberId,
          settlement.createdByMemberId,
        ].includes(member.id);
      if (!allowed)
        throw new ForbiddenException(
          'Bạn không được hoàn tác chuyển khoản này.',
        );
      await manager.softDelete(Settlement, { id: settlementId, tripId });
    });
  }
}
