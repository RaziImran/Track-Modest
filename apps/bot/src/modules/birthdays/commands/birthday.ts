// §17.2 Birthdays — /birthday command (set, remove, list, config).
import {
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { recordConfigChange } from "../../settings/repository.js";
import { birthdayRepository } from "../index.js";
import { formatBirthday, validateBirthdayInput } from "../service.js";

export const birthdayCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("birthday")
      .setDescription("Manage your birthday and view upcoming birthdays.")
      .setDescriptionLocalizations(localizationsFor("birthday"))
      .addSubcommand((sub) =>
        sub
          .setName("set")
          .setDescription("Set your birthday (month and day, no year).")
          .addIntegerOption((opt) =>
            opt.setName("month").setDescription("Month (1-12)").setRequired(true).setMinValue(1).setMaxValue(12)
          )
          .addIntegerOption((opt) =>
            opt.setName("day").setDescription("Day (1-31)").setRequired(true).setMinValue(1).setMaxValue(31)
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("remove").setDescription("Remove your birthday."),
      )
      .addSubcommand((sub) =>
        sub.setName("list").setDescription("Show upcoming birthdays in this server (up to 10)."),
      )
      .addSubcommandGroup((group) =>
        group
          .setName("config")
          .setDescription("Configure birthday settings (admin).")
          .addSubcommand((sub) =>
            sub
              .setName("channel")
              .setDescription("Set the birthday announcement channel.")
              .addChannelOption((opt) =>
                opt
                  .setName("channel")
                  .setDescription("Text channel for birthday announcements")
                  .setRequired(true)
                  .addChannelTypes(ChannelType.GuildText),
              ),
          )
          .addSubcommand((sub) =>
            sub
              .setName("role")
              .setDescription("Set the birthday role (given for 24h on birthday).")
              .addRoleOption((opt) =>
                opt.setName("role").setDescription("Role to assign on birthday").setRequired(true),
              ),
          )
          .addSubcommand((sub) =>
            sub
              .setName("announce")
              .setDescription("Toggle birthday announcements.")
              .addBooleanOption((opt) =>
                opt.setName("enabled").setDescription("Enable or disable announcements").setRequired(true),
              ),
          )
          .addSubcommand((sub) =>
            sub
              .setName("coingift")
              .setDescription("Set coin gift amount for birthdays (0 to disable).")
              .addIntegerOption((opt) =>
                opt.setName("amount").setDescription("Coins to gift").setRequired(true).setMinValue(0).setMaxValue(10000),
              ),
          )
          .addSubcommand((sub) =>
            sub.setName("view").setDescription("View current birthday settings."),
          )
          .addSubcommand((sub) =>
            sub.setName("enable").setDescription("Enable the birthday system."),
          )
          .addSubcommand((sub) =>
            sub.setName("disable").setDescription("Disable the birthday system."),
          ),
      );
    return b;
  })(),
  module: "birthdays",
  staffLevel: "moderator",
  defaultMemberPermissions: PermissionFlagsBits.ManageGuild,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("birthdays:error:notInServer"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const guildId = interaction.guildId ?? "";
    const actorId = interaction.user.id;

    try {
      await executeSubcommand(interaction, guildId, actorId, t);
    } catch {
      await interaction.editReply({
        content: t("birthdays:error:failed"),
        allowedMentions: { parse: [] },
      });
    }
  },
};

async function executeSubcommand(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string
): Promise<void> {
  const subcommandGroup = interaction.options.getSubcommandGroup(false);
  const subcommand = interaction.options.getSubcommand();

  if (subcommandGroup === "config") {
    await executeConfigSubcommand(interaction, guildId, actorId, subcommand, t);
    return;
  }

  switch (subcommand) {
    case "set":
      await setBirthday(interaction, guildId, actorId, t);
      return;
    case "remove":
      await removeBirthday(interaction, guildId, actorId, t);
      return;
    case "list":
      await listBirthdays(interaction, guildId, t);
      return;
  }
}

