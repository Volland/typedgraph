<!-- One requirement: its text, each scenario with its tests, its code and its design intent. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Requirement page]] {reviewed: "fp:075a85c5baed"}
  // @tg: implements:: [[openspec:explorer#Links are not results]] {reviewed: "fp:075a85c5baed"}
  import type { Snippet } from 'svelte';
  import { typeIcon } from '../icons.js';
  import type { CapabilityView, Index, Requirement } from '../types.js';
  import { answerOf } from './api.svelte.js';
  import { capabilityOf } from '../links.js';
  import CapabilityPage from './CapabilityPage.svelte';
  import Copy from './Copy.svelte';
  import FilePath from './FilePath.svelte';
  import Icon from './Icon.svelte';
  import Html from './Html.svelte';
  import IntentCard from './IntentCard.svelte';
  import MarkdownView from './MarkdownView.svelte';
  import NoSpecs from './NoSpecs.svelte';
  import Panes from './Panes.svelte';
  import PlaceCard from './PlaceCard.svelte';
  import Places from './Places.svelte';
  import { here, withParams } from './router.svelte.js';
  import { capabilityHref, docHref, requirementHref } from './site.js';
  import SourceView from './SourceView.svelte';
  import { plural } from './text.js';
  import Trouble from './Trouble.svelte';
  import ViewSwitch from './ViewSwitch.svelte';
  import WordView from './WordView.svelte';

  let { index, wide, drawer, list, title = $bindable() }: { index: Index; wide: boolean; drawer: boolean; list: Snippet; title: string } = $props();
  const params = $derived(here().params);
  const id = $derived(params.get('id'));
  const change = $derived(params.get('change'));
  /** An id without a requirement names a capability, shown as a whole. */
  const whole = $derived(capabilityOf(id ?? ''));
  const c = answerOf<CapabilityView>(() => (whole ? `/api/capability?id=${encodeURIComponent(id!)}` : null));
  const spec = $derived(c.current && 'data' in c.current ? c.current.data : null);
  const r = answerOf<Requirement>(() => (id && !whole ? `/api/requirement?id=${encodeURIComponent(id)}${change ? `&change=${encodeURIComponent(change)}` : ''}` : null));
  const q = $derived(r.current && 'data' in r.current ? r.current.data : null);
  const answer = $derived(whole ? c.current : r.current);
  const problem = $derived(answer && 'problem' in answer ? answer.problem : null);
  const name = $derived(!id ? 'Requirements' : q ? q.name : spec ? spec.name : problem ? 'Not found' : '');

  const markdown = $derived(params.get('view') === 'markdown');
  /** The same requirement as another change has it, read the same way: rendered or as Markdown. */
  const version = (of: string, by: string | null): string => withParams({ id: of, change: by, src: null, word: null });
  const word = $derived(params.get('word'));
  const chosen = $derived(params.get('src'));
  const first = $derived(q && (q.code[0] ?? q.tests[0] ?? q.scenarios.flatMap((s) => s.tests)[0]));
  const src = $derived(chosen ?? (wide && !word && first ? `${first.file}:${first.line}` : null));
  const relation = $derived.by(() => {
    if (!q) return undefined;
    const is = (p: { file: string; line: number }): boolean => `${p.file}:${p.line}` === src;
    if (q.code.some(is)) return 'Implements this requirement';
    const scenario = q.scenarios.find((s) => s.tests.some(is));
    if (scenario) return `Verifies the scenario ${scenario.name}`;
    if (q.tests.some(is)) return 'Verifies this requirement';
    return q.intent.some(is) || q.files.some(is) ? 'Explains this requirement' : undefined;
  });
  /** Shows only the scenarios with or without a test. */
  let only = $state<'tested' | 'untested' | null>(null);
  let article = $state<HTMLElement>();
  /** Keeps the page long enough for where it is scrolled to, as a shorter list would move the filter away from the pointer. */
  let least = $state(0);
  function show(which: typeof only): void {
    least = which && article ? Math.min(article.offsetHeight, article.parentElement!.getBoundingClientRect().bottom - article.getBoundingClientRect().top) : 0;
    only = which;
  }
  const scenarios = $derived(q?.scenarios.filter((s) => only === null || q.testCount === null || !!s.testCount === (only === 'tested')) ?? []);
  $effect(() => {
    void id;
    show(null);
  });
  const tested = $derived(q ? q.scenarios.filter((s) => s.testCount).length : 0);
  /** Whether there is anything to read beside the requirement. */
  const readable = $derived(index.show.code === 'full' || index.show.test === 'full' || index.show.docs === 'full');

  /** Go to a part of the page, so that reading and the keyboard go on from there. */
  function showPart(id: string): void {
    const heading = document.getElementById(id)!;
    heading.scrollIntoView({ block: 'start' });
    heading.focus({ preventScroll: true });
  }

  $effect(() => { title = name; });
