<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Addressable pages]] {reviewed: "fp:e5cd00dd9562"}
  // @tg: implements:: [[openspec:explorer#Small screens and assistive use]] {reviewed: "fp:e5cd00dd9562"}
  import { setContext } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { SPRITE } from '../icons.js';
  import type { Index } from '../types.js';
  import { answerOf } from './api.svelte.js';
  import Icon from './Icon.svelte';
  import DocPage from './DocPage.svelte';
  import LinkPop from './LinkPop.svelte';
  import Live from './Live.svelte';
  import Overview from './Overview.svelte';
  import Panes from './Panes.svelte';
  import RequirementList, { type Filter } from './RequirementList.svelte';
  import RequirementPage from './RequirementPage.svelte';
  import { here } from './router.svelte.js';
  import Search from './Search.svelte';
  import { built, EDITOR, own } from './site.js';
  import SourceView from './SourceView.svelte';
  import Tooltip from './Tooltip.svelte';
  import WordView from './WordView.svelte';

  const place = $derived(here());
  const large = new MediaQuery('min-width: 1120px');
  const wide = $derived(large.current);
  const loaded = answerOf<Index>(() => '/api/index');
  const index = $derived(loaded.current && 'data' in loaded.current ? loaded.current.data : null);
  setContext(EDITOR, () => index?.editor ?? null);
  const problem = $derived(loaded.current && 'problem' in loaded.current ? loaded.current.problem : null);
  let filter = $state<Filter>('all');
  let drawer = $state(false);
  let linked = $state('');
  const at = $derived(place.params.get('at') ?? '');
  const file = $derived(at.split('/').pop() || at);
  const title = $derived(!index ? '' : place.path === '/requirements' || place.path === '/docs' ? linked : place.path === '/source' ? file : 'Overview');
  const word = $derived(place.params.get('word'));
  const src = $derived(place.params.get('src'));
  const views = $derived([['/', 'Overview'], ['/requirements', 'Requirements'], ...(index?.show.docs === 'full' ? [['/docs', 'Design docs']] : [])] as [string, string][]);
  const listed = $derived(place.path === '/requirements' || (place.path === '/docs' && index?.show.docs === 'full'));

  $effect(() => {
    void place;
    drawer = false;
  });
</script>

<svelte:head><title>{[title || 'Typed Graph Explorer', index?.project].filter(Boolean).join(' · ')}</title></svelte:head>
<svelte:window onkeydown={(e) => { if (e.key === 'Escape') drawer = false; }} />

{#snippet requirements()}<RequirementList index={index!} bind:filter />{/snippet}
{#snippet unreachable()}<div class="empty"><h1>{built ? 'Not loaded' : 'Not connected'}</h1><p>{problem?.error}</p></div>{/snippet}
{#snippet overview()}<Overview index={index!} />{/snippet}
{#snippet source()}<article class="source-page"><SourceView {at} page /></article>{/snippet}
{#snippet beside()}{#if word}<WordView {word} />{:else}<SourceView at={src!} />{/if}{/snippet}

{@html SPRITE}
<Tooltip />
{#if index}<LinkPop {index} />{/if}
<div class="app">
  <header>
    {#if listed}<button type="button" class="menu" aria-expanded={drawer} aria-label={place.path === '/docs' ? 'Show section list' : 'Show requirement list'} onclick={() => (drawer = !drawer)}><Icon of={{ icon: 'menu', label: '' }} quiet /></button>{/if}
    <strong class="project">{index?.project}</strong>
    <nav aria-label="Views">{#each views as [href, text] (href)}<a href={own(href)} data-text={text} aria-current={place.path === href ? 'page' : undefined}>{text}</a>{/each}</nav>
    <Search show={index?.show} />
    <Live error={index?.error} />
  </header>
  {#if problem}
    <Panes title="" key="" {wide} main={unreachable} />
  {:else if !index}
    <Panes title="" key="" ready={false} {wide} />
  {:else if place.path === '/requirements'}
    <RequirementPage {index} {wide} {drawer} list={requirements} bind:title={linked} />
  {:else if place.path === '/docs'}
    <DocPage {index} {wide} {drawer} bind:title={linked} />
  {:else if place.path === '/source'}
    <Panes title={file} key={at} open={!!(word || src)} {wide} main={source} side={word || src ? beside : undefined} />
  {:else}
    <Panes title="Overview" key="overview" {wide} main={overview} />
  {/if}
</div>
