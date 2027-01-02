import type { QuotePart, RequirementItem, Show } from '../types.js';

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export const capital = (s: string): string => s && s[0]!.toUpperCase() + s.slice(1);

/** Text with `code` in backticks as its parts. */
export const codeParts = (text: string): QuotePart[] => text.split(/`([^`]+)`/).map((t, i): QuotePart => ({ text: t, as: i % 2 ? 'code' : 'text' })).filter((p) => p.text);

/** Nothing that is shown is missing: an area that is left out is no gap. */
export const complete = (r: RequirementItem): boolean => r.code !== false && r.tested !== false;

export function stateText({ code, tested }: RequirementItem): string {
  const gaps = [code === false && 'No code linked', tested === false && 'not every scenario has a test'].filter(Boolean).join(', ');
  if (gaps) return capital(gaps);
  return code === null ? (tested === null ? '' : 'Tests linked') : tested === null ? 'Code linked' : 'Code and tests linked';
}

/** `code and tests`, or the one of them that is shown; empty when neither is. */
export const linkedAreas = (show: Show): string => [show.code !== 'off' && 'code', show.test !== 'off' && 'tests'].filter(Boolean).join(' and ');

/** `Code linked in 2 places, 2 of 3 scenarios have a test`, without what is not shown. */
export function linkedFacts({ places, scenarios, testedScenarios: tested }: Pick<RequirementItem, 'places' | 'scenarios' | 'testedScenarios'>): string {
  const code = places === null ? '' : places ? `Code linked in ${plural(places, 'place')}` : 'No code linked';
  const tests = tested === null || !scenarios ? '' : scenarios === 1 ? `its scenario has ${tested ? 'a' : 'no'} test` : `${tested} of ${scenarios} scenarios have a test`;
  return capital([code, tests].filter(Boolean).join(', '));
}
