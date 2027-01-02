<!-- The source at a place with what else is linked there. -->
<script lang="ts">
  import { untrack } from 'svelte';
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
  // @tg: implements:: [[openspec:explorer#Icon of what is shown]] {reviewed: "fp:0e4f0b24a396"}
  const iconOf = (s: Source) => hitIcon({ ...s.what, title: s.file });
  // @tg: implements:: [[openspec:explorer#Shown declaration]] {reviewed: "fp:d0682e8bde76"}
  /** In a whole file, the lines of what the place is about. A part shows little else. */
  const about = (s: Source, line: number): boolean => !!shown?.whole && !!s.declares?.lines && line >= s.declares.lines[0] && line <= s.declares.lines[1];
  // @tg: implements:: [[openspec:explorer#Independent scrolling]]
  const r = answerOf<Source>(() => `/api/source?at=${encodeURIComponent(place)}${whole ? '&whole=1' : ''}`);
  const now = $derived(r.current && { at: place, whole, relation, answer: r.current });
  /** Stays until the next one is there: an empty pane would lose where it is scrolled to. */
  let last = $state.raw<typeof now>(null);
  $effect(() => {
    if (now) last = now;
  });
  const shown = $derived(now ?? (page ? null : last));
  /** The same for every part, so that one part after another is no reason to scroll. */
  const scrollTo = $derived(shown?.whole ? shown.at : 'part');
  let top = $state<HTMLElement>();
  // The browser would keep a line in its place that both sources have by chance.
  let before: { at: string; scrollTo: string; y: number } | null = null;
  const pane = (): Element | null => top?.closest('aside') ?? null;
  $effect.pre(() => {
    void shown;
    const y = untrack(pane)?.scrollTop;
    if (before && y !== undefined) before.y = y;
  });
  $effect(() => {
    if (!shown) return;
    const then = before;
    if (then && then.at !== shown.at && then.scrollTo === scrollTo) pane()?.scrollTo({ top: then.y, behavior: 'instant' });
    before = { at: shown.at, scrollTo, y: 0 };
  });
</script>

{#if shown && 'problem' in shown.answer}
  <div class="pad"><h2>Source not shown</h2><p>{shown.answer.problem.error}</p></div>
{:else if shown && 'data' in shown.answer}
  {const s = $derived(shown.answer.data)}
  {const links = $derived(s.links.filter((l) => !from || (l.id !== from && !l.id.startsWith(`${from}#`))))}
  <div class="pad about-source" bind:this={top}>
    {#if shown.relation}<p class="muted">{shown.relation}</p>{/if}
    <svelte:element this={page ? 'h1' : 'h2'} tabindex={page ? -1 : undefined}>{#if !page}<Icon of={iconOf(s)} />{/if}{s.title}</svelte:element>
    <p class="path"><FilePath file={s.file} line={s.line} at={shown.at} shown eye={!page && (s.more || shown.whole)} /></p>
  </div>
  <Lines lines={s.lines} marked={(l) => s.marked.includes(l)} about={(l) => about(s, l)} label={`Source of ${s.file}`} prose={s.prose} {scrollTo} />
  {#if links.length}
    <div class="pad">
      <h3>{shown.whole ? 'Linked from this file' : 'Also linked from here'}</h3>
      <ul class="pairs">
        {#each links as l (l.id)}<li><span class="muted">{l.type}</span><div><Icon of={l.kind === 'section' ? sectionIcon(l.types) : typeIcon(l.kind === 'scenario' ? 'Scenario' : 'Requirement')} /><a href={HREF[l.kind](l.id)}>{l.title}</a><span class="muted">{l.context}</span></div></li>{/each}
      </ul>
    </div>
  {/if}
{/if}
