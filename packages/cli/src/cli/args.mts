export type FlagKind = 'bool' | 'int' | 'string';

/** A command-line option: how it parses, and how `--help` shows it. */
export interface FlagInfo {
  kind: FlagKind;
  description?: string;
  /** Name of a string option's value in help, shown as `<placeholder>` (default `value`). */
  placeholder?: string;
  /** The values a string option or argument accepts; shown as `a|b|c` in help when there is no placeholder. The parser rejects any other value of an option. */
  choices?: readonly string[];
  /** Additional choices that are valid but hidden from help output. */
  hiddenChoices?: readonly string[];
  /** Separates several values in one string option or argument (`--agent claude,cursor`); shown as `[,...]` after the value in help. The parser splits an option's value at it, trims and checks each part and returns an array. */
  separator?: string;
  /** Value a string option takes when omitted; shown as is in help (`--schema-folder Types`) when there is no placeholder or choices. */
  default?: string;
  /** Whether the option or argument must be given (default `false`). Documentation only: the parser does not enforce it. */
  required?: boolean;
  /** Still accepted, but superseded: help lists it under `Deprecated options` and usage lines leave it out. */
  deprecated?: boolean;
  /** Custom error message to display when the flag's value is invalid. */
  errorMessage?: (value: string, flag: FlagInfo) => string;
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

// Determines´ the parsed type of a flag based on its kind, separator, variadic, and required properties.
type ParsedFlagKind<F extends Pick<FlagInfo, 'choices' | 'hiddenChoices' | 'kind'>> =
  F['kind'] extends 'bool' ? boolean
  : F['kind'] extends 'int' ? number
  : F extends ({ choices: readonly (infer U)[], hiddenChoices: readonly (infer V)[] }) ? U | V
  : F extends ({ choices: readonly (infer U)[] }) ? U
  : F extends ({ hiddenChoices: readonly (infer V)[] }) ? V
  : string;
type ParsedFlagSeparator<F extends Pick<ArgInfo, 'choices' | 'hiddenChoices' | 'kind' | 'separator'>> = F extends { separator: string } ? ParsedFlagKind<F>[] : ParsedFlagKind<F>;
type ParsedFlagVariadic<F extends Pick<ArgInfo, 'choices' | 'hiddenChoices' | 'kind' | 'separator' | 'variadic'>> = F['variadic'] extends true ? ParsedFlagSeparator<F>[] : ParsedFlagSeparator<F>;
type ParsedFlagRequired<F extends Pick<ArgInfo, 'choices' | 'hiddenChoices' | 'kind' | 'separator' | 'variadic' | 'required'>> = F['required'] extends true ? ParsedFlagVariadic<F> : ParsedFlagVariadic<F> | undefined;

/** Determines the final parsed type of a flag, taking into account its `kind`, `required`, and `separator` properties. */
export type ParsedFlag<F extends FlagInfo> = ParsedFlagRequired<F>;

/** Determines the parsed types of all flags in a mapping, based on their individual specifications. */
export type ParsedFlagsMapping<T extends Record<string, FlagInfo>> = Resolve<{
  -readonly [K in keyof T as T[K] extends { required: true } ? K : never]: ParsedFlagVariadic<T[K]>;
} & {
  -readonly [K in keyof T as T[K] extends { required: true } ? never : K]?: ParsedFlagVariadic<T[K]>;
}>;

/** Determines the type of the `flags` argument passed to `Command.run`. */
export type ParsedFlags<F extends Record<string, FlagInfo>> = TypedMap<Resolve<ParsedFlagsMapping<F>>>;

export interface TypedMap<Mapping extends Record<string, any>> {
  get<K extends keyof Mapping>(key: K): Mapping[K];
  has<K extends keyof Mapping>(key: K): boolean;
}

/** Determines the final parsed type of a positional argument, taking into account its `kind`, `required`, `variadic`, and `separator` properties. */
export type ParsedArg<A extends ArgInfo> = ParsedFlagRequired<A>;

/** Determines the parsed types of all positional arguments, based on their individual specifications. */
export type ParsedArgsMapping<A extends ArgInfo[]> = Resolve<{
  -readonly [K in keyof A]: A[K] extends ArgInfo ? ParsedArg<A[K]> : never;
}>;


/** Determines the type of the `args` argument passed to `Command.run`. */
export type ParsedArgs<T extends ArgInfo[]> = ParsedArgsMapping<T>;

export interface Parsed {
  flags: Map<string, any>;
  positionals: string[];
  errors: string[];
}

function parseSingleValue(value: string, flag: FlagInfo, name: string, errors: string[]): any {
  if (flag.choices && !flag.choices.includes(value) && !(flag.hiddenChoices && flag.hiddenChoices.includes(value))) {
    errors.push(flag.errorMessage ? flag.errorMessage(value, flag) : `invalid value "${value}" for --${name}; expected one of ${flag.choices.join(', ')}`);
    return undefined;
  } else if (flag.kind === 'bool') {
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    errors.push(flag.errorMessage ? flag.errorMessage(value, flag) : `invalid value "${value}" for --${name}; expected one of true, false, 1 or 0`);
  } else if (flag.kind === 'int') {
    if (/^[+-]?\d+$/.test(value.trim())) return Number(value);
    errors.push(flag.errorMessage ? flag.errorMessage(value, flag) : `invalid value "${value}" for --${name}; expected an integer`);
    return undefined;
  } else if (flag.kind === 'string') {
    return value;
  }
}

function parseValue(value: string, flag: FlagInfo, name: string, errors: string[]): any {
  if (flag.separator) {
    return value.split(flag.separator).map((v) => parseSingleValue(v.trim(), flag, name, errors));
  }
  return parseSingleValue(value, flag, name, errors);
}

/**
 * Parse `--name value`, `--name=value` and `-x` against `spec`; `--` ends the options. Values are parsed by their
 * `kind`, checked against `choices` and split at a `separator`; unknown options, missing and rejected values are errors.
 */
// @tg: implements:: [[openspec:tg-cli#Option parsing]]
// @tg: implements:: [[cli#Typed options]]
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
      // `--flag` alone is true; `--flag=false` (or `0`) spells the value out, and never takes the next word.
      // A false bool is left out of `flags` (and drops an earlier true), so commands that test `flags.has` see it unset.
      const value = eq === -1 ? true : parseValue(a.slice(eq + 1), spec[bare]!, bare, errors);
      if (value === true) flags.set(bare, true);
      else flags.delete(bare);
    } else if (eq !== -1) {
      flags.set(bare, parseValue(a.slice(eq + 1), spec[bare]!, bare, errors));
    } else if (i + 1 < argv.length) {
      flags.set(bare, parseValue(argv[++i]!, spec[bare]!, bare, errors));
    } else {
      errors.push(`option --${bare} needs a value`);
      continue;
    }
  }
  return { flags, positionals, errors };
}
