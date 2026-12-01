// §24.2 Mod copilot — command registration + button handlers.

import { registerCommand } from "../../core/commandRegistry.js";
import { client } from "../../client.js";
import { Events } from "discord.js";
import { decodeId } from "../../core/componentIds.js";
import { copilotCommand } from "./commands/copilot.js";

registerCommand(copilotCommand, import.meta.url);

export { copilotCommand };

// ───────────────────────────── Draft-warning copy button ─────────────────────────────
// customId: copilot:draft-warning:copy:<targetUserId>

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const parsed = decodeId(interaction.customId);
  if (!parsed || parsed.module !== "copilot" || parsed.action !== "draft-warning") return;
  const sub = parsed.args[0];
  if (sub !== "copy") return;

  // Never trust customId args; just acknowledge the click.
  await interaction.reply({
    content: "Draft warning copied — review and send it manually.",
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
});
