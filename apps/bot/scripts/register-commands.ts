import { REST } from "@discordjs/rest";
import { Routes } from "discord.js";
import { getAllCommands } from "../src/core/commandRegistry.js";

// Import all module index files to trigger registerCommand calls
import "../src/modules/moderation/index.js";
import "../src/modules/config/index.js";
import "../src/modules/logging/index.js";
import "../src/modules/hub/index.js";
import "../src/modules/antiraid/index.js";
import "../src/modules/verification/index.js";
import "../src/modules/antinuke/index.js";
import "../src/modules/compromised/index.js";
import "../src/modules/risk/index.js";
import "../src/modules/reviewqueue/index.js";
import "../src/modules/raidprediction/index.js";
import "../src/modules/shadowmode/index.js";
import "../src/modules/bannetwork/index.js";
import "../src/modules/automod/index.js";
import "../src/modules/reputation/index.js";
import "../src/modules/setup/index.js";

async function main() {
  const token = process.env.DISCORD_TOKEN;
  const clientId = process.env.DISCORD_CLIENT_ID;
  const guildId = process.env.DEV_GUILD_ID;

  if (!token || !clientId || !guildId) {
    console.error("Missing DISCORD_TOKEN, DISCORD_CLIENT_ID, or DEV_GUILD_ID");
    process.exit(1);
  }

  const commands = getAllCommands().map((entry) => entry.command.data.toJSON());

  const rest = new REST().setToken(token);

  try {
    console.log(`Registering ${commands.length} commands to guild ${guildId}...`);
    await rest.put(Routes.applicationCommands(clientId), { body: commands });
    console.log("Commands registered successfully.");
  } catch (err) {
    console.error("Failed to register commands:", err);
    process.exit(1);
  }
}

main();
