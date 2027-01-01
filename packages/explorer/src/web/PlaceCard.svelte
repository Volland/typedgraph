<!-- A code or test place that opens beside the page. -->
<script lang="ts">
  import type { Place } from '../types.js';
  import { withParams } from './router.svelte.js';

  const { place, selected = null }: { place: Place; selected?: string | null } = $props();
  const at = $derived(`${place.file}:${place.line}`);
</script>

<a class="card" href={withParams({ src: at, word: null })} aria-current={selected === at ? 'true' : undefined}>
  {#if place.test}<strong>{place.title}</strong>{:else}<code class="name">{place.title}</code>{/if}
  <code class="muted">{at}</code>
</a>
