// §26 Shopkeeper idle tycoon — /shop-game command (discord-coupled glue).
import { SlashCommandBuilder, PermissionFlagsBits } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";

export const shopkeeperCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("shop-game")
      .setDescription("Open your idle shop (buy buildings, bake, sell goods)")
      .setDescriptionLocalizations(localizationsFor("shop-game"))
      .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages);
    b.addUserOption((o) =>
      o.setName("user").setDescription("View another player's shop (read-only)").setRequired(false),
    );
    return b;
  })(),
  module: "shopkeeper" as any,
  staffLevel: "none",
  defer: "public",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    await interaction.deferReply();
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: t("shopkeeper:error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }

    const { openShop, renderReadOnly } = await import("../index.js");
    const target = interaction.options.getUser("user") ?? null;
    if (target && target.id !== interaction.user.id) {
      await renderReadOnly({ interaction, guildId: guild.id, ownerId: target.id, t });
      return;
    }
    await openShop({ interaction, guildId: guild.id, userId: interaction.user.id, t });
  },
};