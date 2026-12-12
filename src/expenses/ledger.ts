/**
 * Sổ chi của một chuyến, tính thuần từ dữ liệu (không đọc DB).
 *
 * Với mỗi thành viên:
 *   paid    = tổng các khoản người đó đứng ra trả
 *   owed    = tổng phần người đó phải chịu
 *   balance = paid − owed + đã chuyển trả − đã nhận
 * balance > 0: nhóm còn nợ người này; < 0: người này còn nợ nhóm.
 * Tổng balance của cả chuyến luôn bằng 0.
 */

export type LedgerMember = { id: string; displayName: string };
export type LedgerExpense = {
  amount: number;
  paidByMemberId: string;
  shares: { memberId: string; amount: number }[];
};
export type LedgerSettlement = {
  fromMemberId: string;
  toMemberId: string;
  amount: number;
};

export type MemberBalance = {
  memberId: string;
  displayName: string;
  paid: bigint;
  owed: bigint;
  settledPaid: bigint;
  settledReceived: bigint;
  balance: bigint;
};

export type Transfer = {
  fromMemberId: string;
  toMemberId: string;
  amount: bigint;
};

function validExpense(expense: LedgerExpense, known: Set<string>): boolean {
  if (!known.has(expense.paidByMemberId)) return false;
  if (!Number.isSafeInteger(expense.amount) || expense.amount <= 0)
    return false;
  let total = 0n;
  for (const share of expense.shares) {
    if (!known.has(share.memberId)) return false;
    if (!Number.isSafeInteger(share.amount) || share.amount < 0) return false;
    total += BigInt(share.amount);
  }
  return total === BigInt(expense.amount);
}

export function computeLedger(
  members: LedgerMember[],
  expenses: LedgerExpense[],
  settlements: LedgerSettlement[],
): { balances: Map<string, MemberBalance>; spentTotal: bigint } {
  const balances = new Map<string, MemberBalance>(
    members.map(({ id, displayName }) => [
      id,
      {
        memberId: id,
        displayName,
        paid: 0n,
        owed: 0n,
        settledPaid: 0n,
        settledReceived: 0n,
        balance: 0n,
      },
    ]),
  );
  const known = new Set(balances.keys());
  let spentTotal = 0n;
  for (const expense of expenses) {
    // Dòng hỏng (không nên có vì đã kiểm khi ghi) bị bỏ qua thay vì làm sai số dư.
    if (!validExpense(expense, known)) continue;
    const amount = BigInt(expense.amount);
    spentTotal += amount;
    const payer = balances.get(expense.paidByMemberId)!;
    payer.paid += amount;
    payer.balance += amount;
    for (const share of expense.shares) {
      const member = balances.get(share.memberId)!;
      member.owed += BigInt(share.amount);
      member.balance -= BigInt(share.amount);
    }
  }
  for (const settlement of settlements) {
    const from = balances.get(settlement.fromMemberId);
    const to = balances.get(settlement.toMemberId);
    if (
      !from ||
      !to ||
      from === to ||
      !Number.isSafeInteger(settlement.amount) ||
      settlement.amount <= 0
    )
      continue;
    const amount = BigInt(settlement.amount);
    from.balance += amount;
    from.settledPaid += amount;
    to.balance -= amount;
    to.settledReceived += amount;
  }
  return { balances, spentTotal };
}

/**
 * Gợi ý chuyển khoản để tất toán: ghép người nợ nhiều nhất với người được
 * nợ nhiều nhất. Mỗi lần ghép tất toán ít nhất một người, nên tối đa n − 1
 * lần chuyển. Thứ tự ổn định theo số tiền rồi theo ID.
 */
export function suggestTransfers(
  balances: Iterable<MemberBalance>,
): Transfer[] {
  const creditors: { id: string; amount: bigint }[] = [];
  const debtors: { id: string; amount: bigint }[] = [];
  for (const { memberId, balance } of balances) {
    if (balance > 0n) creditors.push({ id: memberId, amount: balance });
    else if (balance < 0n) debtors.push({ id: memberId, amount: -balance });
  }
  const order = (
    a: { id: string; amount: bigint },
    b: { id: string; amount: bigint },
  ) =>
    a.amount === b.amount
      ? a.id.localeCompare(b.id)
      : a.amount > b.amount
        ? -1
        : 1;
  const transfers: Transfer[] = [];
  while (creditors.length && debtors.length) {
    creditors.sort(order);
    debtors.sort(order);
    const creditor = creditors[0];
    const debtor = debtors[0];
    const amount =
      creditor.amount < debtor.amount ? creditor.amount : debtor.amount;
    transfers.push({
      fromMemberId: debtor.id,
      toMemberId: creditor.id,
      amount,
    });
    creditor.amount -= amount;
    debtor.amount -= amount;
    if (creditor.amount === 0n) creditors.shift();
    if (debtor.amount === 0n) debtors.shift();
  }
  return transfers;
}
