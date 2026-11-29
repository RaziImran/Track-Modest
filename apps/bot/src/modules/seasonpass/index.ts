// §40.2 Season Pass — module wiring: /seasonpass command + service init.
import { registerCommand } from "../../core/commandRegistry.js";
import { seasonpassCommand } from "./commands/seasonpass.js";
import { SeasonPassRepository } from "./repository.js";
import { initSeasonPassService } from "./service.js";

const seasonpassRepository = new SeasonPassRepository();

initSeasonPassService({
  getSeason: (id: string) => seasonpassRepository.getSeason(id),
  getActiveSeason: () => seasonpassRepository.getActiveSeason(),
  getProgress: (g: string, u: string, s: string) => seasonpassRepository.getProgress(g, u, s),
  upsertProgress: (p: { guildId: string; userId: string; seasonId: string; seasonXp: number; claimedTiers: number[] }) =>
    seasonpassRepository.upsertProgress(p),
  claimTier: (g: string, u: string, s: string, t: number) => seasonpassRepository.claimTier(g, u, s, t),
});

registerCommand(seasonpassCommand, import.meta.url);

export { seasonpassCommand };
export { seasonpassRepository };
export { initSeasonPassService };
export type { Season, SeasonProgress } from "./schemas.js";
