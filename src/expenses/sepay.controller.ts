import { acceptDeposit } from '../funds/fund.js';
import { FundEntry } from '../funds/fund-entry.entity.js';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  ConflictException,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { DataSource, type EntityManager, IsNull, MoreThan, In } from 'typeorm';
import { Public, CurrentUserId } from '../auth/auth.decorators.js';
import { TripMemberRole, TripStatus } from '../database/enums.js';
import {
  lockedTrip,
  memberFor,
  requireId,
  readPayload,
} from '../trips/trip-access.js';
import { TripMember } from '../trips/trip-member.entity.js';
import { loadLedger } from './load-ledger.js';
import { suggestTransfers } from './ledger.js';
import { Settlement } from './settlement.entity.js';
import { SepayPayment } from './sepay-payment.entity.js';
import { sandbox } from './sepay-config.js';

function config() {
  const value = sandbox();
  if (!value) throw new NotFoundException();
  return value;
}
function view(p: SepayPayment) {
  return {
    id: p.id,
    code: p.code,
    account: p.account,
    amount: p.amount,
    expiresAt: p.expiresAt,
    settlementId: p.settlementId,
    status: p.settlementId
      ? 'paid'
      : p.expiresAt.getTime() <= Date.now()
        ? 'expired'
        : 'pending',
  };
}

async function matchesDebt(
  manager: EntityManager,
  p: Pick<SepayPayment, 'tripId' | 'fromMemberId' | 'toMemberId' | 'amount'>,
) {
  const { tripId, fromMemberId, toMemberId, amount } = p;
  const count = await manager.countBy(TripMember, {
    tripId,
    id: In([fromMemberId, toMemberId]),
    removedAt: IsNull(),
  });
  if (count !== 2) return false;
  const { balances } = await loadLedger(manager, tripId);
  return suggestTransfers(balances.values()).some(
    (t) =>
      t.fromMemberId === fromMemberId &&
      t.toMemberId === toMemberId &&
      t.amount === BigInt(amount),
  );
}

function verify(req: RawBodyRequest<Request>, secret: string) {
  const timestamp = req.get('X-SePay-Timestamp') ?? '';
  const signature = req.get('X-SePay-Signature') ?? '';
  if (
    !req.rawBody ||
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
    !/^sha256=[0-9a-f]{64}$/i.test(signature)
  )
    throw new UnauthorizedException();
  const expected = createHmac('sha256', secret)
    .update(timestamp + '.')
    .update(req.rawBody)
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex')))
    throw new UnauthorizedException();
}

@Controller()
export class SepayController {
  constructor(private readonly db: DataSource) {}

  @Post('trips/:tripId/sepay')
  @Header('Cache-Control', 'no-store')
  create(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    const { account } = config();
    const input = readPayload(body, ['fromMemberId', 'toMemberId', 'amount']);
    const fromMemberId = requireId(input.fromMemberId),
      toMemberId = requireId(input.toMemberId);
    const amount = input.amount;
    if (
      typeof amount !== 'number' ||
      !Number.isSafeInteger(amount) ||
      amount < 1
    )
      throw new ConflictException('Số tiền không hợp lệ.');
    const transfer = { tripId, fromMemberId, toMemberId, amount, account };
    return this.db.transaction(async (manager) => {
      await memberFor(manager, tripId, userId);
      const trip = await lockedTrip(manager, tripId);
      const member = await memberFor(manager, tripId, userId);
      if (
        trip.status === TripStatus.Cancelled ||
        (member.role !== TripMemberRole.Owner &&
          member.id !== fromMemberId &&
          member.id !== toMemberId)
      )
        throw new ForbiddenException();
      if (!(await matchesDebt(manager, transfer)))
        throw new ConflictException('Công nợ đã thay đổi. Hãy mở lại sổ chi.');
      const existing = await manager.findOneBy(SepayPayment, {
        ...transfer,
        settlementId: IsNull(),
        expiresAt: MoreThan(new Date()),
      });
      if (existing) return view(existing);
      return view(
        await manager.save(
          manager.create(SepayPayment, {
            ...transfer,
            code: 'TG' + randomBytes(8).toString('hex').toUpperCase(),
            expiresAt: new Date(Date.now() + 900000),
          }),
        ),
      );
    });
  }

  @Get('trips/:tripId/sepay/:id')
  @Header('Cache-Control', 'no-store')
  async status(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUserId() userId: string,
  ) {
    const { account } = config();
    const member = await memberFor(this.db.manager, tripId, userId);
    const p = await this.db.manager.findOneBy(SepayPayment, {
      tripId,
      id,
      account,
    });
    if (
      !p ||
      (member.role !== TripMemberRole.Owner &&
        ![p.fromMemberId, p.toMemberId].includes(member.id))
    )
      throw new NotFoundException();
    return view(p);
  }

  @Public()
  @Post('webhooks/sepay')
  @HttpCode(200)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Body() event: Record<string, unknown>,
  ) {
    const { account, secret } = config();
    verify(req, secret);
    const ack = { success: true };
    if (
      event?.transferType !== 'in' ||
      event.accountNumber !== account ||
      typeof event.id !== 'number' ||
      !Number.isSafeInteger(event.id) ||
      event.id <= 0 ||
      typeof event.content !== 'string'
    )
      return ack;
    const codes = event.content
      .toUpperCase()
      .match(/\b(?:TG|QG)[A-F0-9]{16}\b/g);
    if (codes?.length !== 1 || (event.code && event.code !== codes[0]))
      return ack;
    const code = codes[0];
    const sepayTransactionId = String(event.id);
    return this.db.transaction(async (manager) => {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
        ['sepay:' + sepayTransactionId],
      );
      if (
        (await manager.existsBy(Settlement, { sepayTransactionId })) ||
        (await manager.existsBy(FundEntry, {
          transactionId: sepayTransactionId,
        }))
      )
        return ack;
      if (code.startsWith('QG')) {
        await acceptDeposit(
          manager,
          code,
          account,
          event.transferAmount,
          sepayTransactionId,
        );
        return ack;
      }
      const payment = await manager.findOneBy(SepayPayment, {
        code,
        account,
      });
      if (
        !payment ||
        payment.amount !== event.transferAmount ||
        payment.settlementId
      )
        return ack;
      const trip = await lockedTrip(manager, payment.tripId);
      const p = await manager.findOneBy(SepayPayment, {
        id: payment.id,
        settlementId: IsNull(),
        expiresAt: MoreThan(new Date()),
      });
      if (!p) return ack;
      if (
        trip.status === TripStatus.Cancelled ||
        !(await matchesDebt(manager, p))
      ) {
        // Không dùng lại mã này nếu sau đó nhóm tạo khoản nợ cùng số tiền.
        await manager.update(SepayPayment, p.id, { expiresAt: new Date() });
        return ack;
      }
      const settlement = await manager.save(
        manager.create(Settlement, {
          tripId: p.tripId,
          fromMemberId: p.fromMemberId,
          toMemberId: p.toMemberId,
          amount: p.amount,
          createdByMemberId: null,
          sepayTransactionId,
          note: 'SePay Sandbox · ' + p.code,
        }),
      );
      await manager.update(SepayPayment, p.id, { settlementId: settlement.id });
      return ack;
    });
  }
}
