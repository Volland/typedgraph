<!-- The source at a place with what else is linked there. -->
<script lang="ts">
  import { hitIcon, sectionIcon, typeIcon } from '../icons.js';
  import type { Source } from '../types.js';
  import { answerOf } from './api.svelte.js';
  import FilePath from './FilePath.svelte';
  import Icon from './Icon.svelte';
  import Lines from './Lines.svelte';
  import { docHref, requirementHref } from './site.js';
  import { isWhole, showWhole } from './whole.svelte.js';

  /** `from` is the id of what is shown beside it, which needs no link. */
  const { at, relation, page = false, from }: { at: string; relation?: string; page?: boolean; from?: string } = $props();
  const HREF = { requirement: requirementHref, scenario: requirementHref, section: docHref };
  const place = $derived(at);
  /** A page of its own has the room for all of it. */
  const whole = $derived(page || isWhole(place));
  // The next visit starts with the part again.
  $effect(() => {
    const left = place;
    return () => showWhole(left, false);
  });
  // @tg: implements:: [[openspec:explorer#Icon of what is shown]]
  const iconOf = (s: Source) => hitIcon({ ...s.what, title: s.file });
  // @tg: implements:: [[openspec:explorer#Shown declaration]] {reviewed: "fp:be559c31cba0"}
  /** In a whole file, the lines of what the place is about. A part shows little else. */
  const about = (s: Source, line: number): boolean => whole && !!s.declares?.lines && line >= s.declares.lines[0] && line <= s.declares.lines[1];
  const r = answerOf<Source>(() => `/api/source?at=${encodeURIComponent(place)}${whole ? '&whole=1' : ''}`);
</script>

{#if r.current && 'problem' in r.current}
  <div class="pad"><h2>Source not shown</h2><p>{r.current.problem.error}</p></div>
{:else if r.current}
  {const s = $derived(r.current.data)}
  {const links = $derived(s.links.filter((l) => !from || (l.id !== from && !l.id.startsWith(`${from}#`))))}
  <div class="pad about-source">
    {#if relation}<p class="muted">{relation}</p>{/if}
    <svelte:element this={page ? 'h1' : 'h2'} tabindex={page ? -1 : undefined}>{#if !page}<Icon of={iconOf(s)} />{/if}{s.title}</svelte:element>
    <p class="path"><FilePath file={s.file} line={s.line} at={place} shown eye={!page && (s.more || whole)} /></p>
  </div>
  <Lines lines={s.lines} marked={(l) => s.marked.includes(l)} about={(l) => about(s, l)} label={`Source of ${s.file}`} prose={s.prose} scrollTo={`${place} ${whole}`} />
  {#if links.length}
    <div class="pad">
      <h3>{whole ? 'Linked from this file' : 'Also linked from here'}</h3>
      <ul class="pairs">
        {#each links as l (l.id)}<li><span class="muted">{l.type}</span><div><Icon of={l.kind === 'section' ? sectionIcon(l.types) : typeIcon(l.kind === 'scenario' ? 'Scenario' : 'Requirement')} /><a href={HREF[l.kind](l.id)}>{l.title}</a><span class="muted">{l.context}</span></div></li>{/each}
      </ul>
    </div>
  {/if}
{/if}
