<script lang="ts">
  import { untrack } from 'svelte'
  import { api, message } from './api'
  import Avatar from './Avatar.svelte'
  import { formatPaise, parseRupees } from './money'
  import type { Expense, Trip } from './types'

  type Props = {
    trip: Trip
    editing: Expense | undefined
    ondone: () => void
    oncancel: () => void
    ondelete: (expense: Expense) => void
  }
  let { trip, editing, ondone, oncancel, ondelete }: Props = $props()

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

  let choosing = $state(false)
  let picker = $state<HTMLElement>()
  let menu = $state<HTMLElement>()
  const payer = $derived(trip.people.find((p) => p.id === payerId))

  // Enter and Escape close the list, not submit the form or close the sheet.
  function pickerKey(event: KeyboardEvent) {
    if (!choosing || (event.key !== 'Enter' && event.key !== 'Escape')) return
    if (event.target instanceof HTMLInputElement || (event.key === 'Escape' && event.target === picker)) {
      event.preventDefault()
      choosing = false
      picker?.focus()
    }
  }

  // Tapping or tabbing anywhere else closes the dropdown.
  function closeOutside(event: Event) {
    if (event.target instanceof Node && !menu?.contains(event.target)) choosing = false
  }

  // After a refused save the trip on screen may be out of date, so reload it.
  const close = () => (error ? ondone() : oncancel())

  async function save(event: SubmitEvent) {
    event.preventDefault()
    const amountPaise = parseRupees(amount)
    if (!amountPaise) return void (error = 'Enter an amount, like 450 or 99.50')
    if (sharedBy.length === 0) return void (error = 'Pick at least one person')

    saving = true
    error = ''
    try {
      const expense = { payerId, amountPaise, note, sharedBy, editing: Boolean(editing) }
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

<svelte:window onpointerdown={closeOutside} onfocusin={closeOutside} />

<!-- A native dialog gives focus trapping and Esc to close for free. -->
<dialog
  aria-labelledby="expense-title"
  {@attach (dialog) => dialog.showModal()}
  oncancel={(e) => saving && e.preventDefault()}
  onclose={close}
>
  <form onsubmit={save}>
    <div class="sheet-head">
      <h2 id="expense-title">{editing ? 'Edit expense' : 'Add expense'}</h2>
      <button type="button" class="close" aria-label="Close" disabled={saving} onclick={close}>✕</button>
    </div>

    <label class="amount">
      <span aria-hidden="true">₹</span>
      <!-- svelte-ignore a11y_autofocus (a dialog should focus its first field) -->
      <input
        bind:value={amount}
        aria-label="Amount in rupees"
        inputmode="decimal"
        placeholder="0"
        autocomplete="off"
        autofocus
        required
      />
    </label>
    <input bind:value={note} aria-label="What for?" placeholder="What was it for?" required maxlength="100" />
    <details
      class="picker"
      bind:this={menu}
      bind:open={choosing}
      ontoggle={() => choosing && menu?.lastElementChild?.scrollIntoView({ block: 'nearest' })}
    >
      <summary bind:this={picker} onkeydown={pickerKey}>
        <span>Paid by</span>
        {#if payer}<Avatar name={payer.name} /><strong>{payer.name}</strong>{/if}
      </summary>
      <!-- detail is 0 for arrow keys, so only a tap or click closes the list -->
      <div
        class="list"
        role="radiogroup"
        aria-label="Paid by"
        tabindex="-1"
        onkeydown={pickerKey}
        onclick={(e) => e.detail && (choosing = false)}
      >
        {#each trip.people as person (person.id)}
          <label class="option">
            <input type="radio" name="payer" value={person.id} bind:group={payerId} />
            <Avatar name={person.name} />
            <span>{person.name}</span>
          </label>
        {/each}
      </div>
    </details>
    <fieldset>
      <legend>
        Split between
        <button
          type="button"
          class="link"
          onclick={() =>
            (sharedBy = sharedBy.length === trip.people.length ? [] : trip.people.map((p) => p.id))}
        >
          {sharedBy.length === trip.people.length ? 'Clear' : 'Everyone'}
        </button>
      </legend>
      <div class="list">
        {#each trip.people as person (person.id)}
          <label class="option">
            <input type="checkbox" value={person.id} bind:group={sharedBy} />
            <Avatar name={person.name} />
            <span>{person.name}</span>
          </label>
        {/each}
      </div>
    </fieldset>

    <div class="sheet-foot">
      <p class="muted share" aria-live="polite">{share}</p>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <button class="primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      {#if editing}
        <button type="button" class="link danger" disabled={saving} onclick={() => ondelete(editing)}>
          Delete expense
        </button>
      {/if}
    </div>
  </form>
</dialog>
