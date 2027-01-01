<!-- The list, the middle and the right pane of a page. It starts at the top, or where it was when going back to it. -->
<script lang="ts" module>
  /** The first page does not take the focus; each one after it does. */
  let first = true;
</script>

<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import { here, takeScroll, withParams } from './router.svelte.js';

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
  const page = $derived(`${key} ${here().params.get('id')} ${here().params.get('at')}`);
  const beside = $derived(`${key} ${here().params.get('src')} ${here().params.get('word')}`);
  const narrowOpen = $derived(open && !wide);

  $effect(() => {
    void page;
    if (!ready) return;
    const back = takeScroll();
    const target = mainPane.querySelector('.target');
    if (back !== null) mainPane.scrollTop = back;
    else if (target) target.scrollIntoView({ block: 'start' });
    else mainPane.scrollTop = 0;
    if (!first && back === null) mainPane.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    first = false;
  });
  $effect(() => {
    void beside;
    untrack(() => {
      if (!sidePane) return;
      sidePane.scrollTop = 0;
      if (narrowOpen) sidePane.focus();
    });
  });
</script>

<div class={['panes', { 'no-list': !list, 'no-side': !side, open: narrowOpen, drawer, 'docs-side': below }]}>
  {#if list}<nav class="list" aria-label={listLabel}>{@render list()}</nav>{/if}
  <main bind:this={mainPane} tabindex="-1">
    {@render main?.()}
    {#if below && !wide && !open && side}<div class="below">{@render side()}</div>{/if}
  </main>
  {#if side}
    <aside bind:this={sidePane} tabindex="-1" aria-label="Details">
      {#if narrowOpen}<p class="pad back"><a href={withParams({ src: null, word: null })}>Back to {title}</a></p>{/if}
      {#if wide || open}{@render side()}{/if}
    </aside>
  {/if}
</div>
