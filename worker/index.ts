import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { balances } from '../src/lib/settle'
import type { Expense, Payment, Person, Trip } from '../src/lib/types'

// Anyone holding a trip's id can read and change it, so every query filters by trip_id.
const app = new Hono<{ Bindings: Env }>().basePath('/api')

const MAX_PAISE = 1_000_000_000 // ₹1 crore
const MAX_ENTRIES = 500 // expenses or payments on one trip, so one link can't fill the database
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fail(message: string, status: 400 | 404 | 409 | 429 = 400): never {
  throw new HTTPException(status, { message })
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readBody(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => fail('Body must be JSON'))
  if (!isObject(body)) fail('Body must be a JSON object')
  return body
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') fail(`${field} is required`)
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max) fail(`${field} must be 1 to ${max} characters`)
  return trimmed
}

function amount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0 || value > MAX_PAISE) {
    fail('Enter an amount up to ₹1 crore')
  }
  return value
}

function newId(value: string): string {
  if (!UUID.test(value)) fail('id must be a UUID')
  return value
}

/** The ids of a trip's people. A trip always has some, so none means no such trip. */
async function members(db: D1Database, tripId: string): Promise<Set<string>> {
  const { results } = await db
    .prepare('SELECT id FROM people WHERE trip_id = ?')
    .bind(tripId)
    .all<{ id: string }>()
  if (results.length === 0) fail('Trip not found', 404)
  return new Set(results.map((p) => p.id))
}

function member(people: Set<string>, value: unknown, field: string): string {
  if (typeof value !== 'string' || !people.has(value)) fail(`${field} is not on this trip`)
  return value
}

/** Refuses a new row on a full trip. Edits to an existing row still save. */
async function room(db: D1Database, table: 'expenses' | 'payments', tripId: string, id: string) {
  const { results } = await db
    .prepare(`SELECT COUNT(*) AS others FROM ${table} WHERE trip_id = ? AND id <> ?`)
    .bind(tripId, id)
    .all<{ others: number }>()
  if ((results[0]?.others ?? 0) >= MAX_ENTRIES) fail(`A trip can have at most ${MAX_ENTRIES} ${table}`)
}

/**
 * Refuses paying more than is owed, e.g. two phones both marking the same debt paid.
 * The payment being saved is left out, so a retry still succeeds.
 */
async function stillOwed(db: D1Database, tripId: string, people: Set<string>, payment: Payment) {
  const [expenses, payments] = await db.batch([
    db
      .prepare(
        `SELECT payer_id AS payerId, amount_paise AS amountPaise, shared_by AS sharedBy
           FROM expenses WHERE trip_id = ?`,
      )
      .bind(tripId),
    db
      .prepare(
        `SELECT from_id AS fromId, to_id AS toId, amount_paise AS amountPaise
           FROM payments WHERE trip_id = ? AND id <> ?`,
      )
      .bind(tripId, payment.id),
  ])
  const balance = balances(
    [...people],
    rows<Omit<Expense, 'id' | 'note' | 'sharedBy'> & { sharedBy: string }>(expenses).map((e) => ({
      ...e,
      sharedBy: JSON.parse(e.sharedBy) as string[],
    })),
    rows<Payment>(payments),
  )
  const owes = -(balance.get(payment.fromId) ?? 0)
  const due = balance.get(payment.toId) ?? 0
  if (payment.amountPaise > Math.min(owes, due)) {
    fail('That is more than is still owed. It may already be marked as paid.', 409)
  }
}

// D1 can't know a query's row type, so this is the one place we assert it.
function rows<T>(result: D1Result | undefined): T[] {
  if (!result) throw new Error('Missing query result')
  return result.results as T[]
}

app.use(secureHeaders())
// Per visitor address and Cloudflare location, so it slows abuse rather than counting exactly.
app.use(async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const creating = c.req.method === 'POST' // only creating a trip is a POST
    const limiter = creating ? c.env.CREATE_LIMIT : c.env.WRITE_LIMIT
    const { success } = await limiter.limit({ key: c.req.header('cf-connecting-ip') ?? 'local' })
    if (!success) fail('Too many requests. Wait a minute and try again.', 429)
  }
  await next()
})
app.use(bodyLimit({ maxSize: 16 * 1024 }))
app.use(async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store')
})

app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status)
  // an object, so Workers Logs can filter by field
  console.error({ message: 'request failed', method: c.req.method, path: c.req.path, error: error.stack })
  return c.json({ error: 'Something went wrong' }, 500)
})

app.get('/health', (c) => c.json({ ok: true }))

app.post('/trips', async (c) => {
  const body = await readBody(c)
  const name = text(body.name, 'name', 80)
  if (!Array.isArray(body.people) || body.people.length < 2 || body.people.length > 30) {
    fail('people must list 2 to 30 names')
  }
  const names = body.people.map((n) => text(n, 'person name', 40))
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) fail('Names must be unique')

  const id = crypto.randomUUID()
  const db = c.env.DB
  await db.batch([
    db.prepare('INSERT INTO trips (id, name) VALUES (?, ?)').bind(id, name),
    ...names.map((person) =>
      db
        .prepare('INSERT INTO people (id, trip_id, name) VALUES (?, ?, ?)')
        .bind(crypto.randomUUID(), id, person),
    ),
  ])
  return c.json({ id }, 201)
})

