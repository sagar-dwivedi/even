<script lang="ts">
  import { api, message } from './api'
  import Avatar from './Avatar.svelte'
  import ExpenseForm from './ExpenseForm.svelte'
  import { formatPaise } from './money'
  import { rememberTrip } from './recent'
  import { balances, settle } from './settle'
  import type { Expense, Transfer, Trip } from './types'

  let { tripId }: { tripId: string } = $props()

  let trip = $state<Trip>()
  let error = $state('')
  let busy = $state(false)
  const missing = $derived(!trip && error === 'Trip not found')
  // Set while the add/edit dialog is open.
  let form = $state<{ editing: Expense | undefined }>()
  let toast = $state<{ text: string; undo: () => Promise<boolean> }>()
  let newName = $state('')
  let personId = crypto.randomUUID()
  let shared = $state('')
  // One id per transfer until it saves, so a retry can't record a payment twice.
  const paymentIds = new Map<string, string>()

  const nameOf = (id: string) => trip?.people.find((p) => p.id === id)?.name ?? '?'
  const transfers = $derived(
    trip
      ? settle(balances(trip.people.map((p) => p.id), trip.expenses, trip.payments))
      : [],
  )

  const balance = $derived(
    trip
      ? balances(trip.people.map((p) => p.id), trip.expenses, trip.payments)
      : new Map<string, number>(),
  )
  const total = $derived(trip?.expenses.reduce((sum, e) => sum + e.amountPaise, 0) ?? 0)

  function sharedLabel({ sharedBy }: Expense): string {
    if (sharedBy.length === trip?.people.length) return 'everyone'
    return sharedBy.length > 3 ? `${sharedBy.length} people` : sharedBy.map(nameOf).join(', ')
  }

  let loadedAt = 0

  async function load() {
    loadedAt = Date.now()
    try {
      const response = await api('GET', `/trips/${tripId}`)
      const loaded: Trip = await response.json()
      trip = loaded
      rememberTrip(loaded)
      error = ''
    } catch (e) {
      error = message(e)
    }
  }

  async function change(method: string, path: string, body?: unknown): Promise<boolean> {
    busy = true
    try {
      await api(method, `/trips/${tripId}${path}`, body)
      await load()
      return true
    } catch (e) {
      await load()
      error = message(e)
      return false
    } finally {
      busy = false
    }
  }

  async function markPaid(transfer: Transfer) {
    const key = `${transfer.fromId}:${transfer.toId}:${transfer.amountPaise}`
    const id = paymentIds.get(key) ?? crypto.randomUUID()
    paymentIds.set(key, id)
    if (!(await change('PUT', `/payments/${id}`, transfer))) return
    paymentIds.delete(key)
    toast = { text: 'Marked as paid', undo: () => change('DELETE', `/payments/${id}`) }
  }

  async function remove(expense: Expense) {
    form = undefined
    if (!(await change('DELETE', `/expenses/${expense.id}`))) return
    const { id, ...saved } = expense
    toast = { text: `Deleted “${expense.note}”`, undo: () => change('PUT', `/expenses/${id}`, saved) }
  }

  async function undo() {
    if (await toast?.undo()) toast = undefined
  }

  // The message leaves by itself; a newer one restarts the clock.
  $effect(() => {
    if (!toast) return
    const timer = setTimeout(() => (toast = undefined), 8000)
    return () => clearTimeout(timer)
  })

  async function addPerson(event: SubmitEvent) {
    event.preventDefault()
    if (!(await change('PUT', `/people/${personId}`, { name: newName }))) return
    newName = ''
    personId = crypto.randomUUID()
  }

  // Coming back to the tab picks up others' changes, without refetching on every click away.
  function refresh() {
    if (Date.now() - loadedAt > 10_000) load()
  }

  function done() {
    form = undefined
    load()
  }

  async function share() {
    const lines = transfers.map(
      (t) => `${nameOf(t.fromId)} pays ${nameOf(t.toId)} ${formatPaise(t.amountPaise)}`,
    )
    const text = [trip?.name, ...lines].join('\n')
    try {
      if (navigator.share) await navigator.share({ text, url: location.href })
      else {
        await navigator.clipboard.writeText(`${text}\n${location.href}`)
        shared = 'Copied. Paste it in your group chat.'
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) shared = 'Copy the address bar.'
    }
  }

  load()
</script>

