import { Command } from './command.mjs';

export class CommandRegistry {
  private commandRegistry: Command[] = [];

  /**
   * Registers one or more commands.
   * @param cmds The commands to register
   * @returns The current instance of the command registry, for chaining
   */
  register(...cmds: Command[]): this {
    for (const c of cmds) {
      if (!this.commandRegistry.some((r) => r.name === c.name)) {
        this.commandRegistry.push(c);
      }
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
}

export const globalRegistry: CommandRegistry = new CommandRegistry();

export function register(...cmds: Command[]): void {
  globalRegistry.register(...cmds);
}

export function commands(): readonly Command[] {
  return globalRegistry.commands();
}
