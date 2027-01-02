import { expect, it, vi } from 'vitest';
import { createFormatter, EMPTY_STYLE_OPTIONS, formatMessage, shouldColorize } from '../src/colors.mjs';
import { plain, st, type StyledPart } from '../src/cli/styling.mjs';

const TERMINAL = { TERM: 'xterm-256color' };

// @lat: [[tests/cli-core#Color by default#Piped output]]
// @tg: verifies:: [[openspec:tg-cli#Color by default#Piped output]] {level: unit}
it('colors a terminal that supports color but not a pipe', () => {
  expect(shouldColorize(undefined, true, TERMINAL)).toBe(true);
  expect(shouldColorize(undefined, false, TERMINAL)).toBe(false);
  expect(shouldColorize(undefined, false, {})).toBe(false);
});

// @lat: [[tests/cli-core#Color by default#FORCE_COLOR to a pipe]]
// @tg: verifies:: [[openspec:tg-cli#Color by default#FORCE_COLOR to a pipe]] {level: unit}
it('colors a pipe when FORCE_COLOR asks for color, as styleText does', () => {
  for (const value of ['', '1', 'true', '2', '3']) expect(shouldColorize(undefined, false, { FORCE_COLOR: value }), value).toBe(true);
});

// @lat: [[tests/cli-core#Color by default#FORCE_COLOR off]]
// @tg: verifies:: [[openspec:tg-cli#Color by default#FORCE_COLOR off]] {level: unit}
it('turns color off for FORCE_COLOR 0 or false, even in a terminal', () => {
  for (const value of ['0', 'false']) expect(shouldColorize(undefined, true, { ...TERMINAL, FORCE_COLOR: value }), value).toBe(false);
});

// @lat: [[tests/cli-core#Color by default#Dumb terminal]]
// @tg: verifies:: [[openspec:tg-cli#Color by default#Dumb terminal]] {level: unit}
it('does not color a dumb terminal, one without TERM or one with NODE_DISABLE_COLORS', () => {
  expect(shouldColorize(undefined, true, { TERM: 'dumb' })).toBe(false);
  expect(shouldColorize(undefined, true, { ...TERMINAL, NODE_DISABLE_COLORS: '1' })).toBe(false);
  if (process.platform !== 'win32') expect(shouldColorize(undefined, true, {})).toBe(false);
});

// @lat: [[tests/cli-core#Color by default#No-color flag beats FORCE_COLOR]]
// @tg: verifies:: [[openspec:tg-cli#Color by default#--no-color beats FORCE_COLOR]] {level: unit}
it('lets --no-color win over FORCE_COLOR', () => {
  expect(shouldColorize(false, true, { ...TERMINAL, FORCE_COLOR: '1' })).toBe(false);
  expect(shouldColorize(false, false, { FORCE_COLOR: '3' })).toBe(false);
});

// @lat: [[tests/cli-core#Color by default#FORCE_COLOR beats NO_COLOR]]
// @tg: verifies:: [[openspec:tg-cli#Color by default#FORCE_COLOR beats NO_COLOR]] {level: unit}
it('lets FORCE_COLOR win over NO_COLOR, empty or not, as styleText does', () => {
  expect(shouldColorize(undefined, true, { ...TERMINAL, FORCE_COLOR: '1', NO_COLOR: '1' })).toBe(true);
  expect(shouldColorize(undefined, false, { FORCE_COLOR: '1', NO_COLOR: '' })).toBe(true);
  expect(shouldColorize(undefined, false, { FORCE_COLOR: '0', NO_COLOR: '1' })).toBe(false);
  // Without FORCE_COLOR, NO_COLOR still turns a color terminal off.
  expect(shouldColorize(undefined, true, { ...TERMINAL, NO_COLOR: '' })).toBe(false);
});

// @lat: [[tests/cli-core#Color override#Color flag to a pipe]]
// @tg: verifies:: [[openspec:tg-cli#Color override#--color to a pipe]] {level: unit}
it('colors a pipe or a dumb terminal under --color', () => {
  expect(shouldColorize(true, false, {})).toBe(true);
  expect(shouldColorize(true, true, { TERM: 'dumb' })).toBe(true);
});

// @lat: [[tests/cli-core#Color override#Color flag beats the environment]]
// @tg: verifies:: [[openspec:tg-cli#Color override#--color beats the environment]] {level: unit}
it('lets --color win over NO_COLOR and a FORCE_COLOR that turns color off', () => {
  for (const env of [{ NO_COLOR: '1' }, { NO_COLOR: '' }, { FORCE_COLOR: '0' }, { FORCE_COLOR: 'false' }, { FORCE_COLOR: '0', NO_COLOR: '1' }]) expect(shouldColorize(true, false, env), JSON.stringify(env)).toBe(true);
  // The text itself is styled too: `styleText` checks the environment and stdout on its own unless told not to.
  vi.stubEnv('FORCE_COLOR', undefined);
  vi.stubEnv('NO_COLOR', '1');
  expect(createFormatter({ ...EMPTY_STYLE_OPTIONS, wikiLink: ['underline'] }, true).wikiLink('[[x]]')).toBe('\x1b[4m[[x]]\x1b[24m');
  vi.unstubAllEnvs();
});

// @lat: [[tests/cli-core#Colored findings#Styled message pieces]]
// @tg: verifies:: [[openspec:tg-cli#Styled text#Styled messages]] {level: unit}
it('styles the styled pieces of a message and falls back to the plain message when the parts do not spell it', () => {
  vi.stubEnv('FORCE_COLOR', '1');
  vi.stubEnv('NO_COLOR', undefined);
  const fmt = createFormatter({ ...EMPTY_STYLE_OPTIONS, edgeTypeRef: ['bold'], propertyName: ['italic'], wikiLink: ['underline'] }, true);
  const message = "edge 'owns' has no property 'since' in [[x]]";
  const parts = st`edge '${st.edge('owns')}' has no property '${st.prop('since')}' in [[x]]` as readonly StyledPart[];
  expect(plain(parts)).toBe(message);
  const out = formatMessage(fmt, message, parts);
  expect(out).toContain('\x1b[1mowns\x1b[22m');
  expect(out).toContain('\x1b[3msince\x1b[23m');
  expect(out).toContain('\x1b[4m[[x]]\x1b[24m');
  expect(formatMessage(fmt, 'something else [[x]]', parts)).toBe('something else \x1b[4m[[x]]\x1b[24m');
  expect(formatMessage(createFormatter(EMPTY_STYLE_OPTIONS, false), message, parts)).toBe(message);
  vi.unstubAllEnvs();
});
