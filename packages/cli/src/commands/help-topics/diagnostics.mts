import { command } from '../../cli.mjs';
import { topicText, type Row } from '../../cli/help.mjs';
import { DIAGNOSTICS } from '../../diagnostics.mjs';

/** `tg help diagnostics`: the finding codes of every command that reports findings, each with what it means. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export const diagnosticsTopic = command({
  name: 'diagnostics',
  aliases: ['diagnostic'],
  summary: 'Finding codes of tg check, tg validate and the other checks',
  help: (fmt) =>
    topicText(
      'The codes of the findings tg reports, by command. tg validate, tg drift and tg review print the code with each finding; the other commands report it as kind in their --json output.',
      DIAGNOSTICS.map(({ title, codes }) => [title, Object.entries(codes).map(([code, meaning]): Row => ({ label: code, pieces: [['diagnosticCode', code]], description: meaning }))] as const),
      fmt,
    ),
});
