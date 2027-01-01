import type { LatIndex, Section } from '@typedgraph/core';
import { command, commands, EXIT_ERROR, EXIT_OK, GLOBAL_FLAGS, register, SETUP_GROUP, VERSION, type Command } from '../cli.mjs';
import { completionModel, completionScript, SHELLS, type Shell } from '../cli/completion.mjs';
import { st, type StyledText } from '../cli/styling.mjs';
import { NoLatDir, Project } from '../project.mjs';

const INSTALL: Record<Shell, StyledText> = {
  bash: st`${st.cmd('eval "$(tg completion bash)"')} in ${st.loc('~/.bashrc')}`,
  zsh: st`${st.cmd('source <(tg completion zsh)')} in ${st.loc('~/.zshrc')}, after ${st.cmd('compinit')}`,
  fish: st`${st.cmd('tg completion fish > ~/.config/fish/completions/tg.fish')}`,
  powershell: st`${st.cmd('tg completion powershell | Out-String | Invoke-Expression')} in ${st.loc('$PROFILE')}`,
};

const shellCommand = (shell: Shell): Command =>
  command({
    name: shell,
    summary: st`Print the ${shell === 'powershell' ? 'PowerShell' : shell} completion script (load it with ${INSTALL[shell]})`,
    ...(shell === 'fish' ? { description: 'Create that folder first when it is missing, and save the script again after upgrading tg.' } : {}),
    noProject: true,
    exitCodes: {
      [EXIT_OK]: 'script printed',
      [EXIT_ERROR]: 'usage error',
    },
    run(ctx) {
      ctx.out(completionScript(shell, completionModel(commands(), GLOBAL_FLAGS), ctx.version ?? VERSION));
      return EXIT_OK;
    },
  });

/**
 * The shortest id each section can be written with: the bare file name instead of the path when that is unique,
 * and without the file's title heading when that still names the section; the full id otherwise.
 */
// @tg: implements:: [[cli#Shell completion#Section ids]]
export function sectionCompletions(index: LatIndex): string[] {
  const sameAs = (s: Section, candidate: string): boolean => {
    const r = index.resolveRef(candidate);
    return !r.ambiguous && index.section(r.resolved)?.id === s.id;
  };
  return index.sections().map((s) => {
    const hash = s.id.indexOf('#');
    const file = hash === -1 ? s.id : s.id.slice(0, hash);
    const headings = hash === -1 ? [] : s.id.slice(hash + 1).split('#');
    const stem = file.slice(file.lastIndexOf('/') + 1);
    const tries = [
      ...(headings.length === 1 ? [stem] : []),
      ...(headings.length > 1 ? [[stem, ...headings.slice(1)].join('#')] : []),
      [stem, ...headings].join('#'),
    ];
    return tries.find((t) => sameAs(s, t)) ?? s.id;
  });
}

const sections = command({
  name: 'sections',
  summary: 'List the section ids of the project in their shortest unambiguous form, one per line, for completion scripts',
  exitCodes: {
    [EXIT_OK]: 'section ids printed',
    [EXIT_ERROR]: 'usage error or no project',
  },
  run(ctx) {
    let project: Project;
    try {
      project = new Project(ctx.root);
    } catch (e) {
      if (!(e instanceof NoLatDir)) throw e;
      ctx.err(`${e.message}\n`);
      return EXIT_ERROR;
    }
    const ids = [...new Set(sectionCompletions(project.index()))];
    ctx.out(ids.length ? `${ids.join('\n')}\n` : '');
    return EXIT_OK;
  },
});

// @tg: implements:: [[cli#Shell completion]] {reviewed: "fp:2a83d2e758dd"}
export const completion = command({
  name: 'completion',
  group: SETUP_GROUP,
  summary: 'Print a script for Tab completion of tg commands, options, their values and section ids (bash, zsh, fish, powershell)',
  subCommands: { ...Object.fromEntries(SHELLS.map((s) => [s, shellCommand(s)])), sections },
});

register(completion);
