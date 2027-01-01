import type { Writable } from 'node:stream';

/**
 * Keeps a reader that stops early (`tg trace | head`) from ending the process with an unhandled EPIPE. What is still
 * written to the stream goes nowhere, and the command finishes its work with its own exit code. Any other write error
 * is thrown, as without a listener.
 */
// @tg: implements:: [[openspec:tg-cli#Output and exit codes]]
export function allowClosedPipe(stream: Writable): void {
  stream.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code !== 'EPIPE') throw e;
  });
}
