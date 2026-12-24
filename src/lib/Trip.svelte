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
  let editing = $state<Expense>()
  let deleted = $state<Expense>()
  let formNumber = $state(0)
  let shared = $state('')
  // One id per transfer until it saves, so a retry can't record a payment twice.
  const paymentIds = new Map<string, string>()

  const nameOf = (id: string) => trip?.people.find((p) => p.id === id)?.name ?? '?'
  const transfers = $derived(
    trip
      ? settle(balances(trip.people.map((p) => p.id), trip.expenses, trip.payments))
      : [],
  )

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
    if (await change('DELETE', `/expenses/${expense.id}`)) deleted = expense
  }

  async function undo() {
    if (!deleted) return
    const { id, ...expense } = deleted
    if (await change('PUT', `/expenses/${id}`, expense)) deleted = undefined
  }

  function done() {
    editing = undefined
    formNumber++
    load()
  }

  function edit(expense: Expense) {
    editing = expense
    scrollTo({ top: 0, behavior: 'smooth' })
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
  <h1>{trip.name}</h1>
  <button onclick={share}>Share</button>
  {#if shared}<p role="status">{shared}</p>{/if}

  {#key `${editing?.id}:${formNumber}`}
    <ExpenseForm {trip} {editing} ondone={done} />
  {/key}

  <h2>Who pays whom</h2>
  <ul>
    {#each transfers as transfer}
      <li>
        <span>
          {nameOf(transfer.fromId)} pays {nameOf(transfer.toId)}
          <strong>{formatPaise(transfer.amountPaise)}</strong>
        </span>
        <button disabled={busy} onclick={() => markPaid(transfer)}>Mark paid</button>
      </li>
    {:else}
      <li>All even.</li>
    {/each}
  </ul>

  {#if deleted}
    <p role="status">Deleted “{deleted.note}”. <button disabled={busy} onclick={undo}>Undo</button></p>
  {/if}

  <h2>Expenses</h2>
  <ul>
    {#each trip.expenses.toReversed() as expense (expense.id)}
      <li>
        <span>
          {expense.note} <strong>{formatPaise(expense.amountPaise)}</strong>
          <small>
            {nameOf(expense.payerId)} paid, shared by {expense.sharedBy.map(nameOf).join(', ')}
          </small>
        </span>
        <span class="actions">
          <button disabled={busy} onclick={() => edit(expense)}>Edit</button>
          <button disabled={busy} onclick={() => remove(expense)}>Delete</button>
        </span>
      </li>
    {:else}
      <li>Nothing yet.</li>
    {/each}
  </ul>

  {#if trip.payments.length}
    <h2>Paid</h2>
    <ul>
      {#each trip.payments as payment (payment.id)}
        <li>
          <span>
            {nameOf(payment.fromId)} paid {nameOf(payment.toId)}
            <strong>{formatPaise(payment.amountPaise)}</strong>
          </span>
          <button disabled={busy} onclick={() => change('DELETE', `/payments/${payment.id}`)}>
            Undo
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{:else if !error}
  <p>Loading…</p>
{/if}
