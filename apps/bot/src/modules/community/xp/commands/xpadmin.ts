// §16.4 XP & levels — /xp give|remove|reset (admin).
import { SlashCommandBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { xpRepository } from "../index.js";

export const xpadminCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("xp")
    .setDescription("Manage member XP and levels (admin).")
    .setDescriptionLocalizations(localizationsFor("xp"))
    .addSubcommand((sub) =>
      sub
        .setName("give")
        .setDescription("Give XP to a member.")
        .addUserOption((opt) =>
          opt.setName("user").setDescription("Member to give XP to").setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("amount")
            .setDescription("XP amount to give")
            .setRequired(true)
            .setMinValue(1),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Remove XP from a member.")
        .addUserOption((opt) =>
          opt.setName("user").setDescription("Member to remove XP from").setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("amount")
            .setDescription("XP amount to remove")
            .setRequired(true)
            .setMinValue(1),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("reset")
        .setDescription("Reset a member's XP and level to 0.")
        .addUserOption((opt) =>
          opt.setName("user").setDescription("Member to reset").setRequired(true),
        ),
    ),
  module: "xp",
  staffLevel: "admin",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const guildId = interaction.guildId ?? "";
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;

    if (!guildId) {
      await interaction.deferReply({ ephemeral: true });
      await ctx.error(t("community:xp:error:notInServer"));
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const subcommand = interaction.options.getSubcommand();
    const targetUser = interaction.options.getUser("user");
    if (!targetUser) {
      await interaction.editReply({
        content: t("community:xp:error:userRequired"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const targetId = targetUser.id;

    if (subcommand === "reset") {
      await xpRepository.resetXp(guildId, targetId);
      await interaction.editReply({
        content: t("community:xp:admin:reset", { user: `<@${targetId}>` }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const amount = interaction.options.getInteger("amount", true);
    const current = await xpRepository.getMemberXp(guildId, targetId);
    const newTotal =
      subcommand === "give"
        ? current.xp + amount
        : Math.max(0, current.xp - amount);
    const { level } = await xpRepository.setXp(guildId, targetId, newTotal);

    await interaction.editReply({
      content: t("community:xp:admin:updated", {
        user: `<@${targetId}>`,
        action: subcommand,
        amount,
        newTotal,
        level,
      }),
      allowedMentions: { parse: [] },
    });
  },
};
