<!-- The edge between a side pane and the middle: drag it, or use the arrow keys; a double click or Enter brings the default back. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Resizable side panes]] {reviewed: "fp:ec3faf1b4239"}
  // @tg: implements:: [[explorer#Pane widths in the browser]] {reviewed: "fp:ec3faf1b4239"}
  import { keepWidths, LEAST, setWidth, type Side } from './widths.svelte.js';

  interface Props { of: Side; label: string; width: number; max: number }
  const { of, label, width, max }: Props = $props();
  const STEP = 16;
  let drag = $state<{ x: number; width: number } | null>(null);
  /** To the right makes the left pane wider and the right one narrower. */
  const sign = $derived(of === 'list' ? 1 : -1);

  const resize = (px: number): void => setWidth(of, Math.max(LEAST[of], Math.min(max, px)));
  function reset(): void {
    setWidth(of, null);
    keepWidths();
  }
  function down(e: PointerEvent & { currentTarget: HTMLElement }): void {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, width };
  }
  function move(e: PointerEvent): void {
    // A click without a move leaves a default alone.
    if (drag && (e.clientX !== drag.x || drag.width !== width)) resize(drag.width + sign * (e.clientX - drag.x));
  }
  function up(): void {
    if (drag) keepWidths();
    drag = null;
  }
  function key(e: KeyboardEvent): void {
    const by = { ArrowLeft: -STEP, ArrowRight: STEP }[e.key];
    if (by === undefined && e.key !== 'Enter') return;
    e.preventDefault();
    if (by === undefined) return reset();
    resize(width + sign * by);
    keepWidths();
  }
</script>

<!-- A separator that takes the focus is a control, which the check does not know, nor that every role takes a description. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions, a11y_role_supports_aria_props -->
<div
  class={['grip', `of-${of}`, { dragged: drag }]} role="separator" aria-orientation="vertical" aria-label={label} aria-description="Drag to resize, double-click to reset" tabindex="0"
  aria-valuenow={width} aria-valuemin={LEAST[of]} aria-valuemax={max}
  onpointerdown={down} onpointermove={move} onlostpointercapture={up} onmousedown={(e) => e.preventDefault()} ondblclick={reset} onkeydown={key}
></div>
