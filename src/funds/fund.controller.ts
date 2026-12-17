import { notify } from '../collaboration/notify.js';
import { randomBytes } from 'node:crypto';
import {
  Get,
  Post,
  Controller,
  Body,
  Param,
  Header,
  ParseUUIDPipe,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import { TripMemberRole } from '../database/enums.js';
import { CurrentUserId } from '../auth/auth.decorators.js';
import { TripMember } from '../trips/trip-member.entity.js';
import { readPayload, requireId } from '../trips/trip-access.js';
import { moneyOrNull, tripDate } from '../trips/trip-input.js';
import { sandbox } from '../expenses/sepay-config.js';
import { actions, FundEntry, type Action } from './fund-entry.entity.js';
import {
  checkDecision,
  fundView,
  journal,
  summarize,
  writeAccess,
} from './fund.js';

@Controller('trips/:tripId/fund')
export class FundController {
  constructor(private readonly db: DataSource) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  view(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.db.transaction('REPEATABLE READ', (m) =>
      fundView(m, tripId, userId),
    );
  }
  @Post()
  @Header('Cache-Control', 'no-store')
  async write(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    const input = readPayload(body, [
      'id',
      'action',
      'memberId',
      'amount',
      'note',
      'deadline',
      'originalId',
      'version',
    ]);
    const id = requireId(input.id);
    const action = input.action as Action;
    if (!actions.includes(action))
      throw new BadRequestException('Thao tác không hợp lệ.');
    return this.db.transaction(async (m) => {
      const actor = await writeAccess(m, tripId, userId);
      const owner = actor.role === TripMemberRole.Owner;
      const rows = await journal(m, tripId);
      const members = (
        await m.findBy(TripMember, { tripId, removedAt: IsNull() })
      ).map((u) => u.id);
      const report = summarize(rows, members);
      const ref = ['approve', 'reject', 'reverse'].includes(action)
        ? report.entries.find((r) => r.id === requireId(input.originalId))
        : undefined;
      const memberId =
        ref?.memberId ??
        (input.memberId === undefined ? actor.id : requireId(input.memberId));
      if (
        !owner &&
        (!['deposit', 'sandbox'].includes(action) || memberId !== actor.id)
      )
        throw new ForbiddenException('Chỉ chủ chuyến được quản lý quỹ.');
      if (!members.includes(memberId))
        throw new BadRequestException('Thành viên không hợp lệ.');
      const amount =
        ref?.amount ??
        (action === 'close' ? 0 : moneyOrNull(input.amount, 'Số tiền'));
      if (amount === null || (!amount && !['due', 'close'].includes(action)))
        throw new BadRequestException('Số tiền phải dương.');
      const note = typeof input.note === 'string' ? input.note.trim() : '';
      if (
        note.length > 300 ||
        (!note && ['spend', 'deposit', 'reverse', 'reject'].includes(action))
      )
        throw new BadRequestException(
          'Nhập nội dung hoặc mã tham chiếu, tối đa 300 ký tự.',
        );
      const deadline =
        action === 'open' ? tripDate(input.deadline ?? null) : null;
      const duplicate = rows.find((r) => r.id === id);
      if (duplicate) {
        if (
          duplicate.actorId !== actor.id ||
          duplicate.action !== action ||
          duplicate.memberId !== memberId ||
          duplicate.amount !== amount ||
          duplicate.note !== note ||
          duplicate.deadline !== deadline ||
          duplicate.originalId !== (ref?.id ?? null)
        )
          throw new ConflictException('Mã yêu cầu đã được dùng.');
        return fundView(m, tripId, userId);
      }
      if (report.closed || report.opened === (action === 'open'))
        throw new ConflictException('Trạng thái quỹ đã thay đổi.');
      if (input.version !== report.version)
        throw new ConflictException('Quỹ vừa thay đổi. Tải lại để kiểm tra.');
      if (['approve', 'reject', 'reverse'].includes(action))
        checkDecision(action, ref);
      if (action === 'close' && report.pending)
        throw new ConflictException(
          'Cần xử lý hết các khoản chờ trước khi đóng.',
        );
      const config = action === 'sandbox' ? sandbox() : null;
      if (action === 'sandbox' && !config)
        throw new BadRequestException('Chưa bật SePay Sandbox.');
      await m.insert(FundEntry, {
        tripId,
        id,
        action,
        amount,
        actorId: actor.id,
        memberId,
        sequence: rows.length + 1,
        note,
        deadline,
        originalId: ref?.id ?? null,
        participants: action === 'close' ? members : null,
        ...(config
          ? {
              account: config.account,
              code: 'QG' + randomBytes(8).toString('hex').toUpperCase(),
              expiresAt: new Date(Date.now() + 900000),
            }
          : {}),
      });
      await notify(
        m,
        tripId,
        'fund',
        action === 'close'
          ? 'Đã đóng quỹ nhóm.'
          : action === 'open' && deadline
            ? 'Mở quỹ nhóm · Hạn góp ' + deadline
            : 'Có cập nhật quỹ nhóm.',
      );
      return fundView(m, tripId, userId);
    });
  }
}
