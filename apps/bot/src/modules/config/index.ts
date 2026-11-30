import { registerCommand } from "../../core/commandRegistry.js";
import { strictnessCommand } from "./commands/strictness.js";
import { assistantCommand } from "./commands/assistant.js";
import { validateChanges, applyConfigChanges } from "./config-assistant.js";
import { client } from "../../client.js";
import { Events } from "discord.js";
import { decodeId } from "../../core/componentIds.js";
import { createRedis } from "@modest/shared";
import { prisma } from "@modest/db";
import { publishConfigChanged } from "@modest/config-engine";

registerCommand(strictnessCommand, import.meta.url);
registerCommand(assistantCommand, import.meta.url);

export { strictnessCommand, assistantCommand };

const assistantRedis = createRedis(process.env["REDIS_URL"] ?? "redis://localhost:6379");

// ───────────────────────────── Config assistant button handler ─────────────────────────────
// customId: config:assistant:apply:<token>  |  config:assistant:cancel:<token>

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const parsed = decodeId(interaction.customId);
  if (!parsed || parsed.module !== "config" || parsed.action !== "assistant") return;
  const sub = parsed.args[0];
  if (sub !== "apply" && sub !== "cancel") return;
  const token = parsed.args[1];
  if (!token) return;

  const guild = interaction.guild;
  if (!guild) {
    await interaction.reply({ content: "This must be used in a server.", ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  const pendingRaw = await assistantRedis.get(`assistant:pending:${token}`);
  if (!pendingRaw) {
    await interaction.update({ content: "This preview has expired. Run /assistant again.", embeds: [], components: [], allowedMentions: { parse: [] } });
    return;
  }

  let pending: { guildId: string; actorId: string; changes: unknown };
  try {
    pending = JSON.parse(pendingRaw);
  } catch {
    await interaction.update({ content: "Invalid preview state. Run /assistant again.", embeds: [], components: [], allowedMentions: { parse: [] } });
    return;
  }

  // Re-check ownership and guild — never trust the customId args.
  if (pending.actorId !== interaction.user.id || pending.guildId !== guild.id) {
    await interaction.update({ content: "This config preview belongs to another admin.", embeds: [], components: [], allowedMentions: { parse: [] } });
    return;
  }

  if (sub === "cancel") {
    await assistantRedis.del(`assistant:pending:${token}`);
    await interaction.update({ content: "Cancelled. No config changes were applied.", embeds: [], components: [], allowedMentions: { parse: [] } });
    return;
  }

  // sub === "apply": re-validate then persist (nothing is applied without this click).
  const changes = Array.isArray(pending.changes) ? pending.changes : [];
  const validation = validateChanges(changes);
  if (validation.invalid.length > 0) {
    await interaction.update({
      content: `I could not apply these parts: ${validation.invalid.map((i) => `${i.change.path} — ${i.error}`).join("; ")}`,
      embeds: [],
      components: [],
      allowedMentions: { parse: [] },
    });
    await assistantRedis.del(`assistant:pending:${token}`);
    return;
  }

  await interaction.deferUpdate();

  const result = await applyConfigChanges(validation.valid, pending.guildId, pending.actorId, prisma);

  await publishConfigChanged(assistantRedis, pending.guildId);
  await assistantRedis.del(`assistant:pending:${token}`);

  await interaction.editReply({
    embeds: [
      {
        title: "Config Assistant — Applied",
        description: `Applied ${result.applied} config change(s). Recorded in config history with source "assistant".`,
        color: 0x3ba55d,
        timestamp: new Date().toISOString(),
      },
    ],
    components: [],
    allowedMentions: { parse: [] },
  });
});
