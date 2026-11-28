// §18.3 Custom commands — /c name:<autocomplete> invokes a stored custom command.
// A single registered command sidesteps Discord's 100-command cap.
import { SlashCommandBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { customCommandsRepository } from "../index.js";
import {
  filterAutocomplete,
  renderResponseContent,
  type CustomCommandVars,
} from "../service.js";

export const cCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("c")
      .setDescription("Run a custom command.")
      .setDescriptionLocalizations(localizationsFor("c"));
    return b.addStringOption((opt) =>
      opt
        .setName("name")
        .setDescription("The custom command name")
        .setRequired(true)
        .setMaxLength(32)
        .setAutocomplete(true),
    );
  })(),
  module: "customcommands",
  staffLevel: "none",
  defer: false,
  autocomplete: async (ctx: unknown): Promise<void> => {
    const interaction = (ctx as { interaction: any }).interaction as any;
    const focused = interaction.options.getFocused() as { name: string; value: string | undefined };
    if (focused.name !== "name") return;
    const guildId = interaction.guildId ?? "";
    if (!guildId) {
      await interaction.respond([]);
      return;
    }
    const commands = await customCommandsRepository.listCommands(guildId);
    const names = filterAutocomplete(
      commands.map((c) => c.trigger),
      focused.value ?? "",
    );
    await interaction.respond(names.map((n) => ({ name: n, value: n })));
  },
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;

    const guild = interaction.guild;
    if (!guild) {
      await interaction.reply({
        content: t("customcommands:error:notInServer"),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }
    const guildId = interaction.guildId ?? "";
    const name = interaction.options.getString("name", true);

    const def = await customCommandsRepository.findByName(guildId, name);
    if (!def) {
      await interaction.reply({
        content: t("customcommands:c:notFound", { name }),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    // Role restriction (re-checked server-side; never trust the client).
    if (def.allowedRoles.length > 0) {
      const memberRoleIds = (interaction.member?.roles?.cache?.keys?.() ?? []) as Iterable<string>;
      const hasRole = [...memberRoleIds].some((r) => def.allowedRoles.includes(r));
      if (!hasRole) {
        await interaction.reply({
          content: t("customcommands:c:forbidden"),
          ephemeral: true,
          allowedMentions: { parse: [] },
        });
        return;
      }
    }

    const vars = buildVars(interaction, def.response.content ?? "");
    const content = renderResponseContent(def.response, vars);

    // allowedMentions parse:[] — never ping (§18.3 safety).
    await interaction.reply({
      content: content || t("customcommands:c:empty"),
      ephemeral: def.response.ephemeral === true,
      allowedMentions: { parse: [] },
    });

    await customCommandsRepository.incrementUses(guildId, def.id);
  },
};

/** Build template variables from the live interaction (glue; kept out of service). */
function buildVars(interaction: any, _template: string): CustomCommandVars {
  const user = interaction.user;
  const guild = interaction.guild;
  const channel = interaction.channel;
  return {
    user: `<@${user?.id ?? ""}>`,
    username: user?.username ?? "",
    server: guild?.name ?? "",
    memberCount: "",
    memberCountOrdinal: "",
    accountAge: "",
    rulesChannel: "",
    inviter: "",
    args: "",
    channel: channel ? `<#${channel.id}>` : "",
  };
}