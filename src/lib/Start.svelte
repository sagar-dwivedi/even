<script lang="ts">
  import { api, message } from './api'
  import Avatar from './Avatar.svelte'
  import { recentTrips } from './recent'
  import type { Trip } from './types'

  const recent = recentTrips()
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

<div class="start">
  <div class="intro">
    <h1>Even</h1>
    <p class="muted">Split a trip's costs and see who pays whom. No sign-up.</p>
    {#if recent.length}
      <section>
        <h2>Your trips</h2>
        <ul>
          {#each recent as trip (trip.id)}
            <li>
              <a class="row" href="/t/{trip.id}">
                <Avatar name={trip.name} />
                <span>{trip.name}</span>
                <span class="muted" aria-hidden="true">›</span>
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  </div>

<form class="panel" onsubmit={create}>
  <label>
    Trip name
    <input bind:value={name} placeholder="Goa weekend" required maxlength="80" />
  </label>

  <fieldset>
    <legend>Who's in?</legend>
    {#each people as _, i}
      <div class="person">
        <input
          bind:value={people[i]}
          aria-label="Person {i + 1}"
          placeholder={i === 0 ? 'Your name' : 'Friend’s name'}
          maxlength="40"
          required={i < 2}
        />
        {#if people.length > 2}
          <button type="button" aria-label="Remove person {i + 1}" onclick={() => people.splice(i, 1)}>
            ✕
          </button>
        {/if}
      </div>
    {/each}
    {#if people.length < 30}
      <button type="button" onclick={() => people.push('')}>+ Add person</button>
    {/if}
  </fieldset>

  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <button class="primary" disabled={saving}>{saving ? 'Creating…' : 'Create link'}</button>
</form>
</div>
