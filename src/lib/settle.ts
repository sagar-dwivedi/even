// All money is whole paise, so there is no floating point rounding.
export type Expense = { payerId: string; amountPaise: number; sharedBy: string[] }
export type Payment = { fromId: string; toId: string; amountPaise: number }

/** Positive: the group owes this person. Negative: they owe the group. Sums to zero. */
export function balances(
  peopleIds: string[],
  expenses: Expense[],
  payments: Payment[] = [],
): Map<string, number> {
  const result = new Map(peopleIds.map((id) => [id, 0]))

  function add(id: string, paise: number) {
    const current = result.get(id)
    if (current === undefined) throw new Error(`Unknown person: ${id}`)
    result.set(id, current + paise)
  }

  function assertAmount(paise: number) {
    if (!Number.isSafeInteger(paise) || paise <= 0) throw new Error(`Invalid amount: ${paise}`)
  }

  for (const { payerId, amountPaise, sharedBy } of expenses) {
    assertAmount(amountPaise)
    const sharers = [...new Set(sharedBy)].sort()
    if (sharers.length === 0) throw new Error('Expense is shared by nobody')

    const share = Math.floor(amountPaise / sharers.length)
    const spare = amountPaise % sharers.length
    add(payerId, amountPaise)
    // ponytail: spare paise always go to the first ids; rotate them if anyone ever cares
    sharers.forEach((id, i) => add(id, -(share + (i < spare ? 1 : 0))))
  }

  for (const { fromId, toId, amountPaise } of payments) {
    assertAmount(amountPaise)
    add(fromId, amountPaise)
    add(toId, -amountPaise)
  }

  return result
}

/** Who pays whom: the biggest debtor pays the biggest creditor until all are at zero. */
export function settle(balance: Map<string, number>): Payment[] {
  const left = new Map(balance)
  const result: Payment[] = []

  // ponytail: rescans everyone per payment, fine for a group of friends
  while (true) {
    const sorted = [...left].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    const [fromId, debt] = sorted[0] ?? ['', 0]
    const [toId, credit] = sorted.at(-1) ?? ['', 0]
    if (debt >= 0 || credit <= 0) return result

    const amountPaise = Math.min(-debt, credit)
    result.push({ fromId, toId, amountPaise })
    left.set(fromId, debt + amountPaise)
    left.set(toId, credit - amountPaise)
  }
}
