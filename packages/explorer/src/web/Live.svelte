<!-- Whether the pages show the files as they are now. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Live files]] {confidence: partial}
  import { changedAt, heardStamp, openedAt, updating } from './api.svelte.js';
  import Icon from './Icon.svelte';
  import { built } from './site.js';
  import { plural } from './text.js';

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
  const explained = $derived(!gone && !error && !built);
  const id = $props.id();

  let now = $state(Date.now());
  const look = (): void => void (now = Date.now());
  const clock = (t: number): string => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  function ago(t: number): string {
    const minutes = Math.floor((now - t) / 60_000);
    return minutes < 1 ? 'just now' : minutes < 60 ? `${plural(minutes, 'minute')} ago` : `${plural(Math.floor(minutes / 60), 'hour')} ago`;
  }
  const last = $derived.by(() => {
    const t = changedAt();
    return t === null ? `No change since you opened this page at ${clock(openedAt)}` : `Last change loaded ${ago(Math.min(t, now))}, at ${clock(t)}`;
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions: the keyboard needs it to read the explanation -->
<div class={['live', { trouble: gone || error, busy: busy && !gone && !error }]} tabindex={explained ? 0 : undefined} role={explained ? 'group' : undefined} aria-label={explained ? 'Files' : undefined} aria-describedby={explained ? id : undefined} onpointerenter={look} onfocus={look}>
  <Icon of={{ icon: gone ? 'unplug' : error ? 'circle-alert' : busy ? 'refresh-cw' : 'circle-check', label: '' }} quiet />
  <span role="status">{gone ? 'Not connected. Is the explorer still running?' : error ? `Showing the last readable version: ${error}` : built ? 'Static build' : busy ? 'Updating…' : 'Up to date with the files on disk'}</span>
  {#if explained}<span class="about" role="tooltip" {id}><b>Changes show up by themselves</b>While this page is open, the explorer checks your files about once a second. You never need to reload.<i>{last}</i></span>{/if}
</div>
