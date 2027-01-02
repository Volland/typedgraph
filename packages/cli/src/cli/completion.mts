import type { ArgInfo, FlagInfo, ValueCompletion } from './args.mjs';
import type { Command } from './command.mjs';
import { plain } from './styling.mjs';

/**
 * Shell completion for tg: a model of what can be typed where, built from the command declarations, and static
 * completion scripts for bash, zsh, fish and PowerShell generated from it. The scripts hold the whole command tree,
 * so completing a command, sub-command, option or choice never starts tg; only a section id asks the project, through
 * `tg completion sections`.
 *
 * Every script walks the words before the cursor the way `run()` does: options are skipped (with their value when
 * they take one), the positionals select sub-commands while they name one, and the rest count as arguments of the
 * command reached.
 */

export const SHELLS = ['bash', 'zsh', 'fish', 'powershell'] as const;
export type Shell = (typeof SHELLS)[number];

/** What completes a value: listed values, and files, folders or section ids computed at completion time. */
export interface ValueSpec {
  values: string[];
  kinds: Exclude<ValueCompletion, 'command'>[];
  /** Separates several values in one word (`--agent claude,cursor`); completion continues after the last one. */
  separator: string;
}

export interface CompletionNode {
  /** The command path, its words joined with spaces; '' is tg itself. */
  key: string;
  /** Sub-commands, offered while no argument has been typed yet. */
  subs: { name: string; summary: string }[];
  /** Options offered here, by every name they can be written with (`-h`, `--help`, `--no-color`). */
  options: { name: string; description: string }[];
  /** What completes each argument after the path, in order. */
  args: ValueSpec[];
  /** Whether the last argument takes all remaining words. */
  variadic: boolean;
}

export interface CompletionModel {
  nodes: CompletionNode[];
  /**
   * Options that take a value, per top-level command ('' for the global options), with what completes the value.
   * The words are walked with these, so an option before a sub-command's name does not hide it. An `attached`
   * option (a `choice-bool`, such as `--json[=<format>]`) takes its value only after `=` (`--json=minify`): its values
   * complete there, and the word after it is never its value.
   */
  values: { top: string; name: string; spec: ValueSpec; attached?: true }[];
}

const takesValue = (info: FlagInfo): boolean => info.kind === 'string' || info.kind === 'choice' || info.kind === 'int' || info.kind === 'choice-bool';

/** Every name an option is written with, as typed: `-h`, `--help`, and `--no-name` for an optional-bool. */
function optionNames(name: string, info: FlagInfo): string[] {
  if (name.length === 1) return [`-${name}`];
  return info.kind === 'optional-bool' ? [`--${name}`, `--no-${name}`] : [`--${name}`];
}

function valueSpec(info: FlagInfo | ArgInfo, commandNames: readonly string[]): ValueSpec {
  const complete = info.complete === undefined ? [] : typeof info.complete === 'string' ? [info.complete] : [...info.complete];
  const values = [...(info.kind === 'choice' || info.kind === 'choice-bool' ? (info.choices ?? []) : (info.suggestions ?? [])), ...(complete.includes('command') ? commandNames : [])];
  return { values, kinds: complete.filter((k): k is ValueSpec['kinds'][number] => k !== 'command'), separator: info.separator ?? '' };
}

function treeFlags(cmd: Command): Record<string, FlagInfo> {
  return Object.assign({}, ...Object.values(cmd.subCommands ?? {}).map(treeFlags), cmd.flags);
}

/** A command's name and aliases, each with its summary; the main command (`''`) is never named. */
function names(key: string, cmd: Command): { name: string; summary: string }[] {
  return key ? [key, ...(cmd.aliases ?? [])].map((name) => ({ name, summary: plain(cmd.summary) })) : [];
}

/**
 * The command whose arguments and options a path of selected commands takes, as `runner()` in `cli.mts` finds it:
 * the last entry when it runs, else the main command (`subCommands['']`) of the nearest entry that has one.
 */
function runnerOf(path: readonly Command[]): { command: Command; depth: number } {
  for (let depth = path.length - 1; depth >= 0; depth--) {
    const cmd = path[depth]!;
    if (cmd.run) return { command: cmd, depth };
    const main = cmd.subCommands?.[''];
    if (main?.run) return { command: main, depth };
  }
  return { command: path[path.length - 1]!, depth: path.length - 1 };
}

/**
 * The completion model of `commands` with `globalFlags`. At each command path the options offered are the ones
 * `run()` would parse there: those of the command that runs for the path, then the global options it does not
 * override. Commands and sub-commands are offered by their names and aliases, and every path through an alias gets
 * a node of its own, so the scripts follow `tg ls` like `tg locate`. Deprecated options and hidden choices are still
 * accepted but never offered.
 */
