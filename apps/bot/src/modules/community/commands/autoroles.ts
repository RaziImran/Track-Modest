// §16.2 Auto-roles — /autoroles command (view/set/clear/delay).
import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  EmbedBuilder,
} from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { recordConfigChange } from "../../settings/repository.js";
import { communityRepository } from "../index.js";

export const autorolesCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("autoroles")
      .setDescription("Configure roles automatically assigned to new members and bots.")
      .setDescriptionLocalizations(localizationsFor("autoroles"))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles);
    return b
      .addSubcommand((sub) =>
        sub.setName("view").setDescription("View the current auto-role settings."),
      )
      .addSubcommand((sub) =>
        sub
          .setName("onjoin")
          .setDescription("Set the roles assigned to human members on join (space-separated role mentions or ids).")
          .addStringOption((opt) =>
            opt
              .setName("roles")
              .setDescription("Space-separated role mentions or role ids")
              .setRequired(true)
              .setMaxLength(1000),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("bots")
          .setDescription("Set the roles assigned to bots that join (space-separated role mentions or ids).")
          .addStringOption((opt) =>
            opt
              .setName("roles")
              .setDescription("Space-separated role mentions or role ids")
              .setRequired(true)
              .setMaxLength(1000),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("delay")
          .setDescription("Set the delay in minutes before on-join roles are assigned (0 = immediate).")
          .addIntegerOption((opt) =>
            opt
              .setName("minutes")
              .setDescription("Delay in minutes")
              .setRequired(true)
              .setMinValue(0)
              .setMaxValue(1440),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("clear").setDescription("Clear all auto-role settings."),
      );
  })(),
  module: "community",
  staffLevel: "moderator",
  defaultMemberPermissions: PermissionFlagsBits.ManageRoles,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("community:autoroles:error:notInServer"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const guildId = interaction.guildId ?? "";
    const actorId = interaction.user.id;

    await executeSubcommand(interaction, guildId, actorId, t);
  },
};

/** Parse a string of role mentions (<@&id>) and/or raw ids into a unique id list. */
function parseRoleInput(raw: string): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const mentionRe = /<@&(\d+)>/g;
  let m: RegExpExecArray | null;
  while ((m = mentionRe.exec(raw)) !== null) {
    const id = m[1];
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  for (const token of raw.split(/\s+/)) {
    if (/^\d+$/.test(token) && !seen.has(token)) {
      seen.add(token);
      ids.push(token);
    }
  }
  return ids;
}

async function executeSubcommand(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const subcommand = interaction.options.getSubcommand();

  switch (subcommand) {
    case "view":
      await showView(interaction, guildId, t);
      return;
    case "onjoin": {
      const raw = interaction.options.getString("roles", true);
      const ids = parseRoleInput(raw);
      const old = await communityRepository.getAutoRoleSettings(guildId);
      await communityRepository.setAutoRoleField(guildId, "onJoin", ids);
      await recordConfigChange(
        guildId,
        actorId,
        "settings",
        "autoroles.onJoin",
        old.onJoin,
        ids,
      );
      await interaction.editReply({
        content: t("community:autoroles:saved:onJoin", { count: ids.length }),
        allowedMentions: { parse: [] },
      });
      return;
    }
    case "bots": {
      const raw = interaction.options.getString("roles", true);
      const ids = parseRoleInput(raw);
      const old = await communityRepository.getAutoRoleSettings(guildId);
      await communityRepository.setAutoRoleField(guildId, "bots", ids);
      await recordConfigChange(
        guildId,
        actorId,
        "settings",
        "autoroles.bots",
        old.bots,
        ids,
      );
      await interaction.editReply({
        content: t("community:autoroles:saved:bots", { count: ids.length }),
        allowedMentions: { parse: [] },
      });
      return;
    }
    case "delay": {
      const minutes = interaction.options.getInteger("minutes", true);
      const old = await communityRepository.getAutoRoleSettings(guildId);
      await communityRepository.setAutoRoleField(guildId, "delayMinutes", minutes);
      await recordConfigChange(
        guildId,
        actorId,
        "settings",
        "autoroles.delayMinutes",
        old.delayMinutes,
        minutes,
      );
      await interaction.editReply({
        content: t("community:autoroles:saved:delay", { minutes }),
        allowedMentions: { parse: [] },
      });
      return;
    }
    case "clear": {
      await communityRepository.setAutoRoleField(guildId, "onJoin", []);
      await communityRepository.setAutoRoleField(guildId, "bots", []);
      await communityRepository.setAutoRoleField(guildId, "delayMinutes", 0);
      await interaction.editReply({
        content: t("community:autoroles:cleared"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    default:
      await interaction.editReply({
        content: t("community:autoroles:error:failed"),
        allowedMentions: { parse: [] },
      });
  }
}

async function showView(
  interaction: any,
  guildId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const settings = await communityRepository.getAutoRoleSettings(guildId);

  const onJoinText =
    settings.onJoin.length > 0
      ? settings.onJoin.map((id) => `<@&${id}>`).join(", ")
      : t("community:autoroles:none");
  const botsText =
    settings.bots.length > 0
      ? settings.bots.map((id) => `<@&${id}>`).join(", ")
      : t("community:autoroles:none");

  const embed = new EmbedBuilder()
    .setTitle(t("community:autoroles:view:title"))
    .setColor(COLORS.info)
    .addFields(
      {
        name: t("community:autoroles:view:onJoin"),
        value: onJoinText,
        inline: false,
      },
      {
        name: t("community:autoroles:view:bots"),
        value: botsText,
        inline: false,
      },
      {
        name: t("community:autoroles:view:delay"),
        value: t("community:autoroles:view:delayValue", {
          minutes: settings.delayMinutes,
        }),
        inline: false,
      },
    );

  await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}