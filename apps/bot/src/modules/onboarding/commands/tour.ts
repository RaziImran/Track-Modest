import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";

export const tourCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("tour")
      .setDescription("Onboarding tour")
      .setDefaultMemberPermissions(0n);
    return b
      .addSubcommand((s) => s.setName("show").setDescription("Show the onboarding tour"))
      .addSubcommand((s) => s.setName("reset").setDescription("Reset the onboarding tour"))
      .addSubcommand((s) => s.setName("skip").setDescription("Skip the onboarding tour"));
  })(),
  module: "onboarding",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.reply({ content: t("onboarding:tour:shown"), ephemeral: true });
  },
};
