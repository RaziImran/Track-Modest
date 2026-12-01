import { ShardingManager } from "discord.js";
import { loadEnv } from "@modest/shared";
import { pathToFileURL } from "node:url";

export interface ShardOptions {
  token: string;
  scriptPath: string;
  shardCountRaw?: string;
  guildsPerShard?: number;
}

export function resolveShardCount(raw: string | undefined, _guildsPerShard = 1000): number | "auto" {
  if (raw !== undefined && raw.trim() !== "") {
    const n = Number(raw);
    if (Number.isInteger(n) && n > 0) return n;
  }
  // Default: let discord.js auto-shard based on guild count (~guildsPerShard per shard).
  return "auto";
}

export function createShardingManager(options: ShardOptions): ShardingManager {
  const totalShards = resolveShardCount(options.shardCountRaw, options.guildsPerShard);
  const manager = new ShardingManager(options.scriptPath, {
    token: options.token,
    totalShards,
  });
  manager.on("shardCreate", (shard) => {
    void shard;
  });
  return manager;
}

// Bootstrap only when executed directly (not when imported by tests).
const isMain = (() => {
  try {
    return import.meta.url === pathToFileURL(process.argv[1] ?? "").href;
  } catch {
    return false;
  }
})();

if (isMain) {
  const env = loadEnv("bot");
  const manager = createShardingManager({
    token: env.DISCORD_TOKEN,
    scriptPath: "./index.js",
    shardCountRaw: process.env["SHARD_COUNT"],
  });
  void manager.spawn();
}