// @tg: implements:: [[cli#Shell completion]] {reviewed: "fp:1e2a8004c14a"}
export function completionModel(commands: readonly Command[], globalFlags: Record<string, FlagInfo>): CompletionModel {
  const commandNames = commands.map((c) => c.name);
  const options = (flags: Record<string, FlagInfo>): CompletionNode['options'] =>
    Object.entries(flags)
      .filter(([, info]) => !info.deprecated)
      .flatMap(([name, info]) => optionNames(name, info).map((n) => ({ name: n, description: plain(info.description) ?? '' })));
  const nodes: CompletionNode[] = [
    { key: '', subs: commands.flatMap((c) => names(c.name, c)), options: options(globalFlags), args: [], variadic: false },
  ];
  const visit = (path: Command[], words: string[]): void => {
    const leaf = path[path.length - 1]!;
    const { command: runner, depth } = runnerOf(path);
    const own = runner.flags ?? {};
    const globals = Object.fromEntries(Object.entries(globalFlags).filter(([name]) => !(name in own)));
    // Positionals after the path go to the runner after the sub-command names between it and the leaf.
    const args = (runner.args ?? []).slice(path.length - 1 - depth);
    const subs = Object.entries(leaf.subCommands ?? {}).filter(([key]) => key);
    nodes.push({
      key: words.join(' '),
      subs: subs.flatMap(([key, c]) => names(key, c)),
      options: options({ ...own, ...globals }),
      args: args.map((a) => valueSpec(a, commandNames)),
      variadic: args[args.length - 1]?.variadic === true,
    });
    for (const [key, sub] of subs) for (const { name } of names(key, sub)) visit([...path, sub], [...words, name]);
  };
  for (const c of commands) for (const { name } of names(c.name, c)) visit([c], [name]);
  const values = (top: string, flags: Record<string, FlagInfo>): CompletionModel['values'] =>
    Object.entries(flags)
      .filter(([, info]) => takesValue(info))
      .map(([name, info]) => ({ top, name: optionNames(name, info)[0]!, spec: valueSpec(info, commandNames), ...(info.kind === 'choice-bool' ? { attached: true as const } : {}) }));
  return {
    nodes,
    values: [...commands.flatMap((c) => names(c.name, c).flatMap(({ name }) => values(name, treeFlags(c)))), ...values('', globalFlags)],
  };
}

/** A value spec as one word for the scripts: `kinds|separator|values`, kinds as letters (f file, d dir, s section). */
function specWord(spec: ValueSpec): string {
  const kinds = spec.kinds.map((k) => ({ file: 'f', dir: 'd', section: 's' })[k]).join('');
  return `${kinds}|${spec.separator}|${spec.values.join(' ')}`;
}

/**
 * The spec word of an option value for the scripts: `specWord`, with `=` among the kinds when the option takes its
 * value only after `=` (`--json=minify`), so the scripts never read the next word as its value.
 */
function valueWord(v: CompletionModel['values'][number]): string {
  return `${v.attached ? '=' : ''}${specWord(v.spec)}`;
}

/** Argument specs of a node, the last starred when it repeats. */
function argWords(node: CompletionNode): string[] {
  return node.args.map((a, i) => (node.variadic && i === node.args.length - 1 ? '*' : '') + specWord(a));
}

/** POSIX single quotes, which bash and zsh share. */
const sq = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;
/** Fish single quotes: backslash and quote are escaped. */
const fq = (s: string): string => `'${s.replace(/[\\']/g, (c) => `\\${c}`)}'`;
/** PowerShell single quotes: a quote is doubled. */
const pq = (s: string): string => `'${s.replace(/['‘’‚‛]/g, (c) => c + c)}'`;
/** One line of a description, without tabs or newlines that would split a candidate. */
const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();

const header = (shell: Shell, version: string, comment = '#'): string[] => [
  `${comment} ${shell} completion for tg ${version}; generated by \`tg completion ${shell}\`.`,
  `${comment} Regenerate it after upgrading tg so new commands and options complete.`,
];

/** The completion script of `shell` for `model`. */
// @tg: implements:: [[cli#Shell completion]]
export function completionScript(shell: Shell, model: CompletionModel, version: string): string {
  switch (shell) {
    case 'bash':
      return bashScript(model, version);
    case 'zsh':
      return zshScript(model, version);
    case 'fish':
      return fishScript(model, version);
    case 'powershell':
      return powershellScript(model, version);
  }
}

