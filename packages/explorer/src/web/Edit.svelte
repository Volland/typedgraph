<!-- Opens a file in the editor the explorer was started with; nothing where there is none. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Open in an editor]] {confidence: partial}
  import { getContext } from 'svelte';
  import { SHOWN_MS } from './copy.js';
  import { openInEditor } from './api.svelte.js';
  import Icon from './Icon.svelte';
  import { EDITOR } from './site.js';

  const { file }: { file: string } = $props();
  const available = getContext<() => boolean>(EDITOR);
  /** Long enough to read why nothing opened. */
  const TOLD_MS = 5000;
  let asked = $state.raw<{ file: string; problem: string | null } | null>(null);
  let busy = $state(false);
  // What was said about another file does not belong here.
  const said = $derived(asked?.file === file ? asked : null);

  $effect(() => {
    if (!asked) return;
    const t = setTimeout(() => (asked = null), asked.problem ? TOLD_MS : SHOWN_MS);
    return () => clearTimeout(t);
  });

  async function open(): Promise<void> {
    if (busy) return;
    const of = file;
    busy = true;
    asked = { file: of, problem: await openInEditor(of) };
    busy = false;
  }
</script>

{#if available()}<button type="button" class="copy-after" aria-label={said && !said.problem ? 'Opened' : 'Open in editor'} onclick={open}><Icon of={{ icon: said && !said.problem ? 'check' : 'pen', label: '' }} quiet /></button><span class={said?.problem ? 'refused' : 'unseen'} role="status">{said ? (said.problem ?? 'Opened') : ''}</span>{/if}
