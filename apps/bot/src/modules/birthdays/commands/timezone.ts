// §17.2 Birthdays — /timezone command (set, remove, view).
import {
  EmbedBuilder,
  SlashCommandBuilder,
} from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { birthdayRepository } from "../index.js";
import { validateTimezone, filterTimezones } from "../service.js";

export const timezoneCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("timezone")
      .setDescription("Manage your timezone for birthday announcements.")
      .setDescriptionLocalizations(localizationsFor("timezone"))
      .addSubcommand((sub) =>
        sub
          .setName("set")
          .setDescription("Set your timezone (IANA format, e.g., America/New_York).")
          .addStringOption((opt) =>
            opt
              .setName("timezone")
              .setDescription("IANA timezone (e.g., America/New_York, Europe/London, UTC)")
              .setRequired(true)
              .setAutocomplete(true),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("remove").setDescription("Remove your timezone (defaults to server timezone)."),
      )
      .addSubcommand((sub) =>
        sub.setName("view").setDescription("View your current timezone."),
      );
    return b;
  })(),
  module: "birthdays",
  staffLevel: "none",
  defer: "ephemeral",
  autocomplete: async (interaction: any) => {
    const focused = interaction.options.getFocused();
    const choices = filterTimezones(focused).map((tz) => ({ name: tz, value: tz }));
    await interaction.respond(choices);
  },
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("birthdays:timezone:error:notInServer"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const guildId = interaction.guildId ?? "";
    const actorId = interaction.user.id;
    const subcommand = interaction.options.getSubcommand();

    try {
      switch (subcommand) {
        case "set":
          await setTimezone(interaction, guildId, actorId, t);
          return;
        case "remove":
          await removeTimezone(interaction, guildId, actorId, t);
          return;
        case "view":
          await viewTimezone(interaction, guildId, actorId, t);
          return;
      }
    } catch {
      await interaction.editReply({
        content: t("birthdays:timezone:error:failed"),
        allowedMentions: { parse: [] },
      });
    }
  },
};

async function setTimezone(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string
): Promise<void> {
  const timezone = interaction.options.getString("timezone", true);

  if (!validateTimezone(timezone)) {
    await interaction.editReply({
      content: t("birthdays:timezone:set:invalid", { timezone }),
      allowedMentions: { parse: [] },
    });
    return;
  }

  await birthdayRepository.setMemberTimezone(guildId, actorId, timezone);

  await interaction.editReply({
    content: t("birthdays:timezone:set:success", { timezone }),
    allowedMentions: { parse: [] },
  });
}

async function removeTimezone(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string
): Promise<void> {
  await birthdayRepository.setMemberTimezone(guildId, actorId, null);

  await interaction.editReply({
    content: t("birthdays:timezone:remove:success"),
    allowedMentions: { parse: [] },
  });
}

async function viewTimezone(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string
): Promise<void> {
  // We need to fetch the member's timezone from the database
  // The repository doesn't have a direct getter, so we'll use the existing method
  const { prisma } = await import("@modest/db");
  const member = await prisma.member.findUnique({
    where: { guildId_userId: { guildId, userId: actorId } },
    select: { timezone: true },
  });

  const timezone = member?.timezone ?? null;

  const embed = new EmbedBuilder()
    .setTitle(t("birthdays:timezone:view:title"))
    .setColor(COLORS.info)
    .addFields({
      name: t("birthdays:timezone:view:current"),
      value: timezone ?? t("birthdays:timezone:view:unset"),
      inline: false,
    });

  await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}