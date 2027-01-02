<!-- A code or test place that opens beside the page. -->
<script lang="ts">
  import { placeIcon } from '../icons.js';
  import type { Place } from '../types.js';
  import FilePath from './FilePath.svelte';
  import Icon from './Icon.svelte';
  import { withParams } from './router.svelte.js';

  const { place, selected = null }: { place: Place; selected?: string | null } = $props();
  const at = $derived(`${place.file}:${place.line}`);
</script>

<div class={['card place', { test: place.test }]}>
  <a href={withParams({ src: at, word: null })} aria-current={selected === at ? 'true' : undefined}><Icon of={placeIcon(place)} />{#if place.test}<strong>{place.title}</strong>{:else}<code class="name">{place.title}</code>{/if}</a>
  <FilePath file={place.file} line={place.line} />
</div>
