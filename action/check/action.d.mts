// Types for action.mjs, so the CLI's tests can import it.
export interface TgResult { code: number; out: string; err: string }
export function runAction(
  env: Record<string, string | undefined>,
  deps: { tg: (cwd: string, args: string[]) => Promise<TgResult>; fetchImpl?: typeof fetch; log?: (line: string) => void },
): Promise<Record<string, string>>;
