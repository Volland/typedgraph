<!-- Names from every page: `/` to type, arrows to choose, Enter to open. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Explorer search]]
  import { hitIcon } from '../icons.js';
  import type { SearchHit, Show } from '../types.js';
  import { get } from './api.svelte.js';
  import Icon from './Icon.svelte';
  import { navigate } from './router.svelte.js';
  import { own } from './site.js';

  const { show }: { show: Show | undefined } = $props();
  let input: HTMLInputElement;
  let query = $state('');
  let found = $state.raw<{ query: string; hits: SearchHit[] } | null>(null);
  let at = $state(0);
  let open = $state(false);
  const hits = $derived(query.trim() && found ? found.hits : []);
  const showing = $derived(open && query.trim() !== '' && found !== null);
  const kinds = $derived(['requirement', ...(show?.docs === 'full' ? ['section'] : []), 'file', ...(show?.code === 'full' || show?.test === 'full' ? ['symbol'] : [])]);

  async function look(q: string): Promise<SearchHit[]> {
    if (!q.trim()) return [];
    const r = await get<SearchHit[]>(`/api/search?q=${encodeURIComponent(q)}`);
    const all = 'data' in r ? r.data : [];
    if (query === q) {
      found = { query: q, hits: all };
      at = 0;
    }
    return all;
  }
  $effect(() => {
    const q = query;
    const t = setTimeout(() => void look(q), 80);
    return () => clearTimeout(t);
  });
  $effect(() => document.getElementById(`hit-${at}`)?.scrollIntoView({ block: 'nearest' }));

  function slash(e: KeyboardEvent): void {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest('input, textarea')) return;
    e.preventDefault();
    input.focus();
    input.select();
  }
  function go(hit: SearchHit | undefined): void {
    if (!hit) return;
    open = false;
    query = '';
    input.blur();
    navigate(own(hit.href));
  }
  function key(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (hits.length) at = (at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
    } else if (e.key === 'Enter') {
      // The answer may still be on its way for a fast typist.
      if (found?.query === query) go(hits[at]);
      else void look(query).then((h) => go(h[0]));
    } else if (e.key === 'Escape') {
      open = false;
      input.blur();
    }
  }
  function click(e: MouseEvent, hit: SearchHit): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    go(hit);
  }
</script>

<svelte:window onkeydown={slash} />

<div class="search" onfocusout={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) open = false; }}>
  <input bind:this={input} bind:value={query} type="text" role="combobox" aria-label="Search" aria-expanded={showing} aria-controls="hits" aria-autocomplete="list" aria-activedescendant={showing && hits.length ? `hit-${at}` : undefined} placeholder={`Find a ${kinds.slice(0, -1).join(', ')} or ${kinds.at(-1)}`} autocomplete="off" spellcheck={false} oninput={() => (open = true)} onfocus={() => (open = true)} onkeydown={key} />
  <kbd aria-hidden="true">/</kbd>
  <div class="hits" hidden={!showing}>
    <div id="hits" role="listbox" aria-label="Search results">
      {#each hits as h, i (i)}
        <a id={`hit-${i}`} role="option" aria-selected={i === at} tabindex="-1" href={own(h.href)} onmousedown={(e) => e.preventDefault()} onclick={(e) => click(e, h)}><span class="kind"><Icon of={hitIcon(h)} quiet />{h.kind}</span><span class="hit">{h.title}</span><span class="muted">{h.context}</span></a>
      {/each}
    </div>
    {#if hits.length === 0}<p>No names match.</p>{/if}
  </div>
</div>
