<!-- The path of a file, with buttons that copy it and open it in an editor, and in the right pane one that shows the whole file there. They show on its line only. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Buttons beside a path]]
  // @tg: implements:: [[explorer#Buttons on the path's line]]
  // @lat: [[explorer#Buttons on the path's line]]
  import Copy from './Copy.svelte';
  import Edit from './Edit.svelte';
  import Icon from './Icon.svelte';
  import { here, navigate, withParams } from './router.svelte.js';
  import { isWhole, showWhole } from './whole.svelte.js';

  interface Props {
    file: string;
    line?: number;
    /** The text, where it does not name the line. */
    text?: string;
    /** The place as the address names it. */
    at?: string;
    /** Whether the source pane shows this place. */
    shown?: boolean;
    /** Whether the whole file can be shown, which only the right pane offers. */
    eye?: boolean;
    /** Whether it goes on in a line of text, where it may break after a slash and the buttons stay with its last word. */
    flows?: boolean;
  }
  /** So many characters at the end stay on the line of the buttons. */
  const END = 7;
  const { file, line, text = line === undefined ? file : `${file}:${line}`, at = line === undefined ? file : `${file}:${line}`, shown = here().params.get('src') === at, eye = false, flows = false }: Props = $props();
  const whole = $derived(shown && isWhole(at));
  let problem = $state<string | null>(null);
  let over = $state(false);

  function turn(): void {
    showWhole(at, !whole);
    if (!shown) navigate(withParams({ src: at, word: null }));
  }

  /** The link of an entry or card lies over its path, so the pointer's height tells whether it is on this line. */
  function watch(path: HTMLElement): (() => void) | undefined {
    const row = path.closest<HTMLElement>('.entry, .card');
    if (!row) return undefined;
    const move = (e: PointerEvent): void => {
      const r = path.getBoundingClientRect();
      over = e.clientY >= r.top && e.clientY <= r.bottom;
    };
    const leave = (): void => void (over = false);
    row.addEventListener('pointermove', move);
    row.addEventListener('pointerleave', leave);
    return () => {
      row.removeEventListener('pointermove', move);
      row.removeEventListener('pointerleave', leave);
    };
  }
</script>

{#snippet tools()}<span class="tools"><span><Copy {text} label="Copy path" />{#if eye}<button type="button" class="copy-after" aria-label={whole ? 'Show only this part' : 'Show whole file'} onclick={turn}><Icon of={{ icon: whole ? 'eye-off' : 'eye', label: '' }} quiet /></button>{/if}<Edit {file} {line} bind:problem /></span></span>{/snippet}

<span class={['at', { over }]} {@attach watch}>{#if flows}<code class="muted">{#each text.slice(0, -END).split(/(?<=\/)/) as part, i (i)}{#if i}<wbr />{/if}{part}{/each}</code><span class="end"><code class="muted">{text.slice(-END)}</code>{@render tools()}</span>{:else}<code class="muted">{text}</code>{@render tools()}{/if}</span><span class="refused" role="status">{problem ?? ''}</span>
