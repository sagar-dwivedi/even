// The API's data, shared by the worker, the screens and the tests.
export type Person = { id: string; name: string; upiId: string | null }

export type Expense = {
  id: string
  payerId: string
  amountPaise: number
  note: string
  sharedBy: string[]
}

/** Money going from one person to another. */
export type Transfer = { fromId: string; toId: string; amountPaise: number }

/** A transfer that has been marked as paid. */
export type Payment = Transfer & { id: string }

export type Trip = {
  id: string
  name: string
  people: Person[]
  expenses: Expense[]
  payments: Payment[]
}