function bashScript(model: CompletionModel, version: string): string {
  const cases = (rows: [string, string][]): string => rows.map(([k, v]) => `    ${k}) ${v} ;;`).join('\n');
  const list = (words: string[]): string => `__tg_r=(${words.map(sq).join(' ')})`;
  return `${[
    ...header('bash', version),
    '# Load it from ~/.bashrc with: eval "$(tg completion bash)"',
    '',
    '__tg_subs() {',
    '  case "$1" in',
    cases(model.nodes.filter((n) => n.subs.length).map((n) => [sq(n.key), list(n.subs.map((s) => s.name))])),
    '    *) __tg_r=() ;;',
    '  esac',
    '}',
    '',
    '__tg_opts() {',
    '  case "$1" in',
    cases(model.nodes.map((n) => [sq(n.key), list(n.options.map((o) => o.name))])),
    '    *) __tg_r=() ;;',
    '  esac',
    '}',
    '',
    '__tg_args() {',
    '  case "$1" in',
    cases(model.nodes.filter((n) => n.args.length).map((n) => [sq(n.key), list(argWords(n))])),
    '    *) __tg_r=() ;;',
    '  esac',
    '}',
    '',
    '# What completes the value of option $2 under command $1; fails when the option takes none.',
    '# A spec whose kinds hold = is a value written only after = (--json=minify).',
    '__tg_value() {',
    '  case "$1 $2" in',
    cases(model.values.map((v) => [v.top ? sq(`${v.top} ${v.name}`) : `*${sq(` ${v.name}`)}`, `__tg_v=${sq(valueWord(v))}`])),
    '    *) return 1 ;;',
    '  esac',
    '}',
    '',
    '# Adds the candidates of value spec $1 for the word $2 to COMPREPLY.',
    '__tg_complete_value() {',
    '  local kinds=${1%%|*} rest=${1#*|}',
    '  local sep=${rest%%|*} values=${rest#*|} cur=$2 pre="" w',
    '  if [[ -n $sep && $cur == *"$sep"* ]]; then',
    '    pre=${cur%"$sep"*}$sep',
    '    cur=${cur##*"$sep"}',
    '  fi',
    '  if [[ -n $values ]]; then',
    '    while IFS= read -r w; do [[ -n $w ]] && COMPREPLY+=("$pre$w"); done < <(compgen -W "$values" -- "$cur")',
    '  fi',
    '  if [[ $kinds == *s* ]]; then',
    '    local typed=${cur//\\\\/}',
    '    while IFS= read -r w; do',
    '      [[ -n $w && $w == "$typed"* ]] && printf -v w \'%q\' "$w" && COMPREPLY+=("$pre$w")',
    '    done < <(command tg completion sections ${__tg_dir:+"--dir=$__tg_dir"} 2>/dev/null)',
    '  fi',
    '  if [[ $kinds == *f* ]]; then',
    '    compopt -o filenames 2>/dev/null',
    '    while IFS= read -r w; do COMPREPLY+=("$w"); done < <(compgen -f -- "$cur")',
    '  elif [[ $kinds == *d* ]]; then',
    '    compopt -o filenames 2>/dev/null',
    '    while IFS= read -r w; do COMPREPLY+=("$w"); done < <(compgen -d -- "$cur")',
    '  fi',
    '}',
    '',
    '# Keeps the value $1 of --dir, as typed, for the section ids: without quotes and with ~ as the home folder.',
    '__tg_set_dir() {',
    '  __tg_dir=${1//[\\\\\\"\\\']/}',
    '  if [[ $__tg_dir == "~" || $__tg_dir == "~/"* ]]; then __tg_dir=$HOME${__tg_dir:1}; fi',
    '}',
    '',
    '_tg() {',
    '  COMPREPLY=()',
    '  local cword=$COMP_CWORD cur=${COMP_WORDS[COMP_CWORD]}',
    '  local path="" top="" nargs=0 dashdash=0 i w __tg_r __tg_v __tg_dir=""',
    '  # The words before the cursor; bash splits --name=value into --name, = and value.',
    '  for ((i = 1; i < cword; i++)); do',
    '    w=${COMP_WORDS[i]}',
    '    if ((!dashdash)); then',
    '      if [[ $w == -- ]]; then dashdash=1; continue; fi',
    '      if [[ $w == -?* ]]; then',
    '        [[ $w == --dir=* ]] && __tg_set_dir "${w#*=}"',
    '        if [[ ${COMP_WORDS[i+1]} == = ]]; then',
    '          ((i += 2))',
    '          [[ $w == --dir ]] && __tg_set_dir "${COMP_WORDS[i]}"',
    '        elif [[ $w != *=* ]] && __tg_value "$top" "$w" && [[ ${__tg_v%%|*} != *=* ]]; then',
    '          ((i++))',
    '          [[ $w == --dir ]] && __tg_set_dir "${COMP_WORDS[i]}"',
    '        fi',
    '        continue',
    '      fi',
    '    fi',
    '    if ((nargs == 0)); then',
    '      __tg_subs "$path"',
    '      local s found=0',
    '      for s in "${__tg_r[@]}"; do [[ $s == "$w" ]] && found=1 && break; done',
    '      if ((found)); then',
    '        path=${path:+$path }$w',
    '        top=${path%% *}',
    '        continue',
    '      fi',
    '    fi',
    '    ((nargs++))',
    '  done',
    '  # The value of an option: --name value, --name=value (cursor after = or on the value).',
    '  if ((!dashdash)); then',
    '    local opt="" val=""',
    '    if [[ $cur == = && ${COMP_WORDS[cword-1]} == -?* ]]; then',
    '      opt=${COMP_WORDS[cword-1]}',
    '    elif [[ ${COMP_WORDS[cword-1]} == = && ${COMP_WORDS[cword-2]} == -?* ]]; then',
    '      opt=${COMP_WORDS[cword-2]} val=$cur',
    '    elif ((cword > 1)) && [[ ${COMP_WORDS[cword-1]} == -?* && ${COMP_WORDS[cword-1]} != *=* && ${COMP_WORDS[cword-2]} != = ]]; then',
    '      __tg_value "$top" "${COMP_WORDS[cword-1]}" && [[ ${__tg_v%%|*} != *=* ]] && { __tg_complete_value "$__tg_v" "$cur"; return 0; }',
    '    fi',
    '    if [[ -n $opt ]]; then',
    '      __tg_value "$top" "$opt" && __tg_complete_value "$__tg_v" "$val"',
    '      return 0',
    '    fi',
    '    if [[ $cur == -* ]]; then',
    '      __tg_opts "$path"',
    '      # An option that takes its value only after = completes to name= when typed out in full.',
    '      if [[ $cur != *=* ]] && __tg_value "$top" "$cur" && [[ ${__tg_v%%|*} == *=* ]]; then',
    '        for w in "${__tg_r[@]}"; do',
    '          if [[ $w == "$cur" ]]; then COMPREPLY=("$cur="); compopt -o nospace 2>/dev/null; return 0; fi',
    '        done',
    '      fi',
    '      while IFS= read -r w; do [[ -n $w ]] && COMPREPLY+=("$w"); done < <(compgen -W "${__tg_r[*]}" -- "$cur")',
    '      return 0',
    '    fi',
    '  fi',
    '  if ((nargs == 0)); then',
    '    __tg_subs "$path"',
    '    while IFS= read -r w; do [[ -n $w ]] && COMPREPLY+=("$w"); done < <(compgen -W "${__tg_r[*]}" -- "$cur")',
    '  fi',
    '  __tg_args "$path"',
    '  local n=${#__tg_r[@]}',
    '  if ((n)); then',
    '    local spec=""',
    '    if ((nargs < n)); then spec=${__tg_r[nargs]}; elif [[ ${__tg_r[n-1]} == \\** ]]; then spec=${__tg_r[n-1]}; fi',
    '    [[ -n $spec ]] && __tg_complete_value "${spec#\\*}" "$cur"',
    '  fi',
    '  return 0',
    '}',
    '',
    'complete -F _tg tg',
  ].join('\n')}\n`;
}

