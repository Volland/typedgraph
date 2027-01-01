<!-- A code or test place that opens beside the page. -->
<script lang="ts">
  import { fileIcon, symbolIcon } from '../icons.js';
  import type { Place } from '../types.js';
  import Icon from './Icon.svelte';
  import { withParams } from './router.svelte.js';

  const { place, selected = null }: { place: Place; selected?: string | null } = $props();
  const at = $derived(`${place.file}:${place.line}`);
</script>

<a class={['card place', { test: place.test }]} href={withParams({ src: at, word: null })} aria-current={selected === at ? 'true' : undefined}>
  <Icon of={place.test ? { icon: 'flask-conical', label: 'Test' } : place.kind ? symbolIcon(place.kind) : fileIcon(place.file)} />
  {#if place.test}<strong>{place.title}</strong>{:else}<code class="name">{place.title}</code>{/if}
  <code class="muted">{at}</code>
</a>
