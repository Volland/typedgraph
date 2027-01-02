<!-- Opens a file as `--editor` says: by a link, or by asking the server to run a command; nothing without the option. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Open in an editor]] {confidence: partial, reviewed: "fp:05f3e68b1ddc"}
  // @tg: implements:: [[openspec:explorer#Editor links]] {confidence: partial, reviewed: "fp:05f3e68b1ddc"}
  import { getContext } from 'svelte';
  import { editHref } from '../links.js';
  import type { Index } from '../types.js';
  import { SHOWN_MS } from './copy.js';
  import { openInEditor } from './api.svelte.js';
  import Icon from './Icon.svelte';
  import { EDITOR } from './site.js';

  let { file, line = 1, problem = $bindable(null) }: { file: string; line?: number; /** Why nothing opened, for a place where it can be read. */ problem?: string | null } = $props();
  const editor = getContext<() => Index['editor']>(EDITOR);
  const by = $derived(editor());
  /** Long enough to read why nothing opened. */
  const TOLD_MS = 5000;
  let asked = $state.raw<{ file: string; problem: string | null } | null>(null);
  let busy = $state(false);
  // What was said about another file does not belong here.
  const said = $derived(asked?.file === file ? asked : null);

  $effect(() => { problem = said?.problem ?? null; });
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

{#if by?.url === null}<button type="button" class="copy-after" aria-label={said && !said.problem ? 'Opened' : by.title} onclick={open}><Icon of={{ icon: said && !said.problem ? 'check' : 'pen', label: '' }} quiet /></button><span class="unseen" role="status">{said && !said.problem ? 'Opened' : ''}</span>
{:else if by}<a class="copy-after" aria-label={by.title} href={editHref(by.url, file, line)} target={by.url.startsWith('https:') ? '_blank' : undefined} rel="noreferrer"><Icon of={{ icon: 'pen', label: '' }} quiet /></a>{/if}
