import type { RequirementItem, Show } from '../types.js';

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Nothing that is shown is missing: an area that is left out is no gap. */
export const complete = (r: RequirementItem): boolean => r.code !== false && r.tested !== false;

export function stateText({ code, tested }: RequirementItem): string {
  const gaps = [code === false && 'No code linked', tested === false && 'not every scenario has a test'].filter(Boolean).join(', ');
  if (gaps) return gaps[0]!.toUpperCase() + gaps.slice(1);
  return code === null ? (tested === null ? '' : 'Tests linked') : tested === null ? 'Code linked' : 'Code and tests linked';
}

/** `code and tests`, or the one of them that is shown; empty when neither is. */
export const linkedAreas = (show: Show): string => [show.code !== 'off' && 'code', show.test !== 'off' && 'tests'].filter(Boolean).join(' and ');
