import { Command } from './command.mjs';

export class CommandRegistry {
  private commandRegistry: Command[] = [];

  /**
   * Registers one or more commands. Registering a command again is a no-op, but another command with the name of a
   * registered one is an error, since it would be unreachable.
   * @param cmds The commands to register
   * @returns The current instance of the command registry, for chaining
   * @throws When a different command with the same name is already registered
   */
  register(...cmds: Command[]): this {
    for (const c of cmds) {
      const registered = this.commandRegistry.find((r) => r.name === c.name);
      if (registered === c) continue;
      if (registered) throw new Error(`command "${c.name}" is already registered`);
      this.commandRegistry.push(c);
    }
    return this;
  }

  /**
   * Retrieves the list of all registered commands.
   * @returns The list of registered commands
   */
  commands(): readonly Command[] {
    return this.commandRegistry;
  }

  /**
   * Finds a command by its name or one of its aliases; a name wins over another command's alias.
   * @param name The name or alias of the command to find
   * @returns The command with the specified name or alias, or undefined if not found
   */
  find(name: string | undefined | null): Command | undefined {
    if (!name) return undefined;
    return this.commandRegistry.find((r) => r.name === name) ?? this.commandRegistry.find((r) => r.aliases?.includes(name));
  }

  /**
   * The path a top-level word stands for as a global alias (`['requirements', 'drift']` for `drift`), or undefined
   * when it is none; a top-level command or alias of that name wins, and of two paths claiming one alias the first
   * declared wins (a unit test keeps them unique).
   * @param name The word typed in place of a command
   */
  globalAlias(name: string | undefined | null): string[] | undefined {
    if (!name || this.find(name)) return undefined;
    return this.globalAliasPaths().find(([alias]) => alias === name)?.[1];
  }

  /**
   * Every global alias declared in the registered command trees, with the path of names and sub-command keys it
   * stands for, in declaration order; a main command's (`subCommands['']`) stands for its parent's path.
   */
  // @tg: implements:: [[openspec:tg-cli#Sub-command dispatch]]
  globalAliasPaths(): [alias: string, path: string[]][] {
    const walk = (cmd: Command, path: string[]): [string, string[]][] => [
      ...(cmd.globalAliases ?? []).map((alias): [string, string[]] => [alias, path]),
      ...Object.entries(cmd.subCommands ?? {}).flatMap(([key, sub]) => walk(sub, key ? [...path, key] : path)),
    ];
    return this.commandRegistry.flatMap((c) => walk(c, [c.name]));
  }
}

export const globalRegistry: CommandRegistry = new CommandRegistry();

export function register(...cmds: Command[]): void {
  globalRegistry.register(...cmds);
}

export function commands(): readonly Command[] {
  return globalRegistry.commands();
}
