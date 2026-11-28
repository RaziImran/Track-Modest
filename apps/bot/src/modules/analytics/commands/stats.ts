// §19.4 /stats server command.
import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { localizationsFor } from "@modest/i18n";

export const statsCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("stats")
      .setDescription("Server analytics")
      .setDescriptionLocalizations(localizationsFor("stats"))
      .setDefaultMemberPermissions(0n);
    return b.addSubcommand((sc) => sc.setName("server").setDescription("Quick server stats summary"));
  })(),
  module: "analytics",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.reply({ content: t("analytics:stats:shown"), ephemeral: true });
  },
};

export default statsCommand;
