<!-- Names and text from every page: `/` to type, arrows to choose, Enter to open. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Explorer search]] {reviewed: "fp:d37064081aa9"}
  import { hitIcon } from '../icons.js';
  import { kindWord } from '../search.js';
  import { IN_TEXT } from '../types.js';
  import type { SearchGroup, SearchHit, Show } from '../types.js';
  import { get } from './api.svelte.js';
  import Icon from './Icon.svelte';
  import { navigate } from './router.svelte.js';
  import { own } from './site.js';

  const { show }: { show: Show | undefined } = $props();
  let input: HTMLInputElement;
  let query = $state('');
  let found = $state.raw<{ query: string; groups: SearchGroup[] } | null>(null);
  let at = $state(0);
  let open = $state(false);
  let list = $state<HTMLElement>();
  /** The results in the text are out of sight below. */
  let below = $state(false);
  const uid = $props.id();
  const groups = $derived(query.trim() && found ? found.groups : []);
  const hits = $derived(groups.flatMap((g) => g.hits));
  /** The number of each part's first hit in the whole list. */
  const starts = $derived(groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.hits.length, 0)));
  /** Keeps the heading of a part, which stays at the top, from covering the chosen row. */
  const HEADING = 32;
  const showing = $derived(open && query.trim() !== '' && found !== null);
  const kinds = $derived(['requirement', ...(show?.docs === 'full' ? ['section'] : []), 'file', ...(show?.code === 'full' || show?.test === 'full' ? ['symbol'] : [])]);

  async function look(q: string): Promise<SearchHit[]> {
    if (!q.trim()) return [];
    const r = await get<SearchGroup[]>(`/api/search?q=${encodeURIComponent(q)}`);
    const all = 'data' in r ? r.data : [];
    if (query === q) {
      found = { query: q, groups: all };
      at = 0;
    }
    return all.flatMap((g) => g.hits);
  }
  $effect(() => {
    const q = query;
    const t = setTimeout(() => void look(q), 80);
    return () => clearTimeout(t);
  });
  $effect(() => {
    const row = document.getElementById(`hit-${at}`);
    if (!row || !list) return;
    const box = list.getBoundingClientRect();
    const { top, bottom } = row.getBoundingClientRect();
    if (at === 0) list.scrollTop = 0;
    else if (top < box.top + HEADING) list.scrollTop -= box.top + HEADING - top;
    else if (bottom > box.bottom) list.scrollTop += bottom - box.bottom;
  });
  const inText = $derived(groups.find((g) => g.name === IN_TEXT));
  const textPart = (): HTMLElement | null => list?.querySelector('[role=group][data-text]') ?? null;
  function measure(): void {
    const part = textPart();
    below = !!part && part.getBoundingClientRect().top + HEADING > list!.getBoundingClientRect().bottom;
  }
  $effect(() => {
    if (groups.length && showing) measure();
  });
  /** Shows the results in the text and chooses the first. */
  function toText(): void {
    const part = textPart();
    if (!part || !list) return;
    list.scrollTop += part.getBoundingClientRect().top - list.getBoundingClientRect().top;
    at = starts.at(-1)!;
    input.focus();
  }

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
  <Icon of={{ icon: 'search', label: '' }} quiet />
  <input bind:this={input} bind:value={query} type="text" role="combobox" aria-label="Search" aria-expanded={showing} aria-controls="hits" aria-autocomplete="list" aria-activedescendant={showing && hits.length ? `hit-${at}` : undefined} placeholder={`Find a ${kinds.slice(0, -1).join(', ')} or ${kinds.at(-1)}`} autocomplete="off" spellcheck={false} oninput={() => (open = true)} onfocus={() => (open = true)} onkeydown={key} />
  {#if query}
    <button type="button" class="wipe" aria-label="Clear search" onmousedown={(e) => e.preventDefault()} onclick={() => { query = ''; input.focus(); }}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" /><path d="m8 8 8 8M16 8l-8 8" /></svg></button>
  {:else}<kbd aria-hidden="true">/</kbd>{/if}
  <div class="hits" hidden={!showing}>
    <div class="found" id="hits" bind:this={list} onscroll={measure} role="listbox" aria-label="Search results">
      {#each groups as g, n (g.name)}
        <div role="group" data-text={g.name === IN_TEXT || undefined} aria-labelledby={`${uid}-${n}`}>
          <p id={`${uid}-${n}`}>{g.name} <span class="muted">{g.found} found{g.found > g.hits.length ? `, first ${g.hits.length} shown` : ''}</span></p>
          {#each g.hits as h, k (k)}
            {const i = $derived(starts[n]! + k)}
            <a id={`hit-${i}`} role="option" aria-selected={i === at} tabindex="-1" href={own(h.href)} onmousedown={(e) => e.preventDefault()} onclick={(e) => click(e, h)}><span class="kind"><Icon of={hitIcon(h)} quiet />{kindWord(h)}</span><span class="hit">{h.title}</span><span class="muted">{h.context}</span>{#if 'text' in h}<span class="snip">{#each h.text as t, j (j)}{#if t.found}<mark>{t.text}</mark>{:else}{t.text}{/if}{/each}</span>{/if}</a>
          {/each}
        </div>
      {/each}
    </div>
    {#if hits.length === 0}<p class="none">Nothing matches.</p>{/if}
    {#if inText && below}<button type="button" class="below" tabindex="-1" onmousedown={(e) => e.preventDefault()} onclick={toText}>{IN_TEXT} <span class="muted">{inText.found} found</span><Icon of={{ icon: 'arrow-down', label: '' }} quiet /></button>{/if}
  </div>
</div>
