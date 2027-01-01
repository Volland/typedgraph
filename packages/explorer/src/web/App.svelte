<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Addressable pages]]
  // @tg: implements:: [[openspec:explorer#Small screens and assistive use]]
  import { MediaQuery } from 'svelte/reactivity';
  import type { Index } from '../types.js';
  import { answerOf, heardStamp } from './api.svelte.js';
  import DocPage from './DocPage.svelte';
  import Overview from './Overview.svelte';
  import Panes from './Panes.svelte';
  import RequirementList, { type Filter } from './RequirementList.svelte';
  import RequirementPage from './RequirementPage.svelte';
  import { here } from './router.svelte.js';
  import Search from './Search.svelte';
  import { built, own } from './site.js';
  import SourceView from './SourceView.svelte';
  import WordView from './WordView.svelte';

  const place = $derived(here());
  const large = new MediaQuery('min-width: 1120px');
  const wide = $derived(large.current);
  const loaded = answerOf<Index>(() => '/api/index');
  const index = $derived(loaded.current && 'data' in loaded.current ? loaded.current.data : null);
  const problem = $derived(loaded.current && 'problem' in loaded.current ? loaded.current.problem : null);
  let filter = $state<Filter>('all');
  let drawer = $state(false);
  let linked = $state('');
  const at = $derived(place.params.get('at') ?? '');
  const file = $derived(at.split('/').pop() || at);
  const title = $derived(!index ? '' : place.path === '/requirements' || place.path === '/docs' ? linked : place.path === '/source' ? file : 'Overview');
  const word = $derived(place.params.get('word'));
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
{#snippet wordBeside()}<WordView word={word!} />{/snippet}

<div class="app">
  <header>
    {#if listed}<button type="button" class="button menu" aria-expanded={drawer} onclick={() => (drawer = !drawer)}>List</button>{/if}
    <strong class="project">{index?.project}</strong>
    <nav aria-label="Views">{#each views as [href, text] (href)}<a href={own(href)} aria-current={place.path === href ? 'page' : undefined}>{text}</a>{/each}</nav>
    <Search show={index?.show} />
    <span class={['live', { trouble: heardStamp() === 0 || index?.error }]} role="status">
      {heardStamp() === 0 ? 'Not connected. Is the explorer still running?' : index?.error ? `Showing the last readable version: ${index.error}` : built ? 'Static build' : 'Up to date with the files'}
    </span>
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
    <Panes title={file} key={at} open={!!word} {wide} main={source} side={word ? wordBeside : undefined} />
  {:else}
    <Panes title="Overview" key="overview" {wide} main={overview} />
  {/if}
</div>
