<!-- The source at a place with what else is linked there. -->
<script lang="ts">
  import { sectionIcon, typeIcon } from '../icons.js';
  import type { Source } from '../types.js';
  import { answerOf } from './api.svelte.js';
  import Copy from './Copy.svelte';
  import Icon from './Icon.svelte';
  import Lines from './Lines.svelte';
  import { docHref, requirementHref } from './site.js';

  /** `from` is the id of what is shown beside it, which needs no link. */
  const { at, relation, page = false, from }: { at: string; relation?: string; page?: boolean; from?: string } = $props();
  const HREF = { requirement: requirementHref, scenario: requirementHref, section: docHref };
  const place = $derived(at);
  let wholeOf = $state<string | null>(null);
  const whole = $derived(wholeOf === place);
  const r = answerOf<Source>(() => `/api/source?at=${encodeURIComponent(place)}${whole ? '&whole=1' : ''}`);
</script>

{#if r.current && 'problem' in r.current}
  <div class="pad"><h2>Source not shown</h2><p>{r.current.problem.error}</p></div>
{:else if r.current}
  {const s = $derived(r.current.data)}
  {const path = $derived(`${s.file}:${s.line}`)}
  {const links = $derived(s.links.filter((l) => !from || (l.id !== from && !l.id.startsWith(`${from}#`))))}
  <div class="pad">
    {#if relation}<p class="muted">{relation}</p>{/if}
    <svelte:element this={page ? 'h1' : 'h2'} tabindex={page ? -1 : undefined}>{s.title}</svelte:element>
    <p class="path"><code class="muted">{path}</code><Copy text={path} label="Copy path" /></p>
    {#if s.more || whole}<div class="buttons"><button type="button" class="button" onclick={() => (wholeOf = whole ? null : place)}>{whole ? 'Show less' : 'Show whole file'}</button></div>{/if}
  </div>
  <Lines lines={s.lines} marked={(l) => s.marked.includes(l)} label={`Source of ${s.file}`} prose={s.prose} scrollTo={`${place} ${whole}`} />
  {#if links.length}
    <div class="pad">
      <h3>{whole ? 'Linked from this file' : 'Also linked from here'}</h3>
      <ul class="links">
        {#each links as l (l.id)}<li class="entry"><span class="muted relation">{l.type}</span><Icon of={l.kind === 'section' ? sectionIcon(l.types) : typeIcon(l.kind === 'scenario' ? 'Scenario' : 'Requirement')} /><a href={HREF[l.kind](l.id)}>{l.title}</a><span class="muted">{l.context}</span></li>{/each}
      </ul>
    </div>
  {/if}
{/if}