function zshScript(model: CompletionModel, version: string): string {
  const assoc = (name: string, rows: [string, string][]): string =>
    [`typeset -gA ${name}`, `${name}=(`, ...rows.map(([k, v]) => `  ${sq(k)} ${sq(v)}`), ')'].join('\n');
  // `_describe` reads name:description; a colon in a name would need escaping, and none has one.
  const described = (rows: { name: string; text: string }[]): string => rows.map((r) => `${r.name.replace(/:/g, '\\:')}:${oneLine(r.text)}`).join('\n');
  return `${[
    '#compdef tg',
    ...header('zsh', version),
    '# Load it from ~/.zshrc (after compinit) with: source <(tg completion zsh)',
    '# or save it as _tg in a folder of $fpath.',
    '',
    assoc('_tg_subs', model.nodes.filter((n) => n.subs.length).map((n) => [n.key, described(n.subs.map((s) => ({ name: s.name, text: s.summary })))])),
    '',
    assoc('_tg_opts', model.nodes.map((n) => [n.key, described(n.options.map((o) => ({ name: o.name, text: o.description })))])),
    '',
    assoc('_tg_args', model.nodes.filter((n) => n.args.length).map((n) => [n.key, argWords(n).join('\n')])),
    '',
    '# What completes the value of an option, by "command option"; the global options under " option".',
    assoc('_tg_values', model.values.map((v) => [`${v.top} ${v.name}`, valueWord(v)])),
    '',
    '# Completes value spec $1 for the current word.',
    '__tg_complete_value() {',
    '  local spec=$1 kinds=${1%%|*} rest=${1#*|}',
    '  local sep=${rest%%|*} values=${rest#*|}',
    '  local -a vals secs',
    '  [[ -n $sep ]] && compset -P "*${sep}"',
    '  vals=(${=values})',
    '  (( ${#vals} )) && compadd -a vals',
    '  if [[ $kinds == *s* ]]; then',
    '    secs=(${(f)"$(command tg completion sections ${__tg_dir:+"--dir=$__tg_dir"} 2>/dev/null)"})',
    '    (( ${#secs} )) && compadd -a secs',
    '  fi',
    '  if [[ $kinds == *f* ]]; then',
    '    _files',
    '  elif [[ $kinds == *d* ]]; then',
    '    _files -/',
    '  fi',
    '}',
    '',
    '__tg_value() {',
    '  REPLY=${_tg_values[$1 $2]-${_tg_values[ $2]-}}',
    '  [[ -n ${_tg_values[$1 $2]+x}${_tg_values[ $2]+x} ]]',
    '}',
    '',
    '# Keeps the value $1 of --dir, as typed, for the section ids: without quotes and with ~ as the home folder.',
    '__tg_set_dir() {',
    '  __tg_dir=${(Q)1}',
    '  if [[ $__tg_dir == "~" || $__tg_dir == "~/"* ]]; then __tg_dir=$HOME${__tg_dir[2,-1]}; fi',
    '}',
    '',
    '_tg() {',
    '  local cmdpath="" top="" w cur=${words[CURRENT]} REPLY __tg_dir=""',
    '  local -i i nargs=0 dashdash=0',
    '  local -a subs opts specs',
    '  for ((i = 2; i < CURRENT; i++)); do',
    '    w=${words[i]}',
    '    if ((!dashdash)); then',
    '      if [[ $w == -- ]]; then dashdash=1; continue; fi',
    '      if [[ $w == -?* ]]; then',
    '        [[ $w == --dir=* ]] && __tg_set_dir "${w#*=}"',
    '        if [[ $w != *=* ]] && __tg_value "$top" "$w" && [[ ${REPLY%%|*} != *=* ]]; then',
    '          ((i++))',
    '          [[ $w == --dir ]] && __tg_set_dir "${words[i]}"',
    '        fi',
    '        continue',
    '      fi',
    '    fi',
    '    if ((nargs == 0)) && [[ -n ${_tg_subs[$cmdpath]-} ]]; then',
    '      subs=(${${(f)_tg_subs[$cmdpath]}%%:*})',
    '      if (( ${subs[(Ie)$w]} )); then',
    '        cmdpath=${cmdpath:+$cmdpath }$w',
    '        top=${cmdpath%% *}',
    '        continue',
    '      fi',
    '    fi',
    '    ((nargs++))',
    '  done',
    '  if ((!dashdash)); then',
    '    if [[ $cur == -?*=* ]]; then',
    '      __tg_value "$top" "${cur%%=*}" || return 1',
    '      compset -P "*="',
    '      __tg_complete_value "$REPLY"',
    '      return',
    '    fi',
    '    if ((CURRENT > 2)) && [[ ${words[CURRENT-1]} == -?* && ${words[CURRENT-1]} != *=* ]] && __tg_value "$top" "${words[CURRENT-1]}" && [[ ${REPLY%%|*} != *=* ]]; then',
    '      __tg_complete_value "$REPLY"',
    '      return',
    '    fi',
    '    if [[ $cur == -* ]]; then',
    '      opts=(${(f)_tg_opts[$cmdpath]-})',
    '      # An option that takes its value only after = completes to name= when typed out in full.',
    "      if [[ $cur != *=* ]] && (( ${${opts%%:*}[(Ie)$cur]} )) && __tg_value \"$top\" \"$cur\" && [[ ${REPLY%%|*} == *=* ]]; then",
    "        compadd -S '' -- \"$cur=\"",
    '        return',
    '      fi',
    "      _describe -t options 'option' opts",
    '      return',
    '    fi',
    '  fi',
    '  if ((nargs == 0)) && [[ -n ${_tg_subs[$cmdpath]-} ]]; then',
    '    subs=(${(f)_tg_subs[$cmdpath]})',
    "    _describe -t commands 'command' subs",
    '  fi',
    '  specs=(${(f)_tg_args[$cmdpath]-})',
    '  if (( ${#specs} )); then',
    '    local spec=""',
    '    if ((nargs < ${#specs})); then spec=${specs[nargs+1]}; elif [[ ${specs[-1]} == \\** ]]; then spec=${specs[-1]}; fi',
    '    [[ -n $spec ]] && __tg_complete_value "${spec#\\*}"',
    '  fi',
    '  return 0',
    '}',
    '',
    'if [[ $zsh_eval_context[-1] == loadautofunc ]]; then',
    '  _tg "$@"',
    'else',
    '  compdef _tg tg',
    'fi',
  ].join('\n')}\n`;
}