<svelte:window onfocus={refresh} />

<nav>
  <a href="/">‹ All trips</a>
</nav>

{#if error && !missing}
  <p class="error" role="alert">{error} <button onclick={load}>Reload</button></p>
{/if}

{#if trip}
  <header>
    <div>
      <h1>{trip.name}</h1>
      <p class="muted">
        {formatPaise(total)} spent · {trip.people.length} people
      </p>
    </div>
    <button class="quiet" onclick={share}>Share</button>
  </header>
  {#if shared}<p role="status">{shared}</p>{/if}

  <div class="trip">
    <section class="settle">
      <h2>Who pays whom</h2>
      <ul>
        {#each transfers as transfer}
          <li>
            <Avatar name={nameOf(transfer.fromId)} />
            <span>
              {nameOf(transfer.fromId)} → {nameOf(transfer.toId)}
              <strong class="money">{formatPaise(transfer.amountPaise)}</strong>
            </span>
            <button class="quiet" disabled={busy} onclick={() => markPaid(transfer)}>Mark paid</button>
          </li>
        {:else}
          <li class="empty">
            {trip.expenses.length ? '🎉 All even. Nothing left to pay.' : 'Nothing to settle yet.'}
          </li>
        {/each}
      </ul>
    </section>

    <section class="expenses">
      <h2>Expenses</h2>
      <ul>
        {#each trip.expenses.toReversed() as expense (expense.id)}
          <li>
            <button class="row" disabled={busy} onclick={() => (form = { editing: expense })}>
              <Avatar name={nameOf(expense.payerId)} />
              <span>
                {expense.note}
                <small>{nameOf(expense.payerId)} paid · {sharedLabel(expense)}</small>
              </span>
              <strong>{formatPaise(expense.amountPaise)}</strong>
            </button>
          </li>
        {:else}
          <li class="empty">
            Tap <b>Add expense</b> when someone pays for something.
          </li>
        {/each}
      </ul>
    </section>

    <div class="extra">
      {#if trip.payments.length}
        <details>
          <summary><h2>Paid ({trip.payments.length})</h2></summary>
          <ul>
            {#each trip.payments as payment (payment.id)}
              <li>
                <Avatar name={nameOf(payment.fromId)} />
                <span>
                  {nameOf(payment.fromId)} → {nameOf(payment.toId)}
                  <small>{formatPaise(payment.amountPaise)}</small>
                </span>
                <button
                  class="quiet"
                  disabled={busy}
                  onclick={() => {
                    toast = undefined
                    change('DELETE', `/payments/${payment.id}`)
                  }}
                >
                  Undo
                </button>
              </li>
            {/each}
          </ul>
        </details>
      {/if}

      <details>
        <summary><h2>People ({trip.people.length})</h2></summary>
        <ul>
          {#each trip.people as person (person.id)}
            {const net = $derived(balance.get(person.id) ?? 0)}
            <li>
              <Avatar name={person.name} />
              <span>{person.name}</span>
              <strong class={{ owes: net < 0, gets: net > 0 }}>
                {net > 0 ? `gets ${formatPaise(net)}` : net < 0 ? `owes ${formatPaise(-net)}` : 'even'}
              </strong>
            </li>
          {/each}
        </ul>
        {#if trip.people.length < 30}
          <form class="add-person" onsubmit={addPerson}>
            <input
              bind:value={newName}
              aria-label="New person's name"
              placeholder="Someone else?"
              required
              maxlength="40"
            />
            <button disabled={busy}>Add</button>
          </form>
        {/if}
      </details>
    </div>
  </div>

  <div class="bottom">
    {#if toast}
      <p class="toast" role="status">
        {toast.text} <button class="quiet" disabled={busy} onclick={undo}>Undo</button>
      </p>
    {/if}
    <button class="primary" onclick={() => (form = { editing: undefined })}>+ Add expense</button>
  </div>

  {#if form}
    <ExpenseForm {trip} editing={form.editing} ondone={done} oncancel={() => (form = undefined)} ondelete={remove} />
  {/if}
{:else if missing}
  <div class="missing">
    <h1>We can't find that trip</h1>
    <p class="muted">The link may be cut off. Ask whoever shared it to send it again.</p>
    <a class="button primary" href="/">Start a new trip</a>
  </div>
{:else if !error}
  <p class="muted">Loading…</p>
{/if}
