const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}

/** The declared name closest to `name`: same letters ignoring case and separators, else within three edits. */
export function suggestName(name: string, declared: Iterable<string>): string | null {
  const names = [...declared];
  const same = names.find((n) => squash(n) === squash(name));
  if (same) return same;
  let best: string | null = null;
  let bestD = 4;
  for (const n of names) {
    const dist = distance(squash(name), squash(n));
    if (dist < bestD) [best, bestD] = [n, dist];
  }
  return best;
}
