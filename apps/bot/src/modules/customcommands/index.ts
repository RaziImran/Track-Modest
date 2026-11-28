// §18.3 Custom commands & auto-responders — module registration and Discord wiring.
// Pure logic lives in service.ts; this file holds all discord.js glue.
import { client } from "../../client.js";
import { Events, type Message } from "discord.js";
import { translate } from "@modest/i18n";
import { registerCommand } from "../../core/commandRegistry.js";
import { customCommandCommand } from "./commands/customcommand.js";
import { cCommand } from "./commands/c.js";
import { CustomCommandsRepository } from "./repository.js";
import { coerceCooldown, renderResponseContent, selectResponder, validateCommandName } from "./service.js";
import type { CustomCommandVars } from "./schemas.js";
import { formatMemberCount, formatMemberCountOrdinal } from "../community/service.js";

export const customCommandsRepository = new CustomCommandsRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
});

registerCommand(customCommandCommand, import.meta.url);
registerCommand(cCommand, import.meta.url);

const t = (key: string, params?: Record<string, unknown>): string => translate(key, params);

// §18.3 /c name autocomplete — the core router does not dispatch autocomplete,
// so this module handles it directly for its single registered command.
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isAutocomplete()) return;
  if (interaction.commandName !== "c") return;
  try {
    await cCommand.autocomplete?.({ interaction });
  } catch {
    await interaction.respond([]).catch(() => {});
  }
});

// §18.3 /customcommand create — modal submit handler.
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isModalSubmit()) return;
  if (interaction.customId !== "customcommands:create") return;

  const guild = interaction.guild;
  if (!guild) {
    await interaction.reply({
      content: t("customcommands:error:notInServer"),
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }
  const guildId = guild.id;

  const rawName = interaction.fields.getTextInputValue("name");
  const responseText = interaction.fields.getTextInputValue("response").trim();

  const validation = validateCommandName(rawName);
  if (!validation.valid) {
    await interaction.reply({
      content: t("customcommands:builder:invalidName", { reason: validation.error ?? "invalid" }),
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (responseText.length === 0) {
    await interaction.reply({
      content: t("customcommands:builder:emptyResponse"),
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  const existing = await customCommandsRepository.findByName(guildId, rawName);
  if (existing) {
    await interaction.reply({
      content: t("customcommands:builder:duplicate", { name: existing.trigger }),
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  const settings = await customCommandsRepository.getSettings(guildId);
  const created = await customCommandsRepository.create({
    guildId,
    trigger: rawName,
    kind: "command",
    matchMode: "exact",
    response: { content: responseText },
    cooldownSec: settings.defaultCooldownSec,
    createdBy: interaction.user.id,
  });

  await interaction.reply({
    content: t("customcommands:builder:created", { id: created.id, name: created.trigger }),
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
});

// §18.3 Auto-responders — match message text by matchMode, per-responder per-channel cooldown.
client.on(Events.MessageCreate, async (message: Message) => {
  if (message.author.bot) return;
  if (!message.guild) return;

  const guildId = message.guild.id;
  const responders = await customCommandsRepository.listAutoresponders(guildId).catch(() => []);
  if (responders.length === 0) return;

  const memberRoleIds = message.member
    ? ([...message.member.roles.cache.keys()] as string[])
    : [];

  const selection = selectResponder(responders, {
    content: message.content,
    memberRoleIds,
  });
  if (!selection.matched || !selection.responder) return;

  const responder = selection.responder;
  const settings = await customCommandsRepository.getSettings(guildId).catch(() => null);
  const cooldown = responder.cooldownSec ?? settings?.defaultCooldownSec ?? coerceCooldown(undefined);

  const acquired = await customCommandsRepository.tryAcquireCooldown(
    responder.id,
    message.channel.id,
    cooldown,
  );
  if (!acquired) return;

  const vars = buildMessageVars(message);
  const content = renderResponseContent(responder.response ?? { content: "" }, vars);
  if (!content) return;

  // Safety: never ping (allowedMentions parse: []).
  await message.reply({ content, allowedMentions: { parse: [] } }).catch(() => {});

  // Optional reactions (dashboard-configured).
  for (const emoji of responder.response?.reactions ?? []) {
    await message.react(emoji).catch(() => {});
  }

  await customCommandsRepository.incrementUses(guildId, responder.id).catch(() => {});
});

function buildMessageVars(message: Message): CustomCommandVars {
  const guild = message.guild;
  const memberCount = guild?.memberCount ?? 0;
  return {
    user: `<@${message.author.id}>`,
    username: message.author.username,
    server: guild?.name ?? "",
    memberCount: formatMemberCount(memberCount),
    memberCountOrdinal: formatMemberCountOrdinal(memberCount),
    accountAge: "",
    rulesChannel: "",
    inviter: "",
    args: "",
    channel: `<#${message.channel.id}>`,
  };
}

export {
  applyTemplateVars,
  filterAutocomplete,
  renderResponseContent,
  selectResponder,
  responderMatches,
  validateCommandName,
  normalizeCommandName,
  cooldownRemainingMs,
  isOnCooldown,
  coerceCooldown,
  coerceMatchMode,
  DEFAULT_COOLDOWN_SEC,
  TEMPLATE_VARIABLES,
} from "./service.js";
export type { CustomCommandDef, CustomCommandsSettings, CustomResponse } from "./schemas.js";