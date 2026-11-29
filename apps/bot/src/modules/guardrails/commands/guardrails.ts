// §40.7 Guardrails — /guardrails command (UI/glue; service stays pure).
import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import {
  getGuardrailSettings,
  setBreakReminder,
  setDropOdds,
  setLeaderboardOptOut,
  setPrivacyOptOut,
} from "../service.js";
import { guardrailsRepository, GuardrailsRepository } from "../repository.js";

const onOff = (value: boolean): string => (value ? "on" : "off");

export const guardrailsCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("guardrails")
      .setDescription("View and set your engagement safety guardrails")
      .setDefaultMemberPermissions(0n);
    return b
      .addSubcommand((sub) =>
        sub.setName("view").setDescription("View your current guardrail settings"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("dropodds")
          .setDescription("Show or hide mystery-crate drop odds in the UI")
          .addStringOption((opt) =>
            opt
              .setName("state")
              .setDescription("Whether to show drop odds")
              .setRequired(true)
              .addChoices(
                { name: "On", value: "on" },
                { name: "Off", value: "off" },
              ),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("breakreminder")
          .setDescription("Enable or disable the 2-hour playtime break reminder")
          .addStringOption((opt) =>
            opt
              .setName("state")
              .setDescription("Whether the break reminder is enabled")
              .setRequired(true)
              .addChoices(
                { name: "On", value: "on" },
                { name: "Off", value: "off" },
              ),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("leaderboards")
          .setDescription("Hide or show yourself on leaderboards")
          .addStringOption((opt) =>
            opt
              .setName("state")
              .setDescription("Whether to opt out of leaderboards")
              .setRequired(true)
              .addChoices(
                { name: "On (opted out)", value: "on" },
                { name: "Off (visible)", value: "off" },
              ),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("privacy")
          .setDescription("Opt in or out of engagement DMs and tracking")
          .addStringOption((opt) =>
            opt
              .setName("state")
              .setDescription("Whether to opt out of engagement DMs")
              .setRequired(true)
              .addChoices(
                { name: "On (opted out)", value: "on" },
                { name: "Off (opted in)", value: "off" },
              ),
          ),
      );
  })(),
  module: "guardrails",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("guardrails:noGuild"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const guildId = guild.id;
    const userId = interaction.user.id;
    const sub = interaction.options.getSubcommand();
    const deps = GuardrailsRepository.createServiceDeps(guardrailsRepository);

    if (sub === "dropodds") {
      const state = interaction.options.getString("state", true) === "on";
      await setDropOdds(deps, guildId, userId, state);
      await interaction.editReply({
        content: t("guardrails:set:dropodds", { state: onOff(state) }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === "breakreminder") {
      const state = interaction.options.getString("state", true) === "on";
      await setBreakReminder(deps, guildId, userId, state);
      await interaction.editReply({
        content: t("guardrails:set:breakreminder", { state: onOff(state) }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === "leaderboards") {
      const optOut = interaction.options.getString("state", true) === "on";
      await setLeaderboardOptOut(deps, guildId, userId, optOut);
      await interaction.editReply({
        content: t("guardrails:set:leaderboards", { state: onOff(optOut) }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === "privacy") {
      const optOut = interaction.options.getString("state", true) === "on";
      await setPrivacyOptOut(deps, guildId, userId, optOut);
      await interaction.editReply({
        content: t("guardrails:set:privacy", { state: onOff(optOut) }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    // default / view
    const settings = await getGuardrailSettings(deps, guildId, userId);
    await interaction.editReply({
      content: t("guardrails:view", {
        dropOdds: onOff(settings.showDropOdds),
        breakReminder: onOff(settings.breakReminderEnabled),
        leaderboardOptOut: onOff(settings.leaderboardOptOut),
        privacyOptOut: onOff(settings.privacyOptOut),
      }),
      allowedMentions: { parse: [] },
    });
  },
};