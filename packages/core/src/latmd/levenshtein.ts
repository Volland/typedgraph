/**
 * The edit distance of two strings. With `max`, the work stops as soon as the distance is known to be larger, and the
 * answer is then some number above `max`. In a file of its own, so that a browser bundle can take it without the parser.
 */
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return Math.abs(a.length - b.length);
  const row = new Uint32Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) row[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const ca = a.charCodeAt(i - 1);
    let diagonal = row[0]!;
    let left = i;
    let lowest = i;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]!;
      left = ca === b.charCodeAt(j - 1) ? diagonal : 1 + Math.min(diagonal, above, left);
      diagonal = above;
      row[j] = left;
      if (left < lowest) lowest = left;
    }
    // Every later row is at least the lowest value of this one.
    if (lowest > max) return lowest;
  }
  return row[b.length]!;
}
