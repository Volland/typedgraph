<!-- A code or test place in a list of the right pane. It opens beside the page. -->
<script lang="ts">
  import { placeIcon } from '../icons.js';
  import type { Place } from '../types.js';
  import FilePath from './FilePath.svelte';
  import Icon from './Icon.svelte';
  import { withParams } from './router.svelte.js';

  const { place, relation }: { place: Place; relation?: string } = $props();
  const at = $derived(`${place.file}:${place.line}`);
</script>

<li class="entry"><Icon of={placeIcon(place)} /><a href={withParams({ src: at, word: null })}>{#if place.test}{place.title}{:else}<code>{place.title}</code>{/if}</a><FilePath file={place.file} line={place.line} eye />{#if relation}<span class="how">{relation}</span>{/if}</li>
