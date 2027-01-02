<!-- The list, the middle and the right pane of a page. It starts at the top, or where it was when going back to it. -->
<script lang="ts" module>
  /** The first page does not take the focus; each one after it does. */
  let first = true;
</script>

<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Scrollbars]] {reviewed: "fp:c6d51632f311"}
  // @tg: implements:: [[explorer#Room for scrollbars]] {reviewed: "fp:c6d51632f311"}
  // @tg: implements:: [[openspec:explorer#Smooth scrolling]] {reviewed: "fp:c6d51632f311"}
  // @tg: implements:: [[explorer#Smooth only within a page]] {reviewed: "fp:c6d51632f311"}
  // @tg: implements:: [[openspec:explorer#Independent scrolling]]
  // @tg: implements:: [[explorer#Panes scroll by themselves]]
  import { untrack, type Snippet } from 'svelte';
  import Grip from './Grip.svelte';
  import { here, takeScroll, withParams } from './router.svelte.js';
  import { LEAST, widths } from './widths.svelte.js';

  interface Props {
    title: string;
    /** Changes when another thing is shown, so that the pane starts at the top. */
    key: string;
    ready?: boolean;
    /** The reader chose what is on the right. */
    open?: boolean;
    wide: boolean;
    drawer?: boolean;
    list?: Snippet;
    main?: Snippet;
    side?: Snippet;
    /** On a narrow screen the right pane stands below the middle one until something is chosen. */
    below?: boolean;
    listLabel?: string;
  }
  const { title, key, ready = true, open = false, wide, drawer = false, list, main, side, below = false, listLabel }: Props = $props();
  let mainPane: HTMLElement;
  let sidePane = $state<HTMLElement>();
  /** Only what the middle pane shows: its effect must not hear of the rest of the address, or the right pane would move it. */
  const place = $derived(`${key} ${here().params.get('id')}`);
  const page = $derived(`${place} ${here().params.get('at')}`);
  /** What starts at the top of the right pane. Another source does not, unless it takes the place of something else. */
  const beside = $derived.by(() => {
    const src = here().params.get('src');
    return `${key} ${here().params.get('word')} ${narrowOpen ? src : below && !!src}`;
  });
  const px = (n: number | undefined): string | undefined => (n === undefined ? undefined : `${n}px`);
  let whole = $state(0);
  let listWidth = $state(0);
  let sideWidth = $state(0);
  /** Of a thing that always has a scrollbar, with it and without. The difference is 0 where scrollbars lie over the page. */
  let probe = $state(0);
  let probed = $state(0);
  /** What a side pane can take, with this much used by the other one. */
  const room = (other: number, least: number): number => Math.max(least, whole - other - LEAST.middle);
  /** The page that was scrolled last, without the place in it. */
  let scrolled = '';
  const narrowOpen = $derived(open && !wide);

  $effect(() => {
    const now = place;
    void page;
    if (!ready) return;
    const back = takeScroll();
    const target = mainPane.querySelector('.target');
    if (target && back === null) target.scrollIntoView({ block: 'start', behavior: now === scrolled ? 'auto' : 'instant' });
    else mainPane.scrollTo({ top: back ?? 0, behavior: 'instant' });
    scrolled = now;
    if (!first && back === null) mainPane.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    first = false;
  });
  $effect(() => {
    void beside;
    untrack(() => {
      if (!sidePane) return;
      sidePane.scrollTo({ top: 0, behavior: 'instant' });
      if (narrowOpen) sidePane.focus();
    });
  });
</script>

<div class={['panes', { 'no-list': !list, 'no-side': !side, open: narrowOpen, drawer, 'docs-side': below }]} style:--list-width={px(widths.list)} style:--side-width={px(widths.side)} style:--bar={px(probe - probed)} bind:offsetWidth={whole}>
  {#if list}<nav class="list" aria-label={listLabel} bind:offsetWidth={listWidth}>{@render list()}</nav>{/if}
  <main bind:this={mainPane} tabindex="-1">
    {@render main?.()}
    {#if below && !wide && !open && side}<div class="below">{@render side()}</div>{/if}
  </main>
  {#if side}
    <aside bind:this={sidePane} bind:offsetWidth={sideWidth} tabindex="-1" aria-label="Details">
      {#if narrowOpen}<p class="pad back"><a href={withParams({ src: null, word: null })}>Back to {title}</a></p>{/if}
      {#if wide || open}{@render side()}{/if}
    </aside>
  {/if}
  <div class="bar" aria-hidden="true" bind:offsetWidth={probe} bind:clientWidth={probed}></div>
  {#if list}<Grip of="list" label="Width of the list" width={listWidth} max={room(side && wide ? sideWidth : 0, LEAST.list)} />{/if}
  {#if side && wide}<Grip of="side" label="Width of the details" width={sideWidth} max={room(list ? listWidth : 0, LEAST.side)} />{/if}
</div>
