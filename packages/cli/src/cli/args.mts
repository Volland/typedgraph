import { StyledText } from "./styling.mjs";

/**
 * How a value parses: `bool` takes none, `int` an integer, `string` any text, `choice` one of its `choices`.
 * `optional-bool` takes none like `bool`, but is `undefined` unless given, also reads `--no-name` as false,
 * and counts as given when false. `choice-bool` is a choice whose value is optional: `--name` alone is its
 * `defaultChoice` and never takes the next word, `--name=value` one of its `choices`, and like a bool it is
 * `undefined` unless given.
 */
export type FlagKind = 'bool' | 'optional-bool' | 'int' | 'string' | 'choice' | 'choice-bool';

/** A command-line option: how it parses, and how `--help` shows it. */
export interface FlagInfo {
  kind: FlagKind;
  /** What the option does, in help; styled pieces follow the conventions of `st`. */
  description?: StyledText;
  /** Name of a string option's value in help, shown as `<placeholder>` (default `value`). */
  placeholder?: string;
  /** Names the value in help as is, without angle brackets (`--schema-folder Types`); wins over `placeholder`, `choices` and `default`. For help only: the parser never applies it. */
  placeholderRaw?: StyledText;
  /** The values a `choice` option or argument accepts, required for that kind and only allowed on it; shown as `a|b|c` in help when there is no placeholder. The parser rejects any other value of an option. */
  choices?: readonly string[];
  /** The choice a `choice-bool` option takes when given without a value (`--json` is `--json=pretty`); required for that kind and only allowed on it. */
  defaultChoice?: string;
  /** Additional values a `choice` option accepts that help does not show. */
  hiddenChoices?: readonly string[];
  /** Separates several values in one string or choice option or argument (`--agent claude,cursor`); shown as `[,...]` after the value in help. The parser splits an option's value at it, trims and checks each part and returns an array. */
  separator?: string;
  /** The option may be given more than once (`--edge a --edge b`); the parser collects the values in order into an array. Not with `separator`. */
  repeatable?: boolean;
  /**
   * Value an option takes when omitted, written as on the command line and parsed like a given value, so `flags.get`
   * returns it while `flags.has` stays false; a bool option without one defaults to `false`, an optional-bool to `undefined`.
   * Shown as is in help (`--schema-folder Types`) when there is no placeholder or choices.
   */
  default?: string;
  /** Whether the option or argument must be given (default `false`). `run` enforces it for an argument (`missingArg`); for an option it is documentation only, the parser does not enforce it. */
  required?: boolean;
  /** Still accepted, but superseded: help lists it under `Deprecated options` and usage lines leave it out. */
  deprecated?: boolean;
  /**
   * Heading of the help section that lists the option (`Output`): help lists it after the options without a group,
   * a section per group in alphabetical order, before `Deprecated options`. Ignored for a deprecated option, for the
   * global options in a command's help, which all stand under `Global options`, and for positional arguments.
   */
  group?: string;
  /** Custom error message to display when the flag's value is invalid. */
  errorMessage?: (value: string, flag: FlagInfo) => string;
  /**
   * What shell completion offers for the value besides its `choices`: files, folders, section ids of the project,
   * or tg's command names. For completion only: the parser never applies it.
   */
  complete?: ValueCompletion | readonly ValueCompletion[];
  /** Values shell completion offers for a string option or argument that also accepts others (`--theme`). For completion only. */
  suggestions?: readonly string[];
}

/** A kind of value shell completion computes rather than lists: `section` asks the project at completion time. */
export type ValueCompletion = 'file' | 'dir' | 'section' | 'command';

/** A positional argument of a command, in the order the command reads it: help shows it, and `run` refuses arguments beyond the declared ones (`extraArgs`) and a required one left out (`missingArg`). */
export interface ArgInfo extends FlagInfo {
  name: string;
  /** Takes all remaining positionals (`<query...>`, `[<capability...>]`). */
  variadic?: boolean;
}

/** The positional arguments given beyond the declared ones; a variadic argument takes all that remain. */
// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
export function extraArgs(given: readonly string[], declared: readonly ArgInfo[] = []): string[] {
  return declared.some((a) => a.variadic) ? [] : given.slice(declared.length);
}

