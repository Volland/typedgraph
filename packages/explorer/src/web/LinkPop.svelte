<!-- What a link leads to, shown beside it after resting on it, and at once for the keyboard. One for all links of a page. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Link previews]]
  // @tg: implements:: [[openspec:explorer#Entries of the right pane]] {reviewed: "fp:1b9bde5db39b"}
  // @tg: implements:: [[explorer#Previews from the answers]]
  // @lat: [[explorer#Previews from the answers]]
  import { tick } from 'svelte';
  import type { Index } from '../types.js';
  import { PREVIEWED, previewOf, type Preview } from './preview.js';

  const { index }: { index: Index } = $props();
  const SHOW_MS = 500;
  const HIDE_MS = 300;
  const WIDTH = 340;
  /** Between the link and the box, where its tip is. */
  const GAP = 9;
  const MARGIN = 8;

  interface Box { left: number; top: number | null; bottom: number | null; tip: number; side: 'below' | 'left' | 'right'; up: boolean }
  let shown = $state.raw<{ link: HTMLElement; preview: Preview; box: Box } | null>(null);
  let pop = $state<HTMLElement>();
  /** The link the pointer or the focus is on, whether or not its preview is there yet. */
  let over: HTMLElement | null = null;
  let showing: ReturnType<typeof setTimeout> | undefined;
  let hiding: ReturnType<typeof setTimeout> | undefined;
  /** Where the pointer was last while a preview is shown, and how far from it. */
  let from: { x: number; y: number; far: number } | null = null;

  const linkAt = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>(PREVIEWED) : null;

  /** Below the link or above it; beside the pane for a link in the lists on the left and right, so that it hides no other. */
  function place(link: HTMLElement, y: number | null): Box {
    const pane = link.closest('.panes > nav, .panes > aside');
    const rects = [...link.getClientRects()];
    // A link over two lines has a box for each: take the one under the pointer.
    const r = rects.find((b) => y !== null && y >= b.top && y <= b.bottom) ?? rects[0] ?? link.getBoundingClientRect();
    // An entry of the right pane or a card is all link, so the box must leave all of it free.
    const entry = link.closest('.links .entry, .pairs li, .card');
    const row = entry?.getBoundingClientRect() ?? r;
    const middle = (r.top + r.bottom) / 2;
    const edge = pane?.getBoundingClientRect();
    const right = pane?.tagName === 'NAV';
    const before = link.previousElementSibling;
    const start = (entry ?? (before?.matches('svg') ? before : link)).getBoundingClientRect().left;
    if (edge && (right ? innerWidth - edge.right > WIDTH + 30 : start > WIDTH + 30)) {
      const up = innerHeight - middle < 170;
      return { left: right ? edge.right + GAP : start - WIDTH - GAP - 4, top: up ? null : Math.max(MARGIN, middle - 22), bottom: up ? Math.max(MARGIN, innerHeight - middle - 22) : null, tip: 0, side: right ? 'right' : 'left', up };
    }
    const up = innerHeight - row.bottom < 180 && row.top > 200;
    const left = Math.max(MARGIN, Math.min(r.left - 12, innerWidth - Math.min(WIDTH, innerWidth - 2 * MARGIN) - MARGIN));
    return { left, top: up ? null : row.bottom + GAP, bottom: up ? innerHeight - row.top + GAP : null, tip: Math.max(10, r.left + Math.min(r.width / 2, 24) - left - 5), side: 'below', up };
  }

  async function show(link: HTMLElement, y: number | null): Promise<void> {
    const preview = await previewOf(link, index);
    if (over !== link || !link.isConnected) return;
    describe(null);
    shown = preview && { link, preview, box: place(link, y) };
    await tick();
    if (shown) describe(shown.link);
  }
  /** Screen readers read the preview after the link it belongs to. */
  function describe(link: HTMLElement | null): void {
    const of = link ?? shown?.link;
    if (!of) return;
    // The name of a capability has a description of its own.
    const others = (of.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id && id !== 'link-pop');
    const ids = [...others, ...(link ? ['link-pop'] : [])].join(' ');
    if (ids) of.setAttribute('aria-describedby', ids);
    else of.removeAttribute('aria-describedby');
  }
  function close(): void {
    describe(null);
    shown = null;
  }
  function hide(): void {
    clearTimeout(showing);
    clearTimeout(hiding);
    over = null;
    close();
  }

  /** Moving with the keyboard scrolls the next link into view, and its preview goes with it. */
  function scrolled(): void {
    if (!shown) return;
    if (!over?.matches(':focus-visible')) hide();
    else shown = { ...shown, box: place(shown.link, null) };
  }

  function pointer(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    if (pop?.contains(e.target as Node)) {
      clearTimeout(hiding);
      clearTimeout(showing);
      over = shown!.link;
      return;
    }
    const link = linkAt(e.target);
    if (link && link === over) {
      if (shown?.link === link) clearTimeout(hiding);
      return;
    }
    clearTimeout(showing);
    over = link;
    if (shown) {
      clearTimeout(hiding);
      if (link !== shown.link) hiding = setTimeout(close, HIDE_MS);
    }
    if (link && link !== shown?.link) showing = setTimeout(() => {
      clearTimeout(hiding);
      void show(link, e.clientY);
    }, SHOW_MS);
  }
  /** On its way to the preview the pointer may cross other links: the preview stays until the pointer turns away or rests. */
  function toward(e: PointerEvent): void {
    if (e.pointerType === 'touch' || !shown || !pop) {
      from = null;
      return;
    }
    const [r, x, y, before] = [pop.getBoundingClientRect(), e.clientX, e.clientY, from];
    const far = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    from = { x, y, far };
    const link = linkAt(e.target);
    if (!before || pop.contains(e.target as Node) || link === shown.link) return;
    if (before.far - far <= Math.hypot(x - before.x, y - before.y) / 2) return;
    clearTimeout(showing);
    clearTimeout(hiding);
    over = shown.link;
    hiding = setTimeout(() => {
      close();
      over = link;
      if (link) showing = setTimeout(() => void show(link, y), SHOW_MS - HIDE_MS);
    }, HIDE_MS);
  }
  /** A press closes it, except one on the preview itself, whose words can be selected. */
  function pressed(e: MouseEvent): void {
    if (!pop?.contains(e.target as Node)) hide();
  }
  function focus(e: FocusEvent): void {
    const link = linkAt(e.target);
    if (!link?.matches(':focus-visible')) return;
    hide();
    over = link;
    void show(link, null);
  }
</script>

<svelte:document onpointerover={pointer} onpointermove={toward} onfocusin={focus} onfocusout={hide} onclickcapture={pressed} />
<svelte:window onwheel={hide} onscrollcapture={scrolled} onblur={hide} onkeydown={(e) => { if (e.key === 'Escape') hide(); }} />

{#if shown}
  {const { preview: p, box } = $derived(shown)}
  <div bind:this={pop} class={['lp', box.side, { up: box.up }]} id="link-pop" role="tooltip" style:left={`${box.left}px`} style:top={box.top === null ? null : `${box.top}px`} style:bottom={box.bottom === null ? null : `${box.bottom}px`}>
    <span class="tipend" style:left={box.side === 'below' ? `${box.tip}px` : null}></span>
    <b>{p.kind}</b>
    {#each p.text as t}{#if t.as === 'link'}<mark>{t.text}</mark>{:else if t.as === 'code'}<code>{t.text}</code>{:else}{t.text}{/if}{/each}
    {#if p.facts}<i>{p.facts}</i>{/if}
  </div>
{/if}
