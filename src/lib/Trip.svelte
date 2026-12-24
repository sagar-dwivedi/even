<script lang="ts">
  import { api, message } from './api'
  import ExpenseForm from './ExpenseForm.svelte'
  import { formatPaise } from './money'
  import { balances, settle } from './settle'
  import type { Expense, Transfer, Trip } from './types'

  let { tripId }: { tripId: string } = $props()

  let trip = $state<Trip>()
  let error = $state('')
  let busy = $state(false)
  // Set while the add/edit dialog is open.
  let form = $state<{ editing: Expense | undefined }>()
  let deleted = $state<Expense>()
  let shared = $state('')
  // One id per transfer until it saves, so a retry can't record a payment twice.
  const paymentIds = new Map<string, string>()

  const nameOf = (id: string) => trip?.people.find((p) => p.id === id)?.name ?? '?'
  const transfers = $derived(
    trip
      ? settle(balances(trip.people.map((p) => p.id), trip.expenses, trip.payments))
      : [],
  )

  const total = $derived(trip?.expenses.reduce((sum, e) => sum + e.amountPaise, 0) ?? 0)

  function sharedLabel({ sharedBy }: Expense): string {
    if (sharedBy.length === trip?.people.length) return 'everyone'
    return sharedBy.length > 3 ? `${sharedBy.length} people` : sharedBy.map(nameOf).join(', ')
  }

  async function load() {
    try {
      const response = await api('GET', `/trips/${tripId}`)
      trip = await response.json()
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
    if (await change('PUT', `/payments/${id}`, transfer)) paymentIds.delete(key)
  }

  async function remove(expense: Expense) {
    form = undefined
    if (await change('DELETE', `/expenses/${expense.id}`)) deleted = expense
  }

  async function undo() {
    if (!deleted) return
    const { id, ...expense } = deleted
    if (await change('PUT', `/expenses/${id}`, expense)) deleted = undefined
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

<svelte:window onfocus={load} />

{#if error}
  <p class="error" role="alert">{error} <button onclick={load}>Reload</button></p>
{/if}

{#if trip}
  <header>
    <div>
      <h1>{trip.name}</h1>
      <p class="muted">{trip.people.length} people · {formatPaise(total)} spent</p>
    </div>
    <button onclick={share}>Share</button>
  </header>
  {#if shared}<p role="status">{shared}</p>{/if}

  <div class="columns">
  <section class="card">
    <h2>Who pays whom</h2>
    <ul>
      {#each transfers as transfer}
        <li>
          <span>
            {nameOf(transfer.fromId)} → {nameOf(transfer.toId)}
            <strong class="money">{formatPaise(transfer.amountPaise)}</strong>
          </span>
          <button disabled={busy} onclick={() => markPaid(transfer)}>Mark paid</button>
        </li>
      {:else}
        <li class="muted">
          {trip.expenses.length ? 'All even. Nothing left to pay.' : 'Add an expense to start.'}
        </li>
      {/each}
    </ul>
  </section>

  {#if trip.expenses.length}
    <section class="card">
      <h2>Expenses</h2>
      <ul>
        {#each trip.expenses.toReversed() as expense (expense.id)}
          <li>
            <button class="row" disabled={busy} onclick={() => (form = { editing: expense })}>
              <span>
                {expense.note}
                <small>
                  {nameOf(expense.payerId)} paid · {sharedLabel(expense)}
                </small>
              </span>
              <strong>{formatPaise(expense.amountPaise)}</strong>
              <span class="muted" aria-hidden="true">›</span>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if trip.payments.length}
    <section class="card">
      <h2>Paid</h2>
      <ul>
        {#each trip.payments as payment (payment.id)}
          <li>
            <span>
              {nameOf(payment.fromId)} → {nameOf(payment.toId)}
              <small>{formatPaise(payment.amountPaise)}</small>
            </span>
            <button disabled={busy} onclick={() => change('DELETE', `/payments/${payment.id}`)}>
              Undo
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  </div>

  <div class="bottom">
    {#if deleted}
      <p class="toast" role="status">
        Deleted “{deleted.note}” <button disabled={busy} onclick={undo}>Undo</button>
      </p>
    {/if}
    <button class="primary" onclick={() => (form = { editing: undefined })}>Add expense</button>
  </div>

  {#if form}
    <ExpenseForm {trip} editing={form.editing} ondone={done} ondelete={remove} />
  {/if}
{:else if !error}
  <p class="muted">Loading…</p>
{/if}
