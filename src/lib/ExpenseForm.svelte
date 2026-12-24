<script lang="ts">
  import { untrack } from 'svelte'
  import { api, message } from './api'
  import { parseRupees } from './money'
  import type { Expense, Trip } from './types'

  type Props = { trip: Trip; editing: Expense | undefined; ondone: () => void }
  let { trip, editing, ondone }: Props = $props()

  // The parent recreates this form for each expense, so the props are only read once.
  const initial = untrack(() => {
    const remembered = localStorage.getItem(`payer:${trip.id}`)
    const everyone = trip.people.map((p) => p.id)
    return {
      // Kept until the save succeeds, so retrying can't add the expense twice.
      id: editing?.id ?? crypto.randomUUID(),
      amount: editing ? String(editing.amountPaise / 100) : '',
      note: editing?.note ?? '',
      payerId: editing?.payerId ?? (everyone.find((id) => id === remembered) || everyone[0] || ''),
      sharedBy: editing?.sharedBy ?? everyone,
    }
  })

  let amount = $state(initial.amount)
  let note = $state(initial.note)
  let payerId = $state(initial.payerId)
  let sharedBy = $state([...initial.sharedBy])
  let saving = $state(false)
  let error = $state('')

  async function save(event: SubmitEvent) {
    event.preventDefault()
    const amountPaise = parseRupees(amount)
    if (!amountPaise) return void (error = 'Enter an amount, like 450 or 99.50')
    if (sharedBy.length === 0) return void (error = 'Pick at least one person')

    saving = true
    error = ''
    try {
      const expense = { payerId, amountPaise, note, sharedBy }
      await api('PUT', `/trips/${trip.id}/expenses/${initial.id}`, expense)
      localStorage.setItem(`payer:${trip.id}`, payerId)
      ondone()
    } catch (e) {
      error = message(e)
    } finally {
      saving = false
    }
  }
</script>

<form onsubmit={save}>
  <h2>{editing ? 'Edit expense' : 'Add expense'}</h2>
  <label>Amount (₹) <input bind:value={amount} inputmode="decimal" required /></label>
  <label>What for? <input bind:value={note} required maxlength="100" /></label>
  <label>
    Paid by
    <select bind:value={payerId}>
      {#each trip.people as person (person.id)}
        <option value={person.id}>{person.name}</option>
      {/each}
    </select>
  </label>
  <fieldset>
    <legend>Shared by</legend>
    {#each trip.people as person (person.id)}
      <label class="check">
        <input type="checkbox" value={person.id} bind:group={sharedBy} />
        {person.name}
      </label>
    {/each}
  </fieldset>

  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <button class="primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
  {#if editing}<button type="button" onclick={ondone}>Cancel</button>{/if}
</form>
