import { expect, test } from 'bun:test'
import { balances, settle } from './settle'

const people = ['asha', 'ravi', 'meera']
const dinner = { payerId: 'asha', amountPaise: 90000, sharedBy: people }

test('splits equally and says who pays whom', () => {
  expect(settle(balances(people, [dinner]))).toEqual([
    { fromId: 'meera', toId: 'asha', amountPaise: 30000 },
    { fromId: 'ravi', toId: 'asha', amountPaise: 30000 },
  ])
})

test('only those sharing an expense owe for it', () => {
  const cab = { payerId: 'ravi', amountPaise: 500, sharedBy: ['asha', 'ravi'] }
  expect(Object.fromEntries(balances(people, [cab]))).toEqual({ asha: -250, ravi: 250, meera: 0 })
})

test('spare paise are handed out one each', () => {
  const b = balances(people, [{ ...dinner, amountPaise: 100 }])
  expect(Object.fromEntries(b)).toEqual({ asha: 66, meera: -33, ravi: -33 })
})

test('a payment stays counted when expenses are added later', () => {
  const paid = [{ fromId: 'ravi', toId: 'asha', amountPaise: 30000 }]
  const b = balances(people, [dinner, dinner], paid)
  expect(Object.fromEntries(b)).toEqual({ asha: 90000, ravi: -30000, meera: -60000 })
})

test('nothing to settle', () => {
  expect(settle(balances(people, []))).toEqual([])
  expect(settle(new Map())).toEqual([])
})

test('rejects bad input', () => {
  expect(() => balances(people, [{ ...dinner, amountPaise: 10.5 }])).toThrow('Invalid amount')
  expect(() => balances(people, [{ ...dinner, amountPaise: -1 }])).toThrow('Invalid amount')
  expect(() => balances(people, [{ ...dinner, sharedBy: [] }])).toThrow('nobody')
  expect(() => balances(people, [{ ...dinner, payerId: 'zed' }])).toThrow('Unknown person')
})

test('random trips always end at zero', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f']
  const random = (n: number) => Math.floor(Math.random() * n)
  for (let run = 0; run < 500; run++) {
    const expenses = Array.from({ length: 1 + random(10) }, () => ({
      payerId: ids[random(ids.length)]!, // the index is always in range
      amountPaise: 1 + random(100000),
      sharedBy: ids.slice(random(ids.length)),
    }))
    const payments = settle(balances(ids, expenses))
    expect(payments.length).toBeLessThan(ids.length)
    expect([...balances(ids, expenses, payments).values()]).toEqual([0, 0, 0, 0, 0, 0])
  }
})
