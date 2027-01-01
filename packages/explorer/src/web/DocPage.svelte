<!-- One section of the docs folder, with everything linked to it. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Design doc pages]]
  import type { Snippet } from 'svelte';
  import { escapeHtml } from '../escape.js';
  import { sectionIcon, typeIcon } from '../icons.js';
  import type { Doc, Index } from '../types.js';
  import { answerOf } from './api.svelte.js';
  import DocList from './DocList.svelte';
  import Icon from './Icon.svelte';
  import Html from './Html.svelte';
  import MarkdownView from './MarkdownView.svelte';
  import Panes from './Panes.svelte';
  import PlaceCard from './PlaceCard.svelte';
  import RequirementItem from './RequirementItem.svelte';
  import { here, withParams } from './router.svelte.js';
  import SectionItem from './SectionItem.svelte';
  import { docHref } from './site.js';
  import SourceView from './SourceView.svelte';
  import { plural } from './text.js';
  import Trouble from './Trouble.svelte';
  import ViewSwitch from './ViewSwitch.svelte';
  import WordView from './WordView.svelte';

  let { index, wide, drawer, title = $bindable() }: { index: Index; wide: boolean; drawer: boolean; title: string } = $props();
  const params = $derived(here().params);
  const shown = $derived(index.show.docs === 'full');
  const id = $derived(params.get('id') ?? index.docs[0]?.id ?? (shown ? null : ''));
  const r = answerOf<Doc>(() => (id === null ? null : `/api/doc?id=${encodeURIComponent(id)}`));
  const d = $derived(r.current && 'data' in r.current ? r.current.data : null);
  const problem = $derived(r.current && 'problem' in r.current ? r.current.problem : null);
  const name = $derived(id === null ? 'Design docs' : d ? d.section.title : problem ? 'Not found' : '');
  const markdown = $derived(params.get('view') === 'markdown');
  const word = $derived(params.get('word'));
  /** The element a link leads to, such as one option of a decision. */
  const at = $derived(params.get('at'));
  const src = $derived(params.get('src'));

  $effect(() => { title = name; });
</script>

{#snippet list()}<DocList {index} id={d?.section.id ?? id ?? ''} />{/snippet}

{#snippet places(heading: string, items: Doc['code'], count: number | null)}
  {#if count}
    <div class="pad part">
      <h2>{heading}</h2>
      {#each items as c (`${c.place.file}:${c.place.line}`)}<div class="typed"><span class="muted">{c.type}</span><PlaceCard place={c.place} /></div>{/each}
      {#if count > items.length}<p class="muted">{items.length ? `And ${count - items.length} more, not shown here` : `In ${plural(count, 'place')}`}</p>{/if}
    </div>
  {/if}
{/snippet}

{#snippet side()}
  {#if word || src}
    <p class="pad back-links"><a href={withParams({ src: null, word: null })}>Back to the section's links</a></p>
    {#if word}<WordView {word} />{:else}<SourceView at={src!} from={d!.section.id} />{/if}
  {:else if d}
    {#if d.backlinks.length}<div class="pad part"><h2>Sections that link here</h2><ul class="links">{#each d.backlinks as s (s.id)}<SectionItem {s} how={s.how} quote={s.quote} />{/each}</ul></div>{/if}
    {#if d.requirements.length || d.capabilities.length || d.codeCount || d.testCount}
      <div class="pad part">
        <h2>Requirements it explains</h2>
        {#if d.capabilities.length}<p>The file names {d.capabilities.length === 1 ? 'the capability' : 'the capabilities'} {d.capabilities.join(', ')}.</p>{/if}
        {#if d.requirements.length === 0}<p class="none muted">None linked to this section.</p>{/if}
        <ul class="links">
          {#each d.requirements as q (q.id)}
            <RequirementItem {q}>{#if q.direct}, linked directly{:else if q.through.length}, through <code>{q.through.join(', ')}</code>{:else}, through shared code{/if}</RequirementItem>
          {/each}
        </ul>
      </div>
      {@render places('Code linked to it', d.code, d.codeCount)}
      {@render places('Tests linked to it', d.tests, d.testCount)}
    {:else}
      <div class="pad part"><h2>{d.codeCount === null ? 'Requirements' : 'Requirements and code'}</h2><p class="none muted">None linked to this section.</p></div>
    {/if}
  {/if}
{/snippet}

{#snippet main()}
  {#if id === null}
    <div class="empty"><h1 tabindex="-1">No design docs yet</h1><p><code>{index.docsDir}/</code> has no sections.</p></div>
  {:else if problem}
    <Trouble {problem} href={docHref} />
  {:else if d}
    <article class={{ filled: markdown }}>
      <p class="crumbs">{#each d.parents as p (p.id)}<a href={docHref(p.id)}>{p.title}</a>{' \u00a0/\u00a0 '}{/each}<code>{d.section.file}:{d.section.line}</code></p>
      <div class="heading"><h1 tabindex="-1">{d.section.title}</h1><ViewSwitch /></div>
      {#if d.section.types.length}<ul class="types">{#each d.section.types as t (t)}<li><Icon of={typeIcon(t)} quiet />{t}</li>{/each}</ul>{/if}
      {#if markdown}
        <MarkdownView file={d.section.file} line={d.section.line} />
      {:else}
        <Html class="text" html={at ? d.html.replace(`id="^${escapeHtml(at)}" class="`, (m) => `${m}target `) : d.html} />
        {#if d.children.length}<h2>Subsections</h2><ul class="children">{#each d.children as c (c.id)}<li class="entry"><Icon of={sectionIcon(c.types)} /><a href={docHref(c.id)}>{c.title}</a><span>{c.summary}</span></li>{/each}</ul>{/if}
      {/if}
    </article>
  {/if}
{/snippet}

<Panes title={name} key={d?.section.id ?? id ?? ''} ready={id === null || !!r.current} open={!!d && !!(src || word)} {wide} {drawer} list={shown ? list : undefined} listLabel="Design docs" {main} side={d ? side : undefined} below />