async function setBirthday(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string
): Promise<void> {
  const month = interaction.options.getInteger("month", true);
  const day = interaction.options.getInteger("day", true);

  const validated = validateBirthdayInput({ month, day });
  if (!validated) {
    await interaction.editReply({
      content: t("birthdays:set:invalidDate"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const birthdayStr = formatBirthday(validated.month, validated.day);
  await birthdayRepository.setMemberBirthday(guildId, actorId, birthdayStr);

  await interaction.editReply({
    content: t("birthdays:set:success", { birthday: birthdayStr }),
    allowedMentions: { parse: [] },
  });
}

async function removeBirthday(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string
): Promise<void> {
  await birthdayRepository.setMemberBirthday(guildId, actorId, null);

  await interaction.editReply({
    content: t("birthdays:remove:success"),
    allowedMentions: { parse: [] },
  });
}

async function listBirthdays(
  interaction: any,
  guildId: string,
  t: (key: string, params?: Record<string, unknown>) => string
): Promise<void> {
  const members = await birthdayRepository.getMembersWithBirthdays(guildId);
  if (members.length === 0) {
    await interaction.editReply({
      content: t("birthdays:list:empty"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const { getUpcomingBirthdays } = await import("../service.js");
  const upcoming = getUpcomingBirthdays(members, 10, new Date());

  if (upcoming.length === 0) {
    await interaction.editReply({
      content: t("birthdays:list:empty"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const guild = interaction.guild;
  const lines = upcoming.map((entry, index) => {
    const member = guild?.members.cache.get(entry.userId);
    const name = member?.user.tag ?? `<@${entry.userId}>`;
    const daysText = entry.daysUntil === 0 ? t("birthdays:list:today") : t("birthdays:list:days", { days: entry.daysUntil });
    return `${index + 1}. ${name} — ${daysText}`;
  });

  const embed = new EmbedBuilder()
    .setTitle(t("birthdays:list:title"))
    .setDescription(lines.join("\n"))
    .setColor(COLORS.info);

  await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}

async function executeConfigSubcommand(
  interaction: any,
  guildId: string,
  actorId: string,
  subcommand: string,
  t: (key: string, params?: Record<string, unknown>) => string
): Promise<void> {
  const settings = await birthdayRepository.getBirthdaySettings(guildId);

  switch (subcommand) {
    case "view": {
      const embed = new EmbedBuilder()
        .setTitle(t("birthdays:config:view:title"))
        .setColor(COLORS.info)
        .addFields(
          { name: t("birthdays:config:view:enabled"), value: settings.enabled ? t("common:on") : t("common:off"), inline: true },
          { name: t("birthdays:config:view:channel"), value: settings.channelId ? `<#${settings.channelId}>` : t("common:unset"), inline: true },
          { name: t("birthdays:config:view:role"), value: settings.roleId ? `<@&${settings.roleId}>` : t("common:unset"), inline: true },
          { name: t("birthdays:config:view:announce"), value: settings.announceEnabled ? t("common:on") : t("common:off"), inline: true },
          { name: t("birthdays:config:view:coingift"), value: String(settings.coinGiftAmount), inline: true },
        );
      await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
      return;
    }
    case "enable": {
      await birthdayRepository.setBirthdaySetting(guildId, "enabled", true);
      await recordConfigChange(guildId, actorId, "settings", "birthdays.enabled", settings.enabled, true);
      await interaction.editReply({ content: t("birthdays:config:enable:success"), allowedMentions: { parse: [] } });
      return;
    }
    case "disable": {
      await birthdayRepository.setBirthdaySetting(guildId, "enabled", false);
      await recordConfigChange(guildId, actorId, "settings", "birthdays.enabled", settings.enabled, false);
      await interaction.editReply({ content: t("birthdays:config:disable:success"), allowedMentions: { parse: [] } });
      return;
    }
    case "channel": {
      const channel = interaction.options.getChannel("channel", true);
      if (!channel || !channel.isTextBased()) {
        await interaction.editReply({
          content: t("birthdays:config:channel:invalid"),
          allowedMentions: { parse: [] },
        });
        return;
      }
      await birthdayRepository.setBirthdaySetting(guildId, "channelId", channel.id);
      await recordConfigChange(guildId, actorId, "settings", "birthdays.channelId", settings.channelId, channel.id);
      await interaction.editReply({
        content: t("birthdays:config:channel:success", { channel: `<#${channel.id}>` }),
        allowedMentions: { parse: [] },
      });
      return;
    }
    case "role": {
      const role = interaction.options.getRole("role", true);
      await birthdayRepository.setBirthdaySetting(guildId, "roleId", role.id);
      await recordConfigChange(guildId, actorId, "settings", "birthdays.roleId", settings.roleId, role.id);
      await interaction.editReply({
        content: t("birthdays:config:role:success", { role: `<@&${role.id}>` }),
        allowedMentions: { parse: [] },
      });
      return;
    }
    case "announce": {
      const enabled = interaction.options.getBoolean("enabled", true);
      await birthdayRepository.setBirthdaySetting(guildId, "announceEnabled", enabled);
      await recordConfigChange(guildId, actorId, "settings", "birthdays.announceEnabled", settings.announceEnabled, enabled);
      await interaction.editReply({
        content: t("birthdays:config:announce:success", { state: enabled ? t("common:on") : t("common:off") }),
        allowedMentions: { parse: [] },
      });
      return;
    }
    case "coingift": {
      const amount = interaction.options.getInteger("amount", true);
      await birthdayRepository.setBirthdaySetting(guildId, "coinGiftAmount", amount);
      await recordConfigChange(guildId, actorId, "settings", "birthdays.coinGiftAmount", settings.coinGiftAmount, amount);
      await interaction.editReply({
        content: t("birthdays:config:coingift:success", { amount }),
        allowedMentions: { parse: [] },
      });
      return;
    }
  }
}