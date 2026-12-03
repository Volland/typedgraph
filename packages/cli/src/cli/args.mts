export type FlagKind = 'bool' | 'string';

/** A command-line option: how it parses, and how `--help` shows it. */
export interface FlagInfo {
  kind: FlagKind;
  description?: string;
  /** Name of a string option's value in help, shown as `<placeholder>` (default `value`). */
  placeholder?: string;
  /** The values a string option or argument accepts; shown as `<a|b|c>` in help when there is no placeholder. Documentation only: the parser does not enforce them. */
  choices?: readonly string[];
  /** Additional choices that are valid but hidden from help output. */
  hiddenChoices?: readonly string[];
  /** Separates several values in one string option or argument (`--agent claude,cursor`); shown as `[,...]` after the value in help. Documentation only: the parser does not split values. */
  separator?: string;
  /** Value a string option takes when omitted; shown as is in help (`--schema-folder Types`) when there is no placeholder or choices. */
  default?: string;
  /** Whether the option or argument must be given (default `false`). Documentation only: the parser does not enforce it. */
  required?: boolean;
}

/** A positional argument of a command, in the order the command reads it; for help only, the parser does not read it. */
export interface ArgInfo extends FlagInfo {
  name: string;
  /** Takes all remaining positionals (`<query...>`, `[capability...]`). */
  variadic?: boolean;
}

export function flag<const T extends FlagInfo>(spec: T): T {
  return spec;
}

export function flags<const T extends Record<string, FlagInfo>>(specs: T): T {
  return specs;
}

/** "Flattens" a type for better readability in type hints. */
type Resolve<T> = T extends Function
  ? T
  : { [K in keyof T]: T[K] };

// Determines´ the parsed type of a flag based on its kind.
type ParsedFlagKind<F extends Pick<FlagInfo, 'kind'>> = F['kind'] extends 'bool' ? boolean : string;

/** Determines the final parsed type of a flag, taking into account its `kind` property. */
export type ParsedFlag<F extends FlagInfo> = ParsedFlagKind<F>;

/** Determines the parsed types of all flags in a mapping, based on their individual specifications. */
export type ParsedFlagsMapping<T extends Record<string, FlagInfo>> = Resolve<{
  -readonly [K in keyof T as T[K] extends { required: true } ? K : never]: ParsedFlag<T[K]>;
} & {
  -readonly [K in keyof T as T[K] extends { required: true } ? never : K]?: ParsedFlag<T[K]>;
}>;

/** Determines the type of the `flags` argument passed to `Command.run`. */
export type ParsedFlags<F extends Record<string, FlagInfo>> = TypedMap<Resolve<ParsedFlagsMapping<F>>>;

export interface TypedMap<Mapping extends Record<string, any>> {
  get<K extends keyof Mapping>(key: K): Mapping[K];
  has<K extends keyof Mapping>(key: K): boolean;
}

export interface Parsed {
  flags: Map<string, string | true>;
  positionals: string[];
  errors: string[];
}

/** Parse `--name`, `--name value`, `--name=value` and `-h`/`-V`; unknown flags are errors. */
export function parseArgs(argv: string[], spec: Record<string, FlagInfo>): Parsed {
  const flags = new Map<string, string | true>();
  const positionals: string[] = [];
  const errors: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (!a.startsWith('-') || a === '-') {
      positionals.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    const bare = eq === -1 ? a.replace(/^-+/, '') : a.slice(0, eq).replace(/^-+/, '');
    const kind = spec[bare]?.kind;
    if (!kind) {
      errors.push(`unknown option ${a}`);
      continue;
    }
    if (kind === 'bool') {
      flags.set(bare, true);
    } else if (eq !== -1) {
      flags.set(bare, a.slice(eq + 1));
    } else if (i + 1 < argv.length) {
      flags.set(bare, argv[++i]!);
    } else {
      errors.push(`option --${bare} needs a value`);
    }
  }
  return { flags, positionals, errors };
}