/** The first required argument left out, or given only as blank words, as an unset shell variable leaves it. */
// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
export function missingArg(given: readonly string[], declared: readonly ArgInfo[] = []): ArgInfo | undefined {
  return declared.find((a, i) => a.required && !given.slice(i, a.variadic ? undefined : i + 1).some((w) => w.trim()));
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

// Determines the parsed type of a flag based on its kind, separator, variadic, and required properties.
type ParsedFlagKind<F extends Pick<FlagInfo, 'choices' | 'hiddenChoices' | 'kind'>> =
  F['kind'] extends 'bool' | 'optional-bool' ? boolean
  : F['kind'] extends 'int' ? number
  : F['kind'] extends 'choice' | 'choice-bool'
    ? F extends ({ choices: readonly (infer U)[], hiddenChoices: readonly (infer V)[] }) ? U | V
    : F extends ({ choices: readonly (infer U)[] }) ? U
    : string
  : string;
type ParsedFlagSeparator<F extends Pick<ArgInfo, 'choices' | 'hiddenChoices' | 'kind' | 'separator'>> = F extends { separator: string } ? ParsedFlagKind<F>[] : F extends { repeatable: true } ? ParsedFlagKind<F>[] : ParsedFlagKind<F>;
type ParsedFlagVariadic<F extends Pick<ArgInfo, 'choices' | 'hiddenChoices' | 'kind' | 'separator' | 'variadic'>> = F['variadic'] extends true ? ParsedFlagSeparator<F>[] : ParsedFlagSeparator<F>;
type ParsedFlagRequired<F extends Pick<ArgInfo, 'choices' | 'hiddenChoices' | 'kind' | 'separator' | 'variadic' | 'required'>> = F['required'] extends true ? ParsedFlagVariadic<F> : ParsedFlagVariadic<F> | undefined;
/** Whether `flags.get` always has a value for the flag: it is required, has a `default`, or is a bool (default `false`); an optional-bool is not. */
type HasFlagValue<F extends Pick<FlagInfo, 'kind' | 'required' | 'default'>> = F extends { required: true } ? true : F extends { default: string } ? true : F['kind'] extends 'bool' ? true : false;
type ParsedFlagDefault<F extends Pick<ArgInfo, 'choices' | 'hiddenChoices' | 'kind' | 'separator' | 'variadic' | 'required' | 'default'>> = HasFlagValue<F> extends true ? ParsedFlagVariadic<F> : ParsedFlagVariadic<F> | undefined;

/** Determines the final parsed type of a flag, taking into account its `kind`, `required`, `default` and `separator` properties. */
export type ParsedFlag<F extends FlagInfo> = ParsedFlagDefault<F>;

/** Determines the parsed types of all flags in a mapping, based on their individual specifications; a required flag, a flag with a `default` and a bool flag are never `undefined`. */
export type ParsedFlagsMapping<T extends Record<string, FlagInfo>> = Resolve<{
  -readonly [K in keyof T as HasFlagValue<T[K]> extends true ? K : never]: ParsedFlagVariadic<T[K]>;
} & {
  -readonly [K in keyof T as HasFlagValue<T[K]> extends true ? never : K]?: ParsedFlagVariadic<T[K]>;
}>;

/** Determines the type of the `flags` argument passed to `Command.run`. */
export type ParsedFlags<F extends Record<string, FlagInfo>> = TypedMap<Resolve<ParsedFlagsMapping<F>>>;

export interface TypedMap<Mapping extends Record<string, any>> {
  /** The flag's value from the command line, else its parsed `default` (`false` for a bool without one), else `undefined`. */
  get<K extends keyof Mapping>(key: K): Mapping[K];
  /** Whether the flag was given on the command line (a bool given as false counts as not given, an optional-bool given as false does); a `default` does not count. */
  has<K extends keyof Mapping>(key: K): boolean;
}

/** Determines the final parsed type of a positional argument, taking into account its `kind`, `required`, `variadic`, and `separator` properties (an argument's `default` is not applied by the parser). */
export type ParsedArg<A extends ArgInfo> = ParsedFlagRequired<A>;

/** Determines the parsed types of all positional arguments, based on their individual specifications. */
export type ParsedArgsMapping<A extends ArgInfo[]> = Resolve<{
  -readonly [K in keyof A]: A[K] extends ArgInfo ? ParsedArg<A[K]> : never;
}>;


/** Determines the type of the `args` argument passed to `Command.run`. */
export type ParsedArgs<T extends ArgInfo[]> = ParsedArgsMapping<T>;

/**
 * Parsed options: as a `Map`, only the options given on the command line (`has`, `size`, iteration); `get` falls back
 * to an option's parsed `default`, and a bool without one defaults to false. A bool given as false is left out but
 * still overrides a default.
 */
export class FlagValues extends Map<string, any> {
  readonly #defaults = new Map<string, any>();
  /** Options given as false, with what `get` returns for them: `false` for a bool, `undefined` for a choice-bool. */
  readonly #negated = new Map<string, false | undefined>();
  /** Choice-bool options whose value was written out (`--json=minify`), not taken from `defaultChoice` (`--json`). */
  readonly #written = new Set<string>();

  constructor(spec: Record<string, FlagInfo> = {}) {
    super();
    for (const [name, info] of Object.entries(spec)) {
      const problem = declarationProblem(info);
      if (problem) throw new Error(`--${name}: ${problem}`);
      if (info.default === undefined) {
        if (info.kind === 'bool') this.#defaults.set(name, false);
        continue;
      }
      const errors: string[] = [];
      const value = parseValue(info.default, info, name, errors);
      if (errors.length) throw new Error(`default of --${name}: ${errors.join('; ')}`);
      this.#defaults.set(name, value);
    }
  }

  override get(key: string): any {
    if (super.has(key)) return super.get(key);
    if (this.#negated.has(key)) return this.#negated.get(key);
    return this.#defaults.get(key);
  }

  override set(key: string, value: any): this {
    this.#negated.delete(key);
    this.#written.delete(key);
    return super.set(key, value);
  }

  /**
   * Whether a choice-bool option's value was written out as one of its choices (`--json=minify`) rather than given
   * by the option alone or a bool word (`--json`, `--json=true`), which mean its `defaultChoice`. The last one wins.
   */
  written(key: string): boolean {
    return this.#written.has(key);
  }

  /** Sets a choice-bool option to a choice written out on the command line. */
  setWritten(key: string, value: any): void {
    this.set(key, value);
    this.#written.add(key);
  }

  /**
   * Records a bool or choice-bool given as false: left out of the map, but `get` returns `value` (false for a
   * bool, undefined for a choice-bool) instead of the default.
   */
  unset(key: string, value: false | undefined): void {
    super.delete(key);
    this.#written.delete(key);
    this.#negated.set(key, value);
  }
}

export interface Parsed {
  flags: FlagValues;
  positionals: string[];
  errors: string[];
}

/**
 * What is wrong with a declaration: a `choice` or `choice-bool` without `choices`, `choices` on another kind, a
 * `choice-bool` without a `defaultChoice` among its choices or with a `separator`, or a `defaultChoice` on another
 * kind; `undefined` when nothing is.
 */
export function declarationProblem(info: FlagInfo): string | undefined {
  if (info.kind === 'choice' || info.kind === 'choice-bool') {
    if (!info.choices?.length) return `kind '${info.kind}' needs choices`;
  } else if (info.choices || info.hiddenChoices) return `choices need kind 'choice' or 'choice-bool', not '${info.kind}'`;
  if (info.kind === 'choice-bool') {
    if (info.defaultChoice === undefined) return "kind 'choice-bool' needs a defaultChoice";
    if (!isChoice(info.defaultChoice, info)) return `defaultChoice "${info.defaultChoice}" is not one of the choices`;
    if (info.separator !== undefined) return "kind 'choice-bool' takes no separator";
  } else if (info.defaultChoice !== undefined) return `defaultChoice needs kind 'choice-bool', not '${info.kind}'`;
  return undefined;
}

function isChoice(value: string, flag: FlagInfo): boolean {
  return !!flag.choices?.includes(value) || !!flag.hiddenChoices?.includes(value);
}

const TRUE_WORDS = ['true', 'on', 'yes', '1'];
const FALSE_WORDS = ['false', 'off', 'no', '0'];

function parseSingleValue(value: string, flag: FlagInfo, name: string, errors: string[]): any {
  if (flag.kind === 'choice' || flag.kind === 'choice-bool') {
    if (isChoice(value, flag)) return value;
    errors.push(flag.errorMessage ? flag.errorMessage(value, flag) : `invalid value "${value}" for --${name}; expected one of ${flag.choices!.join(', ')}`);
    return undefined;
  } else if (flag.kind === 'bool' || flag.kind === 'optional-bool') {
    if (TRUE_WORDS.includes(value)) return true;
    if (FALSE_WORDS.includes(value)) return false;
    errors.push(flag.errorMessage ? flag.errorMessage(value, flag) : `invalid value "${value}" for --${name}; expected one of true, false, on, off, yes, no, 1 or 0`);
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
 * `kind` (a `choice` checked against its `choices`) and split at a `separator`; unknown options, missing and rejected values are errors.
 * An `optional-bool` option also reads `--no-name` and `--no-name=value`, which set the opposite of the value.
 * A `choice-bool` option reads `--name` alone as its `defaultChoice`, and `--name=value` as one of its choices or,
 * when the value is none of them, as a bool word: true is the `defaultChoice`, false leaves the option unset.
 */
// @tg: implements:: [[openspec:tg-cli#Option parsing]] {reviewed: "fp:18fd417eb1f2"}
// @tg: implements:: [[cli#Typed options]]
export function parseArgs(argv: string[], spec: Record<string, FlagInfo>): Parsed {
  const flags = new FlagValues(spec);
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
    const written = eq === -1 ? a.replace(/^-+/, '') : a.slice(0, eq).replace(/^-+/, '');
    // `--no-name` negates an optional-bool `name`, unless an option is itself called `no-name`.
    const negated = !spec[written] && a.startsWith('--') && written.startsWith('no-') && spec[written.slice(3)]?.kind === 'optional-bool';
    const bare = negated ? written.slice(3) : written;
    const kind = spec[bare]?.kind;
    if (!kind) {
      errors.push(`unknown option ${a}`);
      continue;
    }
    if (kind === 'choice-bool') {
      // Like a bool, `--name` alone never takes the next word; `--name=value` picks a choice, and a bool word
      // that is no choice turns it on (the default choice) or leaves it unset, so `--json=false` still works.
      const info = spec[bare]!;
      const raw = eq === -1 ? undefined : a.slice(eq + 1);
      if (raw === undefined || (!isChoice(raw, info) && TRUE_WORDS.includes(raw))) flags.set(bare, info.defaultChoice);
      else if (!isChoice(raw, info) && FALSE_WORDS.includes(raw)) flags.unset(bare, undefined);
      else {
        const value = parseValue(raw, info, bare, errors);
        if (value !== undefined) flags.setWritten(bare, value);
      }
    } else if (kind === 'optional-bool') {
      // Like a bool, but false is a value of its own: it counts as given, and `--no-name` gives it.
      const value = eq === -1 ? true : parseValue(a.slice(eq + 1), spec[bare]!, written, errors);
      if (typeof value === 'boolean') flags.set(bare, negated ? !value : value);
    } else if (kind === 'bool') {
      // `--flag` alone is true; `--flag=false` (or `off`, `no`, `0`) spells the value out, and never takes the next word.
      // A false bool is left out of `flags` (and drops an earlier true), so commands that test `flags.has` see it unset;
      // `flags.get` still returns false for it rather than a default.
      const value = eq === -1 ? true : parseValue(a.slice(eq + 1), spec[bare]!, bare, errors);
      if (value === true) flags.set(bare, true);
      else if (value === false) flags.unset(bare, false);
    } else if (eq !== -1 || i + 1 < argv.length) {
      const value = parseValue(eq !== -1 ? a.slice(eq + 1) : argv[++i]!, spec[bare]!, bare, errors);
      flags.set(bare, spec[bare]!.repeatable ? [...((flags.has(bare) ? flags.get(bare) : []) as unknown[]), value] : value);
    } else {
      errors.push(`option --${bare} needs a value`);
      continue;
    }
  }
  return { flags, positionals, errors };
}
