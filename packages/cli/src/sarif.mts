import { VERSION } from './cli.mjs';

/** One result of a SARIF log, with its location already relative to the directory code scanning reads from. */
export interface SarifResult {
  code: string;
  severity: string;
  message: string;
  uri: string | null;
  line: number | null;
  /** Identity across runs, so code scanning keeps one alert while the finding stays. */
  fingerprint?: string;
}

/** SARIF 2.1.0 for GitHub code scanning, shared by `tg validate` and `tg drift`; rules are the codes in use. */
// @tg: implements:: [[openspec:tg-validate#Output formats]]
// @tg: implements:: [[openspec:tg-drift#Drift command]]
export function sarifLog(results: SarifResult[], rules: Record<string, string>): string {
  const used = [...new Set(results.map((r) => r.code))].sort();
  const log = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'tg',
            version: VERSION,
            informationUri: 'https://typedgraph.org',
            rules: used.map((id) => ({ id, shortDescription: { text: rules[id] ?? id } })),
          },
        },
        results: results.map((r) => ({
          ruleId: r.code,
          level: r.severity,
          message: { text: r.message },
          locations: r.uri === null ? [] : [{ physicalLocation: { artifactLocation: { uri: r.uri }, region: { startLine: r.line ?? 1 } } }],
          ...(r.fingerprint ? { partialFingerprints: { 'tgFinding/v1': r.fingerprint } } : {}),
        })),
      },
    ],
  };
  return `${JSON.stringify(log, null, 2)}\n`;
}