</script>

{#snippet side()}
  {#if word}<WordView {word} />{:else if src}<SourceView at={src} {relation} from={q?.id} />{:else}<p class="pad muted">Choose code, a test or a section to read it here.</p>{/if}
{/snippet}

{#snippet jump(text: string, to: string, there: boolean)}
  {#if there && !markdown}<button type="button" class="jump" onclick={() => showPart(to)}>{text}</button>{:else}{text}{/if}
{/snippet}

{#snippet code(q: Requirement)}
  {#if q.codeCount && q.code.length}
    <h2 id="code" tabindex="-1">Implementing code</h2>
    <Places places={q.code} count={q.codeCount} selected={src} cards what="place" />
  {:else if q.annotation}
    {const [, marker, edge, target] = $derived(/^\/\/ (\S+) (\S+) (.*)$/.exec(q.annotation)!)}
    <h2 id="code" tabindex="-1">Implementing code</h2>
    <div class="todo"><p>Nothing points at this requirement. If the code exists, add this line above it:</p><div class="block"><Copy text={q.annotation} label="Copy line" corner /><code class="hljs-comment">// <span class="hljs-keyword">{marker}</span> <span class="hljs-title">{edge}</span> <span class="hljs-string">{target}</span></code></div></div>
  {/if}
{/snippet}

{#snippet main()}
  {#if !id}
    {#if index.capabilities.length === 0}<NoSpecs {index} />{:else}<div class="empty"><h1 tabindex="-1">Requirements</h1><p>Choose a requirement from the list, or press <kbd>/</kbd> to search.</p></div>{/if}
  {:else if problem}
    <Trouble {problem} href={(x) => requirementHref(x)} />
  {:else if spec}
    <CapabilityPage {spec} {markdown} docs={index.show.docs === 'full'} />
  {:else if q}
    <article class={{ filled: markdown }} bind:this={article} style:min-height={least && !markdown ? `${least}px` : undefined}>
      <p class="crumbs"><Icon of={typeIcon('Capability')} /><a href={capabilityHref(q.capability)}>{q.capability}</a> &nbsp;/&nbsp; <FilePath file={q.file} line={q.line} flows /></p>
      <div class="heading"><h1 tabindex="-1">{q.name}</h1><ViewSwitch /></div>
      <ul class="types"><li><Icon of={typeIcon('Requirement')} quiet />Requirement</li></ul>
      <ul class="state">
        {#if q.codeCount !== null}<li class={q.codeCount ? 'ok' : 'gap-text'}>{@render jump(q.codeCount ? `Code linked in ${plural(q.codeCount, 'place')}` : 'No code linked', 'code', !!(q.code.length || q.annotation))}</li>{/if}
        {#if q.testCount !== null}<li class={tested === q.scenarios.length ? 'ok' : 'gap-text'}>{@render jump(`${tested} of ${plural(q.scenarios.length, 'scenario')} ${q.scenarios.length === 1 ? 'has' : 'have'} a test`, 'scenarios', true)}</li>{/if}
        {#if q.explained !== null}<li class={q.explained ? 'ok' : 'muted'}>{@render jump(q.explained ? `Explained in ${plural(q.explained, 'section')}` : 'No design intent linked', 'intent', index.show.docs === 'full')}</li>{/if}
      </ul>
      {#if q.change}<p class="note">Pending in the change <strong>{q.change}</strong>{#if q.replacesActive}. It would replace <a href={version(q.id, null)}>the current version</a>{/if}.</p>{/if}
      {#each q.changedBy as c (c.change + c.kind)}
        <p class="note">The pending change <strong>{c.change}</strong> {#if c.kind === 'modifies'}modifies this requirement. <a href={version(q.id, c.change)}>See the pending version</a>{:else}removes or renames this requirement{/if}.</p>
      {/each}
      {#if markdown}
        <MarkdownView file={q.file} line={q.line} />
      {:else}
        <Html class="text statement" html={q.html} />
        {#if !q.codeCount}{@render code(q)}{/if}
        <div class="filtered">
          <h2 id="scenarios" tabindex="-1">{q.testCount === null ? 'Scenarios' : 'Scenarios and their tests'}</h2>
          {#if q.testCount !== null && q.scenarios.length}
            <div class="chips" role="group" aria-label="Show only">
              {#each [['tested', 'Tested', tested], ['untested', 'Untested', q.scenarios.length - tested]] as const as [which, text, n] (which)}<button type="button" class={['chip', which]} aria-pressed={only === which} onclick={() => show(only === which ? null : which)}><span data-text={text}>{text}</span> <span data-text={n}>{n}</span></button>{/each}
            </div>
            <button type="button" class={['clear', { off: !only }]} onclick={() => show(null)}><Icon of={{ icon: 'x', label: '' }} quiet />Clear filter</button>
          {/if}
        </div>
        {#if q.scenarios.length === 0}<p class="gap-text">No scenarios</p>{/if}
        {#if q.scenarios.length && !scenarios.length}<p class="none">{only === 'tested' ? 'No scenario has a test yet.' : 'Every scenario has a test.'}</p>{/if}
        {#each scenarios as s (s.id)}
          <section class={['scenario', { target: id.toLowerCase() === s.id.toLowerCase() }]}>
            <h3><a href={requirementHref(s.id)}>{s.name}</a>{#if s.change}<span class="tag">added by {s.change}</span>{/if}</h3>
            {#if s.steps}<dl class="steps">{#each s.steps as x, i (i)}<div><dt>{x.word}</dt><dd><Html html={x.html} /></dd></div>{/each}</dl>{:else}<Html class="text" html={s.html} />{/if}
            {#if s.testCount}<Places places={s.tests} count={s.testCount} selected={src} what="test" />{:else if s.testCount === 0}<p class="gap-text">No test</p>{/if}
          </section>
        {/each}
        {#if q.testCount}<h2>Tests of the whole requirement</h2><Places places={q.tests} count={q.testCount} selected={src} cards what="test" />{/if}
        {#if q.codeCount}{@render code(q)}{/if}
        {#if q.other.length}<h2>Other links from code</h2><div class="cards">{#each q.other as o (`${o.type}${o.place.file}:${o.place.line}`)}<div><span class="muted">{o.type}</span><PlaceCard place={o.place} selected={src} /></div>{/each}</div>{/if}
        {#if index.show.docs === 'full'}
          <h2 id="intent" tabindex="-1">Design intent</h2>
          {#if q.explained === 0}<p class="muted">No section links to this requirement or shares its code.</p>{/if}
          {#each q.intent as s (s.id)}
            <IntentCard {s} selected={src}>
              {#if s.direct}Links to this requirement{:else if s.through.length}Found through the code: {#each s.through as c, i (c)}{i > 0 ? ', ' : ''}<code>{c}</code>{/each}{s.through.length === 1 ? ' implements' : ' implement'} both{:else}Found through code that implements both{/if}
            </IntentCard>
          {/each}
          {#each q.files as s (s.id)}<IntentCard {s} selected={src}>Names this requirement in its frontmatter</IntentCard>{/each}
          {#if q.capabilityFiles.length}<p class="muted">The whole capability {q.capability} is explained in {#each q.capabilityFiles as s, i (s.id)}{i > 0 ? ', ' : ''}<a href={docHref(s.id)}>{s.file}</a>{/each}.</p>{/if}
        {/if}
      {/if}
    </article>
  {/if}
{/snippet}

<Panes title={name} key={q ? `${q.id} ${q.change ?? ''}` : (id ?? '')} ready={!id || !!answer} open={(!!q && !!(chosen || word)) || (!!spec && !!(chosen || word))} {wide} {drawer} {list} listLabel="Requirements" {main} side={(q && (readable || src || word)) || (spec && (src || word)) ? side : undefined} />
