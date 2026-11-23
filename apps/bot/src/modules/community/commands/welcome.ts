// §16.1 Welcome & goodbye — /welcome command (settings view/edit).
import {
  ChannelType,
  EmbedBuilder,
  SlashCommandBuilder,
} from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { recordConfigChange } from "../../settings/repository.js";
import {
  communityRepository,
  type WelcomeSettings,
} from "../index.js";

const TOGGLE_SETTINGS: Record<string, keyof WelcomeSettings> = {
  enabled: "enabled",
  imageCard: "imageCard",
  dm: "dm",
  waitForVerification: "waitForVerification",
};

export const welcomeCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("welcome")
      .setDescription(
        "Configure welcome messages, image cards, and goodbye messages.",
      )
      .setDescriptionLocalizations(localizationsFor("welcome"))
      .addSubcommand((sub) =>
        sub
          .setName("view")
          .setDescription("View the current welcome and goodbye settings."),
      )
      .addSubcommand((sub) =>
        sub
          .setName("setchannel")
          .setDescription("Set the welcome or goodbye channel.")
          .addStringOption((opt) =>
            opt
              .setName("type")
              .setDescription("welcome or goodbye")
              .addChoices(
                { name: "Welcome", value: "welcome" },
                { name: "Goodbye", value: "goodbye" },
              )
              .setRequired(true),
          )
          .addChannelOption((opt) =>
            opt
              .setName("channel")
              .setDescription("Text channel to post in")
              .setRequired(true)
              .addChannelTypes(ChannelType.GuildText),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("setmessage")
          .setDescription("Set the welcome or goodbye message template.")
          .addStringOption((opt) =>
            opt
              .setName("type")
              .setDescription("welcome or goodbye")
              .addChoices(
                { name: "Welcome", value: "welcome" },
                { name: "Goodbye", value: "goodbye" },
              )
              .setRequired(true),
          )
          .addStringOption((opt) =>
            opt
              .setName("message")
              .setDescription(
                "Template with {user}, {username}, {server}, {memberCount}, {memberCountOrdinal}, {accountAge}, {rulesChannel}, {inviter}",
              )
              .setRequired(true)
              .setMaxLength(1024),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("toggle")
          .setDescription("Toggle a welcome setting on or off.")
          .addStringOption((opt) =>
            opt
              .setName("setting")
              .setDescription("Which setting to toggle")
              .addChoices(
                { name: "Welcome module", value: "enabled" },
                { name: "Image card", value: "imageCard" },
                { name: "DM welcome", value: "dm" },
                { name: "Wait for verification", value: "waitForVerification" },
              )
              .setRequired(true),
          )
          .addBooleanOption((opt) =>
            opt.setName("enabled").setDescription("On or off").setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("setbackground")
          .setDescription("Set the welcome background (preset key or image URL).")
          .addStringOption((opt) =>
            opt
              .setName("background")
              .setDescription("Preset key or image URL")
              .setRequired(true)
              .setMinLength(1)
              .setMaxLength(500),
          ),
      );
    return b;
  })(),
  module: "community",
  staffLevel: "moderator",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("community:welcome:error:notInServer"),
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
        content: t("community:welcome:error:failed"),
        allowedMentions: { parse: [] },
      });
    }
  },
};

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
    case "setchannel":
      await setChannel(interaction, guildId, actorId, t);
      return;
    case "setmessage":
      await setMessage(interaction, guildId, actorId, t);
      return;
    case "toggle":
      await toggle(interaction, guildId, actorId, t);
      return;
    case "setbackground":
      await setBackground(interaction, guildId, actorId, t);
      return;
  }
}

async function showView(
  interaction: any,
  guildId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const [welcome, goodbye] = await Promise.all([
    communityRepository.getWelcomeSettings(guildId),
    communityRepository.getGoodbyeSettings(guildId),
  ]);

  const embed = new EmbedBuilder()
    .setTitle(t("community:welcome:view:title"))
    .setDescription(t("community:welcome:view:description"))
    .setColor(COLORS.info)
    .addFields(
      {
        name: t("community:welcome:view:enabled"),
        value: welcome.enabled ? t("community:welcome:view:on") : t("community:welcome:view:off"),
        inline: true,
      },
      {
        name: t("community:welcome:view:channel"),
        value: welcome.channelId ? `<#${welcome.channelId}>` : t("community:welcome:view:unset"),
        inline: true,
      },
      {
        name: t("community:welcome:view:imageCard"),
        value: welcome.imageCard ? t("community:welcome:view:on") : t("community:welcome:view:off"),
        inline: true,
      },
      {
        name: t("community:welcome:view:dm"),
        value: welcome.dm ? t("community:welcome:view:on") : t("community:welcome:view:off"),
        inline: true,
      },
      {
        name: t("community:welcome:view:waitForVerification"),
        value: welcome.waitForVerification ? t("community:welcome:view:on") : t("community:welcome:view:off"),
        inline: true,
      },
      {
        name: t("community:welcome:view:background"),
        value: welcome.background ?? t("community:welcome:view:unset"),
        inline: true,
      },
      {
        name: t("community:welcome:view:goodbyeChannel"),
        value: goodbye.channelId ? `<#${goodbye.channelId}>` : t("community:welcome:view:unset"),
        inline: true,
      },
    );

  if (welcome.message) {
    embed.addFields({
      name: t("community:welcome:view:message"),
      value: welcome.message,
      inline: false,
    });
  }
  if (goodbye.message) {
    embed.addFields({
      name: t("community:welcome:view:goodbyeMessage"),
      value: goodbye.message,
      inline: false,
    });
  }

  await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}