function fishScript(model: CompletionModel, version: string): string {
  const fishCase = (rows: [string, string][], fallback: string): string[] => [
    '    switch $argv[1]',
    ...rows.flatMap(([k, v]) => [`        case ${fq(k)}`, `            ${v}`]),
    '        case \'*\'',
    `            ${fallback}`,
    '    end',
  ];
  const lines = (rows: string[]): string => (rows.length ? `printf '%s\\n' ${rows.map(fq).join(' ')}` : 'true');
  return `${[
    ...header('fish', version),
    '# Load it with: tg completion fish | source',
    '# or save it as ~/.config/fish/completions/tg.fish',
    '',
    'function __tg_subs',
    ...fishCase(model.nodes.filter((n) => n.subs.length).map((n) => [n.key, lines(n.subs.map((s) => `${s.name}\t${oneLine(s.summary)}`))]), 'true'),
    'end',
    '',
    'function __tg_opts',
    ...fishCase(model.nodes.map((n) => [n.key, lines(n.options.map((o) => (o.description ? `${o.name}\t${oneLine(o.description)}` : o.name)))]), 'true'),
    'end',
    '',
    'function __tg_args',
    ...fishCase(model.nodes.filter((n) => n.args.length).map((n) => [n.key, lines(argWords(n))]), 'true'),
    'end',
    '',
    '# What completes the value of option $argv[2] under command $argv[1]; fails when the option takes none.',
    'function __tg_value',
    '    switch "$argv[1] $argv[2]"',
    ...model.values.flatMap((v) => [`        case ${v.top ? fq(`${v.top} ${v.name}`) : `${fq('*')}${fq(` ${v.name}`)}`}`, `            echo ${fq(valueWord(v))}`]),
    '        case \'*\'',
    '            return 1',
    '    end',
    'end',
    '',
    '# Prints the candidates of value spec $argv[1] for the word $argv[2], each prefixed with $argv[3]; the section ids',
    '# are those of the project that the option $argv[4], --dir=folder, names.',
    'function __tg_complete_value',
    '    set -l parts (string split -m 2 "|" -- $argv[1])',
    '    set -l kinds $parts[1]',
    '    set -l sep $parts[2]',
    '    set -l cur $argv[2]',
    '    set -l pre $argv[3]',
    '    if test -n "$sep"; and string match -q -- "*$sep*" $cur',
    '        set -l head (string split -r -m 1 -- $sep $cur)',
    '        set pre "$pre$head[1]$sep"',
    '        set cur $head[2]',
    '    end',
    '    for v in (string split " " -- $parts[3])',
    '        test -n "$v"; and printf "%s%s\\n" $pre $v',
    '    end',
    '    if string match -q "*s*" -- $kinds',
    '        for v in (command tg completion sections $argv[4] 2>/dev/null)',
    '            printf "%s%s\\n" $pre $v',
    '        end',
    '    end',
    '    if string match -q "*f*" -- $kinds',
    '        for v in (__fish_complete_path $cur)',
    '            printf "%s%s\\n" $pre $v',
    '        end',
    '    else if string match -q "*d*" -- $kinds',
    '        for v in (__fish_complete_directories $cur)',
    '            printf "%s%s\\n" $pre $v',
    '        end',
    '    end',
    'end',
    '',
    'function __tg_complete',
    '    set -l words (commandline -opc)',
    '    set -l cur (commandline -ct)',
    '    set -l path ""',
    '    set -l top ""',
    '    set -l nargs 0',
    '    set -l dashdash 0',
    '    set -l skip 0',
    '    set -l opt ""',
    '    set -l dir',
    '    for w in $words[2..-1]',
    '        if test $skip = 1',
    '            test "$opt" = --dir; and set dir "--dir=$w"',
    '            set skip 0',
    '            continue',
    '        end',
    '        if test $dashdash = 0',
    '            if test "$w" = --',
    '                set dashdash 1',
    '                continue',
    '            end',
    '            if string match -q -r -- "^-." $w',
    '                string match -q -- "--dir=*" $w; and set dir $w',
    '                if not string match -q -- "*=*" $w; and set -l spec (__tg_value "$top" $w); and not string match -q -r -- "^[^|]*=" $spec',
    '                    set skip 1',
    '                    set opt $w',
    '                end',
    '                continue',
    '            end',
    '        end',
    '        if test $nargs = 0; and contains -- $w (__tg_subs "$path" | string replace -r "\\t.*" "")',
    '            if test -n "$path"',
    '                set path "$path $w"',
    '            else',
    '                set path $w',
    '            end',
    '            set top (string split -m 1 " " -- $path)[1]',
    '            continue',
    '        end',
    '        set nargs (math $nargs + 1)',
    '    end',
    '    # A ~ the shell did not expand is the home folder.',
    '    test -n "$dir"; and set dir (string replace -r -- "^--dir=~(?=/|\\$)" "--dir=$HOME" $dir)',
    '    if test $dashdash = 0',
    '        if test $skip = 1',
    '            __tg_complete_value (__tg_value "$top" $words[-1]) $cur "" $dir',
    '            return',
    '        end',
    '        if string match -q -r -- "^-[^=]+=" $cur',
    '            set -l opt (string split -m 1 "=" -- $cur)',
    '            set -l spec (__tg_value "$top" $opt[1]); or return',
    '            __tg_complete_value $spec $opt[2] "$opt[1]=" $dir',
    '            return',
    '        end',
    '        if string match -q -- "-*" $cur',
    '            # An option that takes its value only after = completes to name= when typed out in full.',
    '            if not string match -q -- "*=*" $cur; and contains -- $cur (__tg_opts "$path" | string replace -r "\\t.*" ""); and set -l spec (__tg_value "$top" $cur); and string match -q -r -- "^[^|]*=" $spec',
    '                printf "%s=\\n" $cur',
    '                return',
    '            end',
    '            __tg_opts "$path"',
    '            return',
    '        end',
    '    end',
    '    if test $nargs = 0',
    '        __tg_subs "$path"',
    '    end',
    '    set -l specs (__tg_args "$path")',
    '    set -l n (count $specs)',
    '    if test $n -gt 0',
    '        set -l spec ""',
    '        if test $nargs -lt $n',
    '            set spec $specs[(math $nargs + 1)]',
    '        else if string match -q -- "\\**" $specs[-1]',
    '            set spec $specs[-1]',
    '        end',
    '        test -n "$spec"; and __tg_complete_value (string replace -r "^\\*" "" -- $spec) $cur "" $dir',
    '    end',
    'end',
    '',
    'complete -c tg -e',
    "complete -c tg -f -a '(__tg_complete)'",
  ].join('\n')}\n`;
}

