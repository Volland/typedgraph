import { afterEach, beforeEach } from 'vitest';
import { BASE_STYLE_OPTIONS, setMockTheme, type StyleOptions } from '../../src/colors.mjs';

/**
 * The fixed palette color tests check against, so changing a shipped theme (the default one above all) does not
 * break them. Plain ANSI colors only, which every Node version styleText supports.
 */
export const TEST_STYLE_OPTIONS: StyleOptions = {
  ...BASE_STYLE_OPTIONS,
  instructions: ['white'],
  number: ['blue'],
  location: ['gray'],
  wikiLink: ['cyan'],
  success: ['green'],
  error: ['red'],
  warning: ['yellow'],
  muted: ['gray'],
  summary: ['gray'],
  heading: ['bold'],
  diagnosticCode: ['gray'],
  header: ['bold', 'white', 'underline'],
  subHeader: ['gray'],
  description: ['white', 'italic'],
  elementName: ['magenta'],
  elementNameRef: ['magenta'],
  nodeType: ['bold', 'red'],
  nodeTypeRef: ['red'],
  nodeTypeAny: ['gray'],
  edgeType: ['bold', 'yellow'],
  edgeTypeRef: ['yellow'],
  propertyName: ['blue'],
  propertyType: ['cyan'],
  propertyValue: ['gray'],
  propertyRequired: ['blue'],
  sectionPrefix: ['gray'],
  sectionName: ['white'],
  diffHeader: ['bold'],
  diffAdded: ['green'],
  diffRemoved: ['red'],
  diffUnchanged: [],
  diffHunk: ['cyanBright'],
};

/** Makes the default theme `styles` (the fixed test palette unless given) for every test of the calling file or block. */
export function useTestTheme(styles: StyleOptions = TEST_STYLE_OPTIONS): void {
  let restore: () => void = () => {};
  beforeEach(() => void (restore = setMockTheme(styles)));
  afterEach(() => restore());
}
