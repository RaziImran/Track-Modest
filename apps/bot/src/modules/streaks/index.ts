// §40.4 Streaks — module wiring: /streaks command + cross-module freeze API.
import { registerCommand } from "../../core/commandRegistry.js";
import { streaksCommand } from "./commands/streaks.js";
import { streaksRepository, StreaksRepository } from "./repository.js";
import {
  applyFreeze as serviceApplyFreeze,
  claimDailyStreak as serviceClaimDailyStreak,
  getStreakStatus as serviceGetStreakStatus,
} from "./service.js";
import type { StreakType } from "./schemas.js";

const deps = StreaksRepository.createServiceDeps(streaksRepository);

registerCommand(streaksCommand, import.meta.url);

/** Cross-module API: award an extra freeze earned in games (capped at 3). */
export async function awardFreeze(
  guildId: string,
  userId: string,
  type: StreakType = "daily",
): Promise<number> {
  return serviceApplyFreeze(deps, guildId, userId, type);
}

/** Cross-module API: claim a daily streak for a member. */
export function claimDailyStreak(guildId: string, userId: string) {
  return serviceClaimDailyStreak(deps, guildId, userId);
}

/** Cross-module API: aggregate streak status for a member. */
export function getStreakStatus(guildId: string, userId: string) {
  return serviceGetStreakStatus(deps, guildId, userId);
}

export { streaksCommand };
export { streaksRepository };
export type { StreakRecord, StreakStatus, StreakType } from "./schemas.js";