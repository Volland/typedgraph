import { builtinEnvironments } from 'vitest/runtime';

/**
 * Gives a test file running in Node a jsdom `document` and DOM classes, for code that builds
 * DocumentFragments. The file stays in the Node environment, because there the `obsidian`
 * mock replaces that types-only package; under `@vitest-environment jsdom` Vite cannot resolve it.
 */
await builtinEnvironments.jsdom.setup(globalThis, {});
