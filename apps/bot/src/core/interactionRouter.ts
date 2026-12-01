import type { ChatInputCommandInteraction, ContextMenuCommandInteraction } from "discord.js";
import { getCommand, clearCommands } from "./commandRegistry.js";
import { loadConfig } from "./middleware/loadConfig.js";
import { isModuleEnabled, moduleDisabledMessage } from "./middleware/moduleEnabled.js";
import { translate } from "@modest/i18n";
import { createConfirm } from "./confirm.js";

export interface RouterOptions {
  onError: (err: unknown, interaction: unknown) => void;
}

export function createInteractionRouter(options: RouterOptions) {
  async function handleChatInput(interaction: ChatInputCommandInteraction): Promise<void> {
    const entry = getCommand(interaction.commandName);
    if (!entry) {
      await interaction.reply({ content: "Unknown command.", ephemeral: true });
      return;
    }

    // §6.9 Module enable/disable — check before executing any command
    const guildId = interaction.guildId ?? "";
    const config = await loadConfig(guildId);
    if (!isModuleEnabled(config.modules, entry.command.module)) {
      await interaction.reply({
        content: moduleDisabledMessage(),
        ephemeral: true,
      });
      return;
    }

    try {
      await entry.command.execute({
        interaction,
        config,
        staffLevel: "none",
        t: translate,
        success: async (msg: string) => await interaction.reply({ content: msg, ephemeral: true }),
        error: async (msg: string) => await interaction.reply({ content: msg, ephemeral: true }),
        confirm: async (message: string) =>
          createConfirm(interaction as never, message, {
            onConfirm: () => {},
            onCancel: () => {},
          }),
      } as never);
    } catch (err) {
      options.onError(err, interaction);
    }
  }

  async function handleContextMenu(interaction: ContextMenuCommandInteraction): Promise<void> {
    const entry = getCommand(interaction.commandName);
    if (!entry) {
      await interaction.reply({ content: "Unknown command.", ephemeral: true });
      return;
    }

    // §6.9 Module enable/disable — check before executing any command
    const guildId = interaction.guildId ?? "";
    const config = await loadConfig(guildId);
    if (!isModuleEnabled(config.modules, entry.command.module)) {
      await interaction.reply({
        content: moduleDisabledMessage(),
        ephemeral: true,
      });
      return;
    }

    try {
      await entry.command.execute({
        interaction,
        config,
        staffLevel: "none",
        t: translate,
        success: async (msg: string) => await interaction.reply({ content: msg, ephemeral: true }),
        error: async (msg: string) => await interaction.reply({ content: msg, ephemeral: true }),
        confirm: async (message: string) =>
          createConfirm(interaction as never, message, {
            onConfirm: () => {},
            onCancel: () => {},
          }),
      } as never);
    } catch (err) {
      options.onError(err, interaction);
    }
  }

  return {
    handleChatInput,
    handleContextMenu,
    clear: () => clearCommands(),
  };
}
