// PLAT-04 Privacy (§34.3) — /forget-me command.
// Flow: confirm → delete user data across all guilds (keep Cases/BanListEntries)
// → DM confirmation → ephemeral reply.
import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { deleteUserData } from "../service.js";
import { PrivacyRepository } from "../repository.js";

/** Reply that works whether the interaction was deferred/replied or not. */
async function respond(
  interaction: ChatInputCommandInteraction,
  content: string,
): Promise<void> {
  const payload = { content, allowedMentions: { parse: [] } };
  try {
    await interaction.editReply(payload);
  } catch {
    await interaction.reply({ ...payload, ephemeral: true });
  }
}

export const forgetMeCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("forget-me")
      .setDescription("Permanently delete your Track Modest data across all servers")
      .setDescriptionLocalizations(localizationsFor("forget-me"))
      .setDefaultMemberPermissions(0n);
    return b;
  })(),
  module: "privacy" as never,
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: false,
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await respond(interaction, t("privacy:forget:noGuild"));
      return;
    }
    const userId = interaction.user.id;

    const confirmed = await ctx.confirm(t("privacy:forget:prompt"));
    if (!confirmed) {
      await respond(interaction, t("privacy:forget:cancelled"));
      return;
    }

    const repo = new PrivacyRepository(process.env["REDIS_URL"]);
    const deps = repo.createServiceDeps();

    try {
      const result = await deleteUserData(deps, userId);

      // DM confirmation (best-effort; user may have DMs closed).
      let dmNote: string;
      try {
        await interaction.user.send(
          t("privacy:forget:dmSuccess", { total: String(result.total) }),
        );
        dmNote = t("privacy:forget:deleted");
      } catch {
        dmNote = t("privacy:forget:dmFailed");
      }

      const summary = t("privacy:forget:deletedSummary", { total: String(result.total) });
      await respond(interaction, `${dmNote}\n${summary}`);
    } catch {
      await respond(interaction, t("privacy:forget:error"));
    }
  },
};