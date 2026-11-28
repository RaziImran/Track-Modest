// §18.3 Custom commands jobs — maintenance helpers invoked by the worker/scheduler.
// Cooldowns self-expire via Redis TTL, so no sweeper is required; this job reports
// usage stats the dashboard can surface.
import { CustomCommandsRepository } from "./repository.js";

export interface CustomCommandsStats {
  guildId: string;
  commands: number;
  autoresponders: number;
  totalUses: number;
}

/** Summarise custom-command usage for a guild. */
export async function collectCustomCommandStats(
  deps: { redisUrl: string },
  guildId: string,
): Promise<CustomCommandsStats> {
  const repo = new CustomCommandsRepository(deps);
  try {
    const all = await repo.listByGuild(guildId);
    return {
      guildId,
      commands: all.filter((c) => c.kind === "command").length,
      autoresponders: all.filter((c) => c.kind === "autoresponder").length,
      totalUses: all.reduce((sum, c) => sum + c.uses, 0),
    };
  } finally {
    await repo.disconnect();
  }
}