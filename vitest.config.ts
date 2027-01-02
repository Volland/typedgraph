import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The CLI bundles its markdown templates as text (esbuild's `text` loader); mirror that here.
  plugins: [
    {
      name: 'md-as-text',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('.md') && id.includes('/packages/cli/templates/')) return { code: `export default ${JSON.stringify(code)};`, map: null };
        return null;
      },
    },
  ],
  // 30 s, not the default 5: tests that spawn git, shells or the CLI pass 5 s on a busy machine. Speed checks assert their own limits.
  test: { testTimeout: 30_000, hookTimeout: 30_000, include: ['packages/*/test/**/*.test.ts', 'site/test/**/*.test.ts'], exclude: ['**/node_modules/**', '**/fixtures/**'] },
});
