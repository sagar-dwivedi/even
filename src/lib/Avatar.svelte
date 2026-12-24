<script lang="ts">
  let { name }: { name: string } = $props()
  // The hue comes from the name, so a person keeps their colour everywhere.
  const hue = $derived([...name].reduce((n, c) => n + c.charCodeAt(0) * 47, 0) % 360)
</script>

<span class="avatar" aria-hidden="true" style:--hue={hue}>{[...name][0]?.toUpperCase()}</span>
