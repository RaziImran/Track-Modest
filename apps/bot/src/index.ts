import http from "node:http";
/* global setTimeout */
import { initSentry } from "@modest/shared";
import { registerCommand } from "./core/commandRegistry.js";
import { pingCommand } from "./commands/ping.js";
import { checkHealth, setHealthClients } from "./core/health.js";
import { metricsText } from "./core/metrics.js";
import { runGracefulShutdown } from "./core/gracefulShutdown.js";
import { client } from "./client.js";
import { logger } from "./client.js";
import { loadEnv } from "@modest/shared";
import { prisma } from "@modest/db";
import { createRedis } from "@modest/shared";

import "./modules/moderation/index.js";
import "./modules/config/index.js";
import "./modules/logging/index.js";
import "./modules/hub/index.js";
import "./modules/antiraid/index.js";
import "./modules/verification/index.js";
import "./modules/antinuke/index.js";
import "./modules/compromised/index.js";
import "./modules/risk/index.js";
import "./modules/reviewqueue/index.js";
import "./modules/raidprediction/index.js";
import "./modules/shadowmode/index.js";
import "./modules/bannetwork/index.js";
import "./modules/automod/index.js";
import "./modules/reputation/index.js";
import "./modules/community/index.js";
import "./modules/customcommands/index.js";
import "./modules/embedbuilder/index.js";
import "./modules/scheduledmessages/index.js";
import "./modules/stickymessages/index.js";
import "./modules/socialfeeds/index.js";
import "./modules/onboarding/index.js";
import "./modules/webhooks/index.js";
import "./modules/backups/index.js";
import "./modules/analytics/index.js";
import "./modules/economy/index.js";
import "./modules/friends/index.js";
import "./modules/nova/index.js";
import "./modules/copilot/index.js";
import "./modules/seasonpass/index.js";
import "./modules/collections/index.js";
import "./modules/streaks/index.js";
import "./modules/reminders/index.js";
import "./modules/guardrails/index.js";
import "./modules/privacy/index.js";
import "./modules/premium/index.js";
import "./modules/tempvoice/index.js";
import "./modules/tickets/index.js";
import "./modules/starboard/index.js";
import "./modules/birthdays/index.js";
import "./modules/trivia/index.js";
import "./modules/wordgames/index.js";
import "./modules/boardgames/index.js";
import "./modules/rps/index.js";
import "./modules/trading/index.js";
import "./modules/gathering/index.js";
import "./modules/storyadventure/index.js";
import "./modules/shopkeeper/index.js";
import "./modules/counting/index.js";
import "./modules/setup/index.js";
import "./events/messageUpdate.js";
import "./events/messageDelete.js";
import "./events/messageDeleteBulk.js";
import "./events/guildMemberAdd.js";
import "./events/guildMemberRemove.js";
import "./events/guildMemberUpdate.js";
import "./events/guildMemberRoleUpdate.js";
import "./events/guildChannelCreate.js";
import "./events/guildChannelDelete.js";
import "./events/guildChannelUpdate.js";
import "./events/guildVoiceStateUpdate.js";
import "./events/inviteCreate.js";
import "./events/inviteDelete.js";
import "./events/guildUpdate.js";
import "./events/guildEmojiUpdate.js";
import "./events/guildCreate.js";

registerCommand(pingCommand, import.meta.url);

const env = loadEnv("bot");
initSentry(env.SENTRY_DSN, {
  environment: env.NODE_ENV,
  release: process.env["npm_package_version"],
});

const redisClient = createRedis(env.REDIS_URL);
setHealthClients(redisClient);

await redisClient.connect();

let gatewayReady = false;
client.once("ready", () => {
  gatewayReady = true;
});

const server = http.createServer(async (req, res) => {
  if (req.url === "/healthz") {
    const report = await checkHealth(gatewayReady);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(report));
    return;
  }
  if (req.url === "/metrics") {
    res.setHeader("content-type", "text/plain; version=0.0.4");
    res.end(await metricsText());
    return;
  }
  res.statusCode = 404;
  res.end("not found");
});

server.listen(Number(process.env["PORT"] ?? 3000));

await client.login(env.DISCORD_TOKEN);

const shutdown = async () => {
  await runGracefulShutdown({
    stopAcceptingInteractions: () => {
      client.destroy();
    },
    finishInFlight: async () => {
      // Wait for any in-flight interactions to complete
      await new Promise((resolve) => setTimeout(resolve, 1000));
    },
    closeConnections: async () => {
      server.close();
      await redisClient.quit();
      await prisma.$disconnect();
    },
  });
  process.exit(0);
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

// Keep the bot alive if a single event handler throws; log the failure instead
// of crashing the whole process (standard production resilience for discord.js).
process.on("unhandledRejection", (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  logger.error({ event: "unhandledRejection" }, "Unhandled promise rejection", err);
});
process.on("uncaughtException", (err) => {
  logger.error({ event: "uncaughtException" }, "Uncaught exception", err);
});

export { client } from "./client.js";