async function setChannel(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const type = interaction.options.getString("type", true);
  const channel = interaction.options.getChannel("channel", true);
  if (!channel || !channel.isTextBased()) {
    await interaction.editReply({
      content: t("community:welcome:error:notATextChannel"),
      allowedMentions: { parse: [] },
    });
    return;
  }
  const kind = type === "goodbye" ? "goodbye" : "welcome";
  const path = `${kind}.channelId`;
  const old = await oldChannelValue(kind, guildId);
  if (kind === "goodbye") {
    await communityRepository.setGoodbyeSetting(guildId, "channelId", channel.id);
  } else {
    await communityRepository.setWelcomeSetting(guildId, "channelId", channel.id);
  }
  await recordConfigChange(guildId, actorId, "settings", path, old, channel.id);
  await interaction.editReply({
    content: t("community:welcome:updated:channel", { channel: `<#${channel.id}>` }),
    allowedMentions: { parse: [] },
  });
}

async function setMessage(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const type = interaction.options.getString("type", true);
  const message = interaction.options.getString("message", true);
  const kind = type === "goodbye" ? "goodbye" : "welcome";
  const path = `${kind}.message`;
  const old = await oldMessageValue(kind, guildId);
  if (kind === "goodbye") {
    await communityRepository.setGoodbyeSetting(guildId, "message", message);
  } else {
    await communityRepository.setWelcomeSetting(guildId, "message", message);
  }
  await recordConfigChange(guildId, actorId, "settings", path, old, message);
  await interaction.editReply({
    content: t(`community:welcome:updated:${kind}Message`),
    allowedMentions: { parse: [] },
  });
}

async function toggle(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const setting = interaction.options.getString("setting", true);
  const enabled = interaction.options.getBoolean("enabled", true);
  const path = `welcome.${setting}`;
  const key = TOGGLE_SETTINGS[setting];
  if (!key) {
    await interaction.editReply({
      content: t("community:welcome:error:failed"),
      allowedMentions: { parse: [] },
    });
    return;
  }
  const welcome = await communityRepository.getWelcomeSettings(guildId);
  const old = welcome[key];
  await communityRepository.setWelcomeSetting(guildId, key, enabled);
  await recordConfigChange(guildId, actorId, "settings", path, old, enabled);
  const state = enabled ? t("community:welcome:view:on") : t("community:welcome:view:off");
  await interaction.editReply({
    content: t("community:welcome:updated:toggle", { setting, state }),
    allowedMentions: { parse: [] },
  });
}

async function setBackground(
  interaction: any,
  guildId: string,
  actorId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const background = interaction.options.getString("background", true);
  const path = "welcome.background";
  const welcome = await communityRepository.getWelcomeSettings(guildId);
  const old = welcome.background;
  await communityRepository.setWelcomeSetting(guildId, "background", background);
  await recordConfigChange(guildId, actorId, "settings", path, old, background);
  await interaction.editReply({
    content: t("community:welcome:updated:background", { background }),
    allowedMentions: { parse: [] },
  });
}

async function oldChannelValue(
  kind: "welcome" | "goodbye",
  guildId: string,
): Promise<string | undefined> {
  if (kind === "goodbye") {
    const settings = await communityRepository.getGoodbyeSettings(guildId);
    return settings.channelId ?? undefined;
  }
  const settings = await communityRepository.getWelcomeSettings(guildId);
  return settings.channelId ?? undefined;
}

async function oldMessageValue(
  kind: "welcome" | "goodbye",
  guildId: string,
): Promise<string | undefined> {
  if (kind === "goodbye") {
    const settings = await communityRepository.getGoodbyeSettings(guildId);
    return settings.message ?? undefined;
  }
  const settings = await communityRepository.getWelcomeSettings(guildId);
  return settings.message ?? undefined;
}