app.get('/trips/:tripId', async (c) => {
  const tripId = c.req.param('tripId')
  const db = c.env.DB
  const [trips, people, expenses, payments] = await db.batch(
    [
      'SELECT id, name FROM trips WHERE id = ?',
      'SELECT id, name, upi_id AS upiId FROM people WHERE trip_id = ? ORDER BY rowid',
      `SELECT id, payer_id AS payerId, amount_paise AS amountPaise, note, shared_by AS sharedBy
         FROM expenses WHERE trip_id = ? ORDER BY rowid`,
      `SELECT id, from_id AS fromId, to_id AS toId, amount_paise AS amountPaise
         FROM payments WHERE trip_id = ? ORDER BY rowid`,
    ].map((sql) => db.prepare(sql).bind(tripId)),
  )
  const [found] = rows<Pick<Trip, 'id' | 'name'>>(trips)
  if (!found) fail('Trip not found', 404)

  const trip: Trip = {
    ...found,
    people: rows<Person>(people),
    expenses: rows<Omit<Expense, 'sharedBy'> & { sharedBy: string }>(expenses).map((e) => ({
      ...e,
      sharedBy: JSON.parse(e.sharedBy) as string[], // only this file writes the column
    })),
    payments: rows<Payment>(payments),
  }
  return c.json(trip)
})

// PUT with an id made by the client both creates and edits, so a retried save
// can't add twice, and "Undo" after a delete is just saving again.
app.put('/trips/:tripId/expenses/:id', async (c) => {
  const tripId = c.req.param('tripId')
  const id = newId(c.req.param('id'))
  const body = await readBody(c)
  const people = await members(c.env.DB, tripId)

  await room(c.env.DB, 'expenses', tripId, id)

  if (!Array.isArray(body.sharedBy) || body.sharedBy.length === 0) fail('sharedBy is required')
  const sharedBy = [...new Set(body.sharedBy.map((p) => member(people, p, 'sharedBy')))]

  const payerId = member(people, body.payerId, 'payerId')
  const values = [
    payerId,
    amount(body.amountPaise),
    text(body.note, 'note', 100),
    JSON.stringify(sharedBy),
  ]

  // An edit only updates, so it can't bring back an expense someone else deleted.
  if (body.editing === true) {
    const { meta } = await c.env.DB.prepare(
      `UPDATE expenses SET payer_id = ?, amount_paise = ?, note = ?, shared_by = ?
       WHERE id = ? AND trip_id = ?`,
    )
      .bind(...values, id, tripId)
      .run()
    if (meta.changes === 0) fail('Someone else deleted this expense', 404)
    return c.body(null, 204)
  }

  const { meta } = await c.env.DB.prepare(
    `INSERT INTO expenses (id, trip_id, payer_id, amount_paise, note, shared_by)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET payer_id = excluded.payer_id,
       amount_paise = excluded.amount_paise, note = excluded.note, shared_by = excluded.shared_by
     WHERE expenses.trip_id = excluded.trip_id`,
  )
    .bind(id, tripId, ...values)
    .run()
  if (meta.changes === 0) fail('id is already in use', 409)
  return c.body(null, 204)
})

// Someone who joins late. Earlier expenses keep their own list of sharers.
app.put('/trips/:tripId/people/:id', async (c) => {
  const tripId = c.req.param('tripId')
  const id = newId(c.req.param('id'))
  const name = text((await readBody(c)).name, 'name', 40)
  const { results } = await c.env.DB.prepare('SELECT id, name FROM people WHERE trip_id = ?')
    .bind(tripId)
    .all<Pick<Person, 'id' | 'name'>>()
  if (results.length === 0) fail('Trip not found', 404)
  if (results.some((p) => p.id === id)) return c.body(null, 204) // a retried save
  if (results.length >= 30) fail('A trip can have at most 30 people')
  if (results.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail('Names must be unique')

  const { meta } = await c.env.DB.prepare(
    'INSERT INTO people (id, trip_id, name) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING',
  )
    .bind(id, tripId, name)
    .run()
  if (meta.changes === 0) fail('id is already in use', 409)
  return c.body(null, 204)
})

app.put('/trips/:tripId/payments/:id', async (c) => {
  const tripId = c.req.param('tripId')
  const id = newId(c.req.param('id'))
  const body = await readBody(c)
  const people = await members(c.env.DB, tripId)
  const fromId = member(people, body.fromId, 'fromId')
  const toId = member(people, body.toId, 'toId')
  if (fromId === toId) fail('fromId and toId must differ')
  await room(c.env.DB, 'payments', tripId, id)
  const amountPaise = amount(body.amountPaise)
  // ponytail: check then insert, so two saves in the same instant can both pass
  await stillOwed(c.env.DB, tripId, people, { id, fromId, toId, amountPaise })

  const { meta } = await c.env.DB.prepare(
    `INSERT INTO payments (id, trip_id, from_id, to_id, amount_paise) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET from_id = excluded.from_id, to_id = excluded.to_id,
       amount_paise = excluded.amount_paise
     WHERE payments.trip_id = excluded.trip_id`,
  )
    .bind(id, tripId, fromId, toId, amountPaise)
    .run()
  if (meta.changes === 0) fail('id is already in use', 409)
  return c.body(null, 204)
})

for (const table of ['expenses', 'payments'] as const) {
  app.delete(`/trips/:tripId/${table}/:id`, async (c) => {
    await c.env.DB.prepare(`DELETE FROM ${table} WHERE id = ? AND trip_id = ?`)
      .bind(c.req.param('id'), c.req.param('tripId'))
      .run()
    return c.body(null, 204)
  })
}

export default app
