import { notify } from '../collaboration/notify.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { IsNull, type EntityManager } from 'typeorm';
import { TripMemberRole, TripStatus } from '../database/enums.js';
import { sandbox } from '../expenses/sepay-config.js';
import { TripMember } from '../trips/trip-member.entity.js';
import { lockedTrip, memberFor } from '../trips/trip-access.js';
import { FundEntry, type Action } from './fund-entry.entity.js';

export function distribute(balance: number, ids: string[]) {
  const sorted = [...ids].sort();
  const n = sorted.length;
  return sorted.map((memberId, i) => ({
    memberId,
    share:
      Math.trunc(balance / n) +
      (i < Math.abs(balance % n) ? Math.sign(balance) : 0),
  }));
}
export function journal(manager: EntityManager, tripId: string) {
  return manager.find(FundEntry, {
    where: { tripId },
    order: { sequence: 'ASC' },
  });
}
export function summarize(rows: FundEntry[], active: string[]) {
  const open = rows[0];
  const close = rows.find((r) => r.action === 'close');
  const ids = close?.participants ?? active;
  const decisions = new Map(
    rows.filter((r) => r.originalId).map((r) => [r.originalId, r.action]),
  );
  const entries = rows.map((r) => {
    let status: string = decisions.get(r.id) ?? 'recorded';
    if (status === 'recorded' && ['deposit', 'sandbox'].includes(r.action))
      status =
        r.expiresAt && r.expiresAt.getTime() <= Date.now()
          ? 'expired'
          : 'pending';
    return {
      id: r.id,
      action: r.action,
      createdAt: r.createdAt,
      actorId: r.actorId,
      memberId: r.memberId,
      amount: r.amount,
      note: r.note,
      originalId: r.originalId,
      code: r.code,
      expiresAt: r.expiresAt,
      automatic: !!r.transactionId,
      status,
    };
  });
  const credited = entries.filter((r) => r.status === 'approve');
  const sum = (items: { amount: number }[]) =>
    items.reduce((t, r) => t + r.amount, 0);
  const deposits = sum(credited);
  const spent = sum(
    entries.filter((r) => r.action === 'spend' && r.status !== 'reverse'),
  );
  const balance = deposits - spent;
  if (!Number.isSafeInteger(deposits) || !Number.isSafeInteger(spent))
    throw new ConflictException('Vượt giới hạn tính toán.');
  const people = distribute(balance, ids).map(({ memberId, share }) => {
    const due =
      rows.findLast((r) => r.action === 'due' && r.memberId === memberId)
        ?.amount ??
      open?.amount ??
      0;
    return {
      memberId,
      share,
      due,
      paid: sum(credited.filter((r) => r.memberId === memberId)),
      pending: sum(
        entries.filter(
          (r) => r.status === 'pending' && r.memberId === memberId,
        ),
      ),
    };
  });
  return {
    opened: !!open,
    closed: !!close,
    deadline: open?.deadline ?? null,
    version: rows.length,
    people,
    entries,
    deposits,
    spent,
    balance,
    target: people.reduce((n, p) => n + p.due, 0),
    pending: entries.filter((r) => r.status === 'pending').length,
  };
}

export async function fundView(
  manager: EntityManager,
  tripId: string,
  userId: string,
) {
  const member = await memberFor(manager, tripId, userId);
  const members = await manager.findBy(TripMember, { tripId });
  const rows = await journal(manager, tripId);
  const summary = summarize(
    rows,
    members.filter((m) => !m.removedAt).map((m) => m.id),
  );
  const config = sandbox();
  return {
    ...summary,
    owner: member.role === TripMemberRole.Owner,
    me: member.id,
    account: config?.account ?? null,
    people: summary.people.map((p) => ({
      ...p,
      name: members.find((m) => m.id === p.memberId)?.displayName,
    })),
    entries: summary.entries.map((r) => ({
      ...r,
      memberName: members.find((m) => m.id === r.memberId)?.displayName,
      actorName: members.find((m) => m.id === r.actorId)?.displayName,
      ...(member.role === TripMemberRole.Owner ||
      r.memberId === member.id ||
      r.action === 'spend'
        ? {}
        : { code: null, note: '' }),
    })),
  };
}
export function checkDecision(
  action: Action,
  ref: ReturnType<typeof summarize>['entries'][number] | undefined,
  automatic = false,
) {
  if (!ref) throw new BadRequestException('Thiếu giao dịch gốc.');
  if (action === 'reverse') {
    if (!(
      ref.status === 'approve' ||
      (ref.action === 'spend' && ref.status === 'recorded')
    ))
      throw new ConflictException(
        'Chỉ đảo được khoản góp hoặc chi đã ghi nhận một lần.',
      );
  } else if (
    ref.status !== 'pending' ||
    (action === 'approve' && ref.action === 'sandbox' && !automatic)
  )
    throw new ConflictException('Không thể xác nhận giao dịch này.');
}

export async function acceptDeposit(
  manager: EntityManager,
  code: string,
  account: string,
  amount: unknown,
  transactionId: string,
) {
  const original = await manager.findOneBy(FundEntry, {
    code,
    account,
    action: 'sandbox',
  });
  if (!original || original.amount !== amount) return;
  const { tripId } = original;
  const trip = await lockedTrip(manager, tripId);
  const rows = await journal(manager, tripId);
  const summary = summarize(rows, []);
  if (
    trip.status === TripStatus.Cancelled ||
    summary.closed ||
    !summary.entries.some((e) => e.id === original.id && e.status === 'pending')
  )
    return;
  const member = await manager.findOneBy(TripMember, {
    tripId,
    id: original.memberId,
    removedAt: IsNull(),
  });
  if (!member) return;
  await notify(manager, tripId, 'fund', 'SePay Sandbox đã xác nhận góp quỹ.');
  await manager.insert(FundEntry, {
    tripId,
    sequence: rows.length + 1,
    action: 'approve',
    actorId: original.actorId,
    memberId: original.memberId,
    amount: original.amount,
    originalId: original.id,
    transactionId,
    note: 'SePay Sandbox · ' + code,
  });
}
export async function writeAccess(
  manager: EntityManager,
  tripId: string,
  userId: string,
) {
  await memberFor(manager, tripId, userId);
  const trip = await lockedTrip(manager, tripId);
  if (trip.status === TripStatus.Cancelled)
    throw new ForbiddenException('Chuyến đã hủy.');
  return memberFor(manager, tripId, userId);
}
