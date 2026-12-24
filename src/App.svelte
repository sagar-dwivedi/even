<script lang="ts">
  import Start from './lib/Start.svelte'
  import Trip from './lib/Trip.svelte'

  // Two screens, so no router: a trip link is /t/<id>.
  const tripId = location.pathname.match(/^\/t\/([^/]+)$/)?.[1]
</script>

<main>
  {#if tripId}
    <Trip {tripId} />
  {:else}
    <Start />
  {/if}
</main>
