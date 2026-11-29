// §25.3-25.6 Economy — module wiring: /eco command + chat earnings + shop/pay/inventory.
import { client } from "../../client.js";
import { Events } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { ecoCommand } from "./commands/eco.js";
import { buyCommand, inventoryCommand, payCommand, shopCommand } from "./commands/shop.js";
import { economyRepository, EconomyRepository } from "./repository.js";
import { addCoins } from "./service.js";
import { xpRepository } from "../community/xp/index.js";
import { isEligibleMessage } from "../community/xp/service.js";
import { getGuildConfig } from "../settings/repository.js";

registerCommand(ecoCommand, import.meta.url);
registerCommand(shopCommand, import.meta.url);
registerCommand(buyCommand, import.meta.url);
registerCommand(payCommand, import.meta.url);
registerCommand(inventoryCommand, import.meta.url);

// ───────────────────────────── Chat earnings (§25.4) ─────────────────────────────
// Awards 1–3 coins per eligible XP message, sharing the XP cooldown.

client.on(Events.MessageCreate, async (message: any) => {
  if (message.author.bot) return;
  if (!message.guild) return;
  const guildId = message.guild.id;
  const userId = message.author.id;

  const config = await getGuildConfig(guildId);
  if (!config?.modules?.["economy"]) return;

  const remaining = await xpRepository.getXpCooldown(guildId, userId);
  if (remaining > 0) return;

  if (!isEligibleMessage(message.content, false, false)) return;

  // Award 1–3 coins
  const coins = 1 + Math.floor(Math.random() * 3);
  await addCoins(EconomyRepository.createServiceDeps(economyRepository), {
    guildId,
    userId,
    delta: BigInt(coins),
    reason: "chat",
  });

  // Share the XP cooldown
  await xpRepository.setXpCooldown(guildId, userId);
});

export { ecoCommand };
export { shopCommand };
export { buyCommand };
export { payCommand };
export { inventoryCommand };
export { economyRepository };
