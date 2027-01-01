<!-- Whether the pages show the files as they are now. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Live files]] {confidence: partial}
  import { heardStamp, updating } from './api.svelte.js';
  import Icon from './Icon.svelte';
  import { built } from './site.js';

  const { error }: { error: string | null | undefined } = $props();
  /** Long enough to be seen, as most updates take a moment only. */
  const SEEN_MS = 600;
  let busy = $state(false);
  $effect(() => {
    if (updating()) busy = true;
    else if (busy) {
      const t = setTimeout(() => (busy = false), SEEN_MS);
      return () => clearTimeout(t);
    }
  });
  const gone = $derived(heardStamp() === 0);
</script>

<div class={['live', { trouble: gone || error, busy: busy && !gone && !error }]}>
  <Icon of={{ icon: gone ? 'unplug' : error ? 'circle-alert' : busy ? 'refresh-cw' : 'circle-check', label: '' }} quiet />
  <span role="status">{gone ? 'Not connected. Is the explorer still running?' : error ? `Showing the last readable version: ${error}` : built ? 'Static build' : busy ? 'Updating…' : 'Up to date with the files'}</span>
</div>
