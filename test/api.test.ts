import { beforeEach, expect, test } from 'bun:test'
import type { Trip } from '../src/lib/types'
import app from '../worker/index'
import { testDb } from './d1'

let DB: D1Database
let allowed = true
const limiter: RateLimit = { limit: async () => ({ success: allowed }) }
beforeEach(async () => {
  allowed = true
  DB = await testDb()
})

function call(method: string, path: string, body?: unknown) {
  const init = { method, body: body === undefined ? undefined : JSON.stringify(body) }
  return app.request(`/api${path}`, init, { DB, CREATE_LIMIT: limiter, WRITE_LIMIT: limiter })
}

async function makeTrip(name = 'Goa') {
  const created = await call('POST', '/trips', { name, people: ['Asha', 'Ravi'] })
  const { id }: Pick<Trip, 'id'> = await created.json()
  const [asha, ravi] = (await load(id)).people
  if (!asha || !ravi) throw new Error('Trip was not created')
  return { id, asha: asha.id, ravi: ravi.id }
}

async function load(id: string): Promise<Trip> {
  return (await call('GET', `/trips/${id}`)).json()
}

const expenseId = crypto.randomUUID()

test('saving an expense twice adds it once, and saving again edits it', async () => {
  const { id, asha, ravi } = await makeTrip()
  const path = `/trips/${id}/expenses/${expenseId}`
  const expense = { payerId: asha, amountPaise: 500, note: 'Cab', sharedBy: [asha, ravi] }

  expect((await call('PUT', path, expense)).status).toBe(204)
  expect((await call('PUT', path, expense)).status).toBe(204)
  expect((await load(id)).expenses).toHaveLength(1)

  await call('PUT', path, { ...expense, amountPaise: 700 })
  expect((await load(id)).expenses).toMatchObject([{ amountPaise: 700, sharedBy: [asha, ravi] }])

  await call('DELETE', path)
  expect((await load(id)).expenses).toEqual([])
})

test('records and removes a payment', async () => {
  const { id, asha, ravi } = await makeTrip()
  const path = `/trips/${id}/payments/${crypto.randomUUID()}`
  const payment = { fromId: ravi, toId: asha, amountPaise: 250 }
  const expense = { payerId: asha, amountPaise: 500, note: 'Cab', sharedBy: [asha, ravi] }
  await call('PUT', `/trips/${id}/expenses/${expenseId}`, expense)

  expect((await call('PUT', path, payment)).status).toBe(204)
  expect((await load(id)).payments).toHaveLength(1)
  await call('DELETE', path)
  expect((await load(id)).payments).toEqual([])
})

test("one trip can't touch another", async () => {
  const goa = await makeTrip()
  const pune = await makeTrip('Pune')
  const mine = { payerId: goa.asha, amountPaise: 500, note: 'Cab', sharedBy: [goa.asha] }
  await call('PUT', `/trips/${goa.id}/expenses/${expenseId}`, mine)

  const theirs = { payerId: pune.asha, amountPaise: 1, note: 'x', sharedBy: [pune.asha] }
  expect((await call('PUT', `/trips/${pune.id}/expenses/${expenseId}`, theirs)).status).toBe(409)
  await call('DELETE', `/trips/${pune.id}/expenses/${expenseId}`)
  expect((await load(goa.id)).expenses).toMatchObject([{ amountPaise: 500 }])

  const outsider = { ...mine, payerId: pune.asha }
  expect((await call('PUT', `/trips/${goa.id}/expenses/${expenseId}`, outsider)).status).toBe(400)
})

test('rejects bad input', async () => {
  const { id, asha } = await makeTrip()
  const path = `/trips/${id}/expenses/${expenseId}`
  const good = { payerId: asha, amountPaise: 500, note: 'Cab', sharedBy: [asha] }

  for (const bad of [
    { ...good, amountPaise: 10.5 },
    { ...good, amountPaise: -1 },
    { ...good, amountPaise: '500' },
    { ...good, note: ' ' },
    { ...good, sharedBy: [] },
    null,
  ]) {
    expect((await call('PUT', path, bad)).status).toBe(400)
  }
  expect((await call('PUT', `/trips/${id}/expenses/abc`, good)).status).toBe(400)
  expect((await call('POST', '/trips', { name: 'x', people: ['A', 'a'] })).status).toBe(400)
  expect((await call('GET', '/trips/nope')).status).toBe(404)
  expect((await call('PUT', `/trips/nope/expenses/${expenseId}`, good)).status).toBe(404)
})

test('someone can join late, once', async () => {
  const { id } = await makeTrip()
  const path = `/trips/${id}/people/${crypto.randomUUID()}`
  expect((await call('PUT', path, { name: 'Meera' })).status).toBe(204)
  expect((await call('PUT', path, { name: 'Meera' })).status).toBe(204)
  expect((await load(id)).people.map((p) => p.name)).toEqual(['Asha', 'Ravi', 'Meera'])

  const again = `/trips/${id}/people/${crypto.randomUUID()}`
  expect((await call('PUT', again, { name: 'asha' })).status).toBe(400)
  expect((await call('PUT', `/trips/nope/people/${crypto.randomUUID()}`, { name: 'x' })).status).toBe(404)
})

test('a rate-limited visitor cannot write but can still read', async () => {
  const { id } = await makeTrip()
  allowed = false
  expect((await call('POST', '/trips', { name: 'x', people: ['a', 'b'] })).status).toBe(429)
  expect((await call('DELETE', `/trips/${id}/expenses/${expenseId}`)).status).toBe(429)
  expect((await call('GET', `/trips/${id}`)).status).toBe(200)
})

test('a full trip refuses new expenses but still saves edits', async () => {
  const { id, asha, ravi } = await makeTrip()
  const expense = { payerId: asha, amountPaise: 100, note: 'Tea', sharedBy: [asha, ravi] }
  const ids = Array.from({ length: 500 }, () => crypto.randomUUID())
  for (const each of ids) await call('PUT', `/trips/${id}/expenses/${each}`, expense)

  expect((await call('PUT', `/trips/${id}/expenses/${crypto.randomUUID()}`, expense)).status).toBe(400)
  expect((await call('PUT', `/trips/${id}/expenses/${ids[0]}`, expense)).status).toBe(204)
})

test('a debt cannot be paid twice, but the same save can be retried', async () => {
  const { id, asha, ravi } = await makeTrip()
  const expense = { payerId: asha, amountPaise: 600, note: 'Cab', sharedBy: [asha, ravi] }
  await call('PUT', `/trips/${id}/expenses/${crypto.randomUUID()}`, expense)

  const payment = { fromId: ravi, toId: asha, amountPaise: 300 }
  const path = `/trips/${id}/payments/${crypto.randomUUID()}`
  expect((await call('PUT', path, payment)).status).toBe(204)
  expect((await call('PUT', path, payment)).status).toBe(204)
  expect((await call('PUT', `/trips/${id}/payments/${crypto.randomUUID()}`, payment)).status).toBe(409)
  expect((await load(id)).payments).toHaveLength(1)
})

test('editing a deleted expense does not bring it back', async () => {
  const { id, asha, ravi } = await makeTrip()
  const path = `/trips/${id}/expenses/${crypto.randomUUID()}`
  const expense = { payerId: asha, amountPaise: 600, note: 'Cab', sharedBy: [asha, ravi] }
  await call('PUT', path, expense)
  expect((await call('PUT', path, { ...expense, amountPaise: 700, editing: true })).status).toBe(204)

  await call('DELETE', path)
  expect((await call('PUT', path, { ...expense, editing: true })).status).toBe(404)
  expect((await load(id)).expenses).toEqual([])
})
