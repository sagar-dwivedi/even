<script lang="ts">
  import { untrack } from 'svelte'
  import { api, message } from './api'
  import { formatPaise, parseRupees } from './money'
  import type { Expense, Trip } from './types'

  type Props = {
    trip: Trip
    editing: Expense | undefined
    ondone: () => void
    ondelete: (expense: Expense) => void
  }
  let { trip, editing, ondone, ondelete }: Props = $props()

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

  const share = $derived.by(() => {
    const paise = parseRupees(amount)
    if (!paise || sharedBy.length === 0) return ''
    const exact = paise % sharedBy.length === 0
    return `${exact ? '' : 'About '}${formatPaise(Math.floor(paise / sharedBy.length))} each`
  })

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

<!-- A native dialog gives focus trapping and Esc to close for free. -->
<dialog
  aria-labelledby="expense-title"
  {@attach (dialog) => dialog.showModal()}
  oncancel={(e) => saving && e.preventDefault()}
  onclose={ondone}
>
  <form onsubmit={save}>
    <h2 id="expense-title">{editing ? 'Edit expense' : 'Add expense'}</h2>

    <label class="amount">
      Amount (₹)
      <input bind:value={amount} inputmode="decimal" placeholder="0" autocomplete="off" required />
    </label>
    <label>
      What for?
      <input bind:value={note} placeholder="Dinner, cab, tickets…" required maxlength="100" />
    </label>
    <label>
      Paid by
      <select bind:value={payerId}>
        {#each trip.people as person (person.id)}
          <option value={person.id}>{person.name}</option>
        {/each}
      </select>
    </label>
    <fieldset>
      <legend>Split between</legend>
      <div class="chips">
        {#each trip.people as person (person.id)}
          <label class="chip">
            <input type="checkbox" value={person.id} bind:group={sharedBy} />
            {person.name}
          </label>
        {/each}
      </div>
      <p class="muted" aria-live="polite">{share}</p>
    </fieldset>

    {#if error}<p class="error" role="alert">{error}</p>{/if}

    <div class="buttons">
      <button type="button" disabled={saving} onclick={ondone}>Cancel</button>
      <button class="primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
    </div>
    {#if editing}
      <button type="button" class="danger" disabled={saving} onclick={() => ondelete(editing)}>
        Delete expense
      </button>
    {/if}
  </form>
</dialog>
