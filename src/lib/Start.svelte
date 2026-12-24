<script lang="ts">
  import { api, message } from './api'
  import type { Trip } from './types'

  let name = $state('')
  let people = $state(['', ''])
  let saving = $state(false)
  let error = $state('')

  async function create(event: SubmitEvent) {
    event.preventDefault()
    saving = true
    error = ''
    try {
      const response = await api('POST', '/trips', { name, people: people.filter((p) => p.trim()) })
      const { id }: Pick<Trip, 'id'> = await response.json()
      location.assign(`/t/${id}`)
    } catch (e) {
      error = message(e)
      saving = false
    }
  }
</script>

<h1>Even</h1>
<p>Split a trip's costs. No sign-up.</p>

<form onsubmit={create}>
  <label>Trip name <input bind:value={name} required maxlength="80" /></label>

  <fieldset>
    <legend>Who's in?</legend>
    {#each people as _, i}
      <input bind:value={people[i]} aria-label="Person {i + 1}" maxlength="40" required={i < 2} />
    {/each}
    {#if people.length < 30}
      <button type="button" onclick={() => people.push('')}>Add person</button>
    {/if}
  </fieldset>

  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <button class="primary" disabled={saving}>{saving ? 'Creating…' : 'Create link'}</button>
</form>
