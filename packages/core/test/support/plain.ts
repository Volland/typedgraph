/** Diagnostics or findings without their styled `messageParts`, to compare them by their plain messages. */
export function withoutStyles<T extends { messageParts?: unknown }>(list: Iterable<T>): Omit<T, 'messageParts'>[] {
  return [...list].map(({ messageParts: _, ...rest }) => rest);
}