function powershellScript(model: CompletionModel, version: string): string {
  // A hash literal compares keys case-insensitively and refuses keys that differ only in case, such as a command and
  // an alias `edgeTypes` and `edgetypes`, while tg matches names exactly: the tables are ordinal hashtables instead.
  const ordinal = (name: string): string => `$${name} = [System.Collections.Hashtable]::new([System.StringComparer]::Ordinal)`;
  const table = (name: string, rows: [string, string[]][]): string =>
    [ordinal(name), ...rows.map(([k, v]) => `$${name}[${pq(k)}] = @(${v.map(pq).join(', ')})`)].join('\n');
  return `${[
    ...header('powershell', version),
    '# Load it from your $PROFILE with: tg completion powershell | Out-String | Invoke-Expression',
    '',
    '& {',
    '# Names and descriptions, tab-separated.',
    table('tgSubs', model.nodes.filter((n) => n.subs.length).map((n) => [n.key, n.subs.map((s) => `${s.name}\t${oneLine(s.summary)}`)])),
    table('tgOpts', model.nodes.map((n) => [n.key, n.options.map((o) => `${o.name}\t${oneLine(o.description) || o.name}`)])),
    table('tgArgs', model.nodes.filter((n) => n.args.length).map((n) => [n.key, argWords(n)])),
    '# What completes the value of an option, by "command option"; the global options under " option".',
    [ordinal('tgValues'), ...model.values.map((v) => `$tgValues[${pq(`${v.top} ${v.name}`)}] = ${pq(valueWord(v))}`)].join('\n'),
    '',
    '$tgCompleter = {',
    '    param($wordToComplete, $commandAst, $cursorPosition)',
    '    $value = {',
    '        param($top, $name)',
    '        if ($tgValues.ContainsKey("$top $name")) { return $tgValues["$top $name"] }',
    '        if ($tgValues.ContainsKey(" $name")) { return $tgValues[" $name"] }',
    '        return $null',
    '    }',
    '    $result = {',
    '        param($text, $tip, $type)',
    "        $quoted = if ($text -match '[\\s''\"`$;,(){}@&|<>#]') { \"'\" + ($text -replace \"'\", \"''\") + \"'\" } else { $text }",
    '        [System.Management.Automation.CompletionResult]::new($quoted, $text, $type, $(if ($tip) { $tip } else { $text }))',
    '    }',
    '    $values = {',
    '        param($spec, $cur, $pre)',
    "        $parts = $spec -split '\\|', 3",
    '        $kinds = $parts[0]; $sep = $parts[1]',
    '        if ($sep -and $cur.Contains($sep)) {',
    '            $at = $cur.LastIndexOf($sep)',
    '            $pre = $pre + $cur.Substring(0, $at + 1)',
    '            $cur = $cur.Substring($at + 1)',
    '        }',
    "        $candidates = @($parts[2] -split ' ' | Where-Object { $_ })",
    "        if ($kinds.Contains('s')) { $candidates += @(& tg completion sections @dirArg 2>$null) }",
    "        if ($kinds.Contains('f') -or $kinds.Contains('d')) {",
    "            $dir = if ($cur -match '[\\\\/]') { Split-Path -Parent $cur } else { '' }",
    "            $items = if ($kinds.Contains('f')) { Get-ChildItem -Path \"$cur*\" -ErrorAction Ignore } else { Get-ChildItem -Path \"$cur*\" -Directory -ErrorAction Ignore }",
    "            $candidates += @($items | ForEach-Object { if ($dir) { Join-Path $dir $_.Name } else { $_.Name } })",
    '        }',
    '        $candidates | Where-Object { $_ -like "$cur*" } | ForEach-Object { & $result ($pre + $_) $null ParameterValue }',
    '    }',
    '',
    '    $words = @($commandAst.CommandElements | Where-Object { $_.Extent.EndOffset -lt $cursorPosition -or ($_.Extent.EndOffset -eq $cursorPosition -and -not $wordToComplete) } | ForEach-Object { $_.Extent.Text })',
    '    if ($wordToComplete -and $words.Count -gt 0 -and $words[-1] -eq $wordToComplete) { $words = @($words | Select-Object -SkipLast 1) }',
    "    $path = ''; $top = ''; $nargs = 0; $dashdash = $false; $skip = $false; $option = ''; $dirArg = @()",
    '    # --dir as typed, for the section ids: without quotes and with ~ as the home folder.',
    "    $dirOption = { param($typed) '--dir=' + ($typed.Trim('\"', \"'\") -replace '^~(?=$|[\\\\/])', $HOME) }",
    '    for ($i = 1; $i -lt $words.Count; $i++) {',
    '        $w = $words[$i]',
    "        if ($skip) { if ($option -ceq '--dir') { $dirArg = @(& $dirOption $w) }; $skip = $false; continue }",
    '        if (-not $dashdash) {',
    "            if ($w -eq '--') { $dashdash = $true; continue }",
    "            if ($w -match '^-.') {",
    "                if ($w -clike '--dir=*') { $dirArg = @(& $dirOption $w.Substring(6)) }",
    "                if ($w -notmatch '=') { $spec = & $value $top $w; if ($null -ne $spec -and $spec -notmatch '^[^|]*=') { $skip = $true; $option = $w } }",
    '                continue',
    '            }',
    '        }',
    '        if ($nargs -eq 0 -and $tgSubs.ContainsKey($path) -and ($tgSubs[$path] | ForEach-Object { ($_ -split "`t")[0] }) -contains $w) {',
    "            $path = if ($path) { \"$path $w\" } else { $w }",
    "            $top = ($path -split ' ')[0]",
    '            continue',
    '        }',
    '        $nargs++',
    '    }',
    '    if (-not $dashdash) {',
    '        if ($skip) { return & $values (& $value $top $words[-1]) $wordToComplete \'\' }',
    "        if ($wordToComplete -match '^(-[^=]+)=(.*)$') {",
    '            $spec = & $value $top $Matches[1]',
    '            if ($null -ne $spec) { & $values $spec $Matches[2] "$($Matches[1])=" }',
    '            return',
    '        }',
    "        if ($wordToComplete -like '-*') {",
    '            # An option that takes its value only after = completes to name= when typed out in full.',
    "            if ($wordToComplete -notmatch '=' -and ($tgOpts[$path] | ForEach-Object { ($_ -split \"`t\")[0] }) -contains $wordToComplete) {",
    '                $spec = & $value $top $wordToComplete',
    "                if ($null -ne $spec -and $spec -match '^[^|]*=') { return & $result \"$wordToComplete=\" $null ParameterName }",
    '            }',
    '            return $tgOpts[$path] | Where-Object { $_ -like "$wordToComplete*" } | ForEach-Object {',
    '                $name, $tip = $_ -split "`t", 2',
    '                & $result $name $tip ParameterName',
    '            }',
    '        }',
    '    }',
    '    if ($nargs -eq 0 -and $tgSubs.ContainsKey($path)) {',
    '        $tgSubs[$path] | Where-Object { $_ -like "$wordToComplete*" } | ForEach-Object {',
    '            $name, $tip = $_ -split "`t", 2',
    '            & $result $name $tip Command',
    '        }',
    '    }',
    '    if ($tgArgs.ContainsKey($path)) {',
    '        $specs = @($tgArgs[$path])',
    '        $spec = $null',
    '        if ($nargs -lt $specs.Count) { $spec = $specs[$nargs] }',
    "        elseif ($specs[-1].StartsWith('*')) { $spec = $specs[-1] }",
    "        if ($spec) { & $values $spec.TrimStart('*') $wordToComplete '' }",
    '    }',
    '}.GetNewClosure()',
    '',
    'Register-ArgumentCompleter -Native -CommandName tg -ScriptBlock $tgCompleter',
    '}',
  ].join('\n')}\n`;
}
