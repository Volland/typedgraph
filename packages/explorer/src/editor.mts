import { spawn } from 'node:child_process';

/** Seconds between two starts of the editor without `--editor-cooldown`. */
export const DEFAULT_COOLDOWN = 10;

/**
 * The words of an editor command: split at spaces, with quotes around words that hold some. A backslash stands for
 * itself, as in Windows paths. Null for an unclosed quote or no words.
 */
export function commandWords(command: string): string[] | null {
  const words = command.match(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g) ?? [];
  const closed = !/["']/.test(command.replace(/"[^"]*"|'[^']*'/g, ''));
  const plain = words.map((w) => w.replace(/"([^"]*)"|'([^']*)'/g, (_, a?: string, b?: string) => a ?? b ?? ''));
  return closed && plain[0] ? plain : null;
}

export type Opened = { ok: true } | { wait: number } | { failed: string };

/**
 * Opens files in the editor that the command line names, at most once per cooldown for all pages together. Callers
 * decide which files may be opened.
 */
// @tg: implements:: [[openspec:explorer#Editor cooldown]]
// @tg: implements:: [[explorer#Editor started on request]]
// @lat: [[explorer#Editor started on request]]
export class Editor {
  private last = -Infinity;

  constructor(private readonly words: string[], private readonly cooldown = DEFAULT_COOLDOWN) {}

  async open(path: string): Promise<Opened> {
    const wait = this.last + this.cooldown * 1000 - performance.now();
    if (wait > 0) return { wait: Math.ceil(wait / 1000) };
    // A failed start counts too: the limit is there for what a request can set off.
    this.last = performance.now();
    const [program, ...given] = this.words;
    return new Promise((done) => {
      const failed = (e: unknown): void => done({ failed: `${program} did not start: ${(e as Error).message}` });
      try {
        // No shell, so a file's name is never read as a command. Detached, so that Ctrl+C here leaves the editor open.
        const child = spawn(program!, [...given, path], { detached: true, stdio: 'ignore' });
        child.once('error', failed);
        child.once('spawn', () => {
          child.unref();
          done({ ok: true });
        });
      } catch (e) {
        failed(e);
      }
    });
  }
}
