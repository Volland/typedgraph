import 'svelte/elements';

declare module 'svelte/elements' {
  // In ARIA 1.3 and the browsers, but not in Svelte's types yet.
  interface AriaAttributes { 'aria-description'?: string | null }
}
