import { SlashCommandBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { prisma } from "@modest/db";

export const novaCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("nova")
      .setDescription("Configure Nova.")
      .setDescriptionLocalizations(localizationsFor("nova.nova"))
      .addSubcommand((s: any) => s.setName("persona").setDescription("Set Nova persona").addStringOption((o: any) => o.setName("persona").setDescription("Persona").setRequired(true).addChoices(
        { name: "Friendly guide", value: "friendly_guide" },
        { name: "Sarcastic gamer", value: "sarcastic_gamer" },
        { name: "Wise mentor", value: "wise_mentor" },
        { name: "Anime mascot", value: "anime_mascot" },
        { name: "Pirate", value: "pirate" },
        { name: "Custom", value: "custom" },
      )))
      .addSubcommand((s: any) => s.setName("channels").setDescription("Set Nova channels").addStringOption((o: any) => o.setName("channels").setDescription("Channel IDs, comma-separated").setRequired(true)));
    return b;
  })(),
  module: "nova",
  staffLevel: "admin",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: t("nova:error.notInServer") });
      return;
    }
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === "persona") {
      const persona = interaction.options.getString("persona", true);
      let custom: string | null = null;
      if (persona === "custom") {
        custom = interaction.options.getString("custom") ?? null;
      }
      await prisma.companionConfig.upsert({
        where: { guildId: guild.id },
        create: { guildId: guild.id, persona, customPersona: custom },
        update: { persona, customPersona: custom },
      });
      await interaction.editReply({ content: t("nova:persona.set", { persona }) });
      return;
    }

    if (subcommand === "channels") {
      const raw = interaction.options.getString("channels", true);
      const channels = raw.split(",").map((s: string) => s.trim()).filter((s: string) => s.length > 0);
      await prisma.companionConfig.upsert({
        where: { guildId: guild.id },
        create: { guildId: guild.id, channels },
        update: { channels },
      });
      await interaction.editReply({ content: t("nova:channels.set", { count: channels.length }) });
      return;
    }

    await interaction.editReply({ content: t("nova:error.unknownSubcommand") });
  },
};
