<!-- Where a word is explained and used. -->
<script lang="ts">
  import type { WordUse } from '../types.js';
  import { answerOf } from './api.svelte.js';
  import RequirementItem from './RequirementItem.svelte';
  import SectionItem from './SectionItem.svelte';
  import { docHref } from './site.js';
  import Some from './Some.svelte';
  import { plural } from './text.js';

  const { word }: { word: string } = $props();
  const r = answerOf<WordUse>(() => `/api/word?word=${encodeURIComponent(word)}`);
</script>

{#snippet section(s: WordUse['titled'][number])}<SectionItem {s} eye />{/snippet}
{#snippet requirement(q: WordUse['requirements'][number])}<RequirementItem {q} />{/snippet}

{#if r.current && 'problem' in r.current}
  <div class="pad"><p>{r.current.problem.error}</p></div>
{:else if r.current}
  {const w = $derived(r.current.data)}
  {#key w.word}
    <div class="pad">
      <p class="muted">A word this project uses</p>
      <h2>{w.word}</h2>
      {#if w.explained}<p>{w.explained.summary}</p><p><a href={docHref(w.explained.id)}>{[...w.explained.path, w.explained.title].join(' / ')}</a></p>{/if}
    </div>
    <Some title="Sections about it" items={w.titled} item={section} />
    <Some title={`Used in ${plural(w.requirements.length, 'requirement')}`} items={w.requirements} item={requirement} />
    <Some title={`Used in ${plural(w.sections.length, 'other section')}`} items={w.sections} item={section} />
  {/key}
{/if}
