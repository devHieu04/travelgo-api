import { computeLedger, suggestTransfers } from './ledger.js';

const members = [
  { id: 'a', displayName: 'An' },
  { id: 'b', displayName: 'Bình' },
  { id: 'c', displayName: 'Chi' },
  { id: 'd', displayName: 'Dũng' },
];

describe('computeLedger', () => {
  it('computes paid, owed and balance and keeps the total at zero', () => {
    const { balances, spentTotal } = computeLedger(
      members,
      [
        {
          amount: 1_200_000,
          paidByMemberId: 'a',
          shares: members.map((m) => ({ memberId: m.id, amount: 300_000 })),
        },
        {
          amount: 400_000,
          paidByMemberId: 'b',
          shares: [
            { memberId: 'a', amount: 200_000 },
            { memberId: 'b', amount: 200_000 },
          ],
        },
      ],
      [{ fromMemberId: 'c', toMemberId: 'a', amount: 300_000 }],
    );
    expect(spentTotal).toBe(1_600_000n);
    expect(balances.get('a')).toMatchObject({
      paid: 1_200_000n,
      owed: 500_000n,
      settledReceived: 300_000n,
      balance: 400_000n,
    });
    expect(balances.get('c')?.balance).toBe(0n);
    const total = [...balances.values()].reduce((s, b) => s + b.balance, 0n);
    expect(total).toBe(0n);
  });

  it('ignores rows whose shares do not add up or point outside the trip', () => {
    const { balances, spentTotal } = computeLedger(
      members,
      [
        {
          amount: 100,
          paidByMemberId: 'a',
          shares: [{ memberId: 'b', amount: 99 }],
        },
        {
          amount: 100,
          paidByMemberId: 'a',
          shares: [{ memberId: 'x', amount: 100 }],
        },
      ],
      [{ fromMemberId: 'a', toMemberId: 'a', amount: 10 }],
    );
    expect(spentTotal).toBe(0n);
    expect([...balances.values()].every((b) => b.balance === 0n)).toBe(true);
  });
});

describe('suggestTransfers', () => {
  it('settles everyone in at most n - 1 transfers', () => {
    const { balances } = computeLedger(
      members,
      [
        {
          amount: 1_000_000,
          paidByMemberId: 'a',
          shares: members.map((m) => ({ memberId: m.id, amount: 250_000 })),
        },
        {
          amount: 200_000,
          paidByMemberId: 'b',
          shares: members.map((m) => ({ memberId: m.id, amount: 50_000 })),
        },
      ],
      [],
    );
    const transfers = suggestTransfers(balances.values());
    expect(transfers.length).toBeLessThanOrEqual(members.length - 1);
    const after = new Map([...balances].map(([id, b]) => [id, b.balance]));
    for (const t of transfers) {
      after.set(t.fromMemberId, after.get(t.fromMemberId)! + t.amount);
      after.set(t.toMemberId, after.get(t.toMemberId)! - t.amount);
    }
    expect([...after.values()].every((v) => v === 0n)).toBe(true);
  });

  it('returns nothing when everyone is settled', () => {
    const { balances } = computeLedger(members, [], []);
    expect(suggestTransfers(balances.values())).toEqual([]);
  });
});
