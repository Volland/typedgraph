/**
 * An error in how the command was invoked, found while it runs (two options that ask for different things): `run()`
 * prints its message on stderr as it is and exits 2, as it does for errors the parser finds.
 */
export class UsageError extends Error {
  override name = 'UsageError';
}
