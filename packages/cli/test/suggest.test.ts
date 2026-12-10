import { describe, expect, it } from 'vitest';
import { similarCommands, suggestionDistance, unknownCommandMessage } from '../src/cli/suggest.mjs';

const COMMANDS = ['check', 'context', 'cypher', 'edges', 'expand', 'help', 'ontology', 'schema', 'search', 'section', 'trace', 'validate'];

// @lat: [[tests/cli-core#Help#Similar commands]]
// @tg: verifies:: [[openspec:tg-cli#Help, version and usage errors#Similar commands]] {level: unit}
describe('similar commands', () => {
  it('weighs edits as git does: swaps free, insertions 1, substitutions 2, deletions 3', () => {
    expect(suggestionDistance('chekc', 'check')).toBe(0);
    expect(suggestionDistance('chek', 'check')).toBe(1);
    expect(suggestionDistance('chack', 'check')).toBe(2);
    expect(suggestionDistance('checkk', 'check')).toBe(3);
  });

  it('suggests the commands a word is a prefix of, else the nearest, and none too far off', () => {
    expect(similarCommands('chek', COMMANDS)).toEqual(['check']);
    expect(similarCommands('s', COMMANDS)).toEqual(['schema', 'search', 'section']);
    expect(similarCommands('ONTOLGY', COMMANDS)).toEqual(['ontology']);
    expect(similarCommands('frobnicate', COMMANDS)).toEqual([]);
    expect(similarCommands('guid', [['guide', 'guides'], 'gun'])).toEqual(['guide']);
    expect(similarCommands('ls', [['locate', 'ls'], 'list'])).toEqual(['locate']);
  });

  it('words the message like git, the suggestions under the path of the words before', () => {
    expect(unknownCommandMessage(['chek'], COMMANDS)).toBe('tg: unknown command "chek"; run tg --help\n\nThe most similar command is\n   check\n');
    expect(unknownCommandMessage(['s'], COMMANDS)).toBe(
      'tg: unknown command "s"; run tg --help\n\nThe most similar commands are\n   schema\n   search\n   section\n',
    );
    expect(unknownCommandMessage(['ontology', 'chek'], ['check'])).toBe(
      'tg: unknown command "ontology chek"; run tg --help\n\nThe most similar command is\n   ontology check\n',
    );
    expect(unknownCommandMessage(['frobnicate'], COMMANDS)).toBe('tg: unknown command "frobnicate"; run tg --help\n');
  });
});
