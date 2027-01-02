<!-- What a button, icon or handle without text is, in a bubble: after resting on it, and at once for the keyboard. One for the whole page. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Tooltips]] {reviewed: "fp:179eb91992e6"}
  // @tg: implements:: [[explorer#Tooltips from labels]] {reviewed: "fp:179eb91992e6"}
  // @lat: [[explorer#Tooltips from labels]]
  import { tick } from 'svelte';
  import { PREVIEWED } from './preview.js';

  const SHOW_MS = 500;
  /** Between the element and the bubble, where its corner is. */
  const GAP = 8;
  const MARGIN = 6;
  /** An `aria-description` says more than the name, as on a handle. Labels of regions, lists, groups and fields are for screen readers only. */
  const NAMED = '[aria-description], button[aria-label], a[aria-label], svg[role=img][aria-label]';

  interface Box { left: number; top: number; tip: number; side: 'below' | 'above' | 'right' | 'left' }
  /** Without a box it is there to be measured, but not seen. */
  let shown = $state.raw<{ text: string; box: Box | null } | null>(null);
  let bubble = $state<HTMLElement>();
  /** What the pointer or the focus is on. It stays after a press, so that the bubble does not come back before the next visit. */
  let over: Element | null = null;
  let y = 0;
  let showing: ReturnType<typeof setTimeout> | undefined;

  function namedAt(target: EventTarget | null): Element | null {
    const el = target instanceof Element ? target.closest(NAMED) : null;
    return el && !el.closest(PREVIEWED) ? el : null;
  }

  const within = (at: number, size: number, room: number): number => Math.max(MARGIN, Math.min(at, room - size - MARGIN));
  /** Below the element or above it; beside one as tall as a pane, at the height of the pointer. */
  function place(r: DOMRect, width: number, height: number, at: number | null): Box {
    if (r.height > innerHeight / 3) {
      const middle = at ?? (r.top + r.bottom) / 2;
      const top = within(middle - height / 2, height, innerHeight);
      const right = r.right + GAP + width + MARGIN <= innerWidth;
      return { left: right ? r.right + GAP : r.left - GAP - width, top, tip: middle - top, side: right ? 'right' : 'left' };
    }
    const middle = (r.left + r.right) / 2;
    const left = within(middle - width / 2, width, innerWidth);
    const above = r.bottom + GAP + height + MARGIN > innerHeight;
    return { left, top: above ? r.top - GAP - height : r.bottom + GAP, tip: middle - left, side: above ? 'above' : 'below' };
  }

  async function show(el: Element, at: number | null): Promise<void> {
    const text = el.getAttribute('aria-description') ?? el.getAttribute('aria-label');
    if (!text || !el.isConnected) return;
    shown = { text, box: null };
    await tick();
    // In the top layer, so that it is not behind an open dialog.
    bubble?.showPopover();
    if (shown && bubble && over === el) shown = { text, box: place(el.getBoundingClientRect(), bubble.offsetWidth, bubble.offsetHeight, at) };
  }
  function close(): void {
    clearTimeout(showing);
    shown = null;
  }

  function pointer(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    const el = namedAt(e.target);
    if (el === over) return;
    close();
    over = el;
    if (el) showing = setTimeout(() => void show(el, y), SHOW_MS);
  }
  function focus(e: FocusEvent): void {
    const el = e.target as Element;
    if (!el.matches(':focus-visible') || namedAt(el) !== el) return;
    close();
    over = el;
    void show(el, null);
  }
  function blur(): void {
    close();
    over = null;
  }
</script>

<svelte:document onpointerover={pointer} onpointermove={(e) => { y = e.clientY; }} onpointerleave={blur} onpointerdowncapture={close} onfocusin={focus} onfocusout={blur} />
<svelte:window onscrollcapture={close} onwheel={close} onresize={close} onblur={blur} onkeydowncapture={close} />

{#if shown}
  {const { text, box } = $derived(shown)}
  <!-- Screen readers already have these words from the element itself. -->
  <div bind:this={bubble} popover="manual" class={['bubble', box && `goes-${box.side}`]} aria-hidden="true" style:visibility={box ? null : 'hidden'} style:left={`${box?.left ?? 0}px`} style:top={`${box?.top ?? 0}px`} style:--tip-at={box && `${box.tip}px`}>{text}</div>
{/if}
