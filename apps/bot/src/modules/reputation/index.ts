// §20 Reputation — module registration and command wiring.
import { registerCommand } from "../../core/commandRegistry.js";
import { thanksCommand } from "./commands/thanks.js";
import { solvedCommand } from "./commands/solved.js";
import { repCommand } from "./commands/rep.js";
import { leaderboardCommand } from "./commands/leaderboard.js";
import { ReputationRepository } from "./repository.js";
import { initReputationService, calculateRank, nextRankThreshold } from "./service.js";

const repo = new ReputationRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
  getUserCreatedAt: async () => null,
  getMemberJoinedAt: async () => null,
});

const reputationService = initReputationService(
  ReputationRepository.createServiceDeps(repo),
);

registerCommand(thanksCommand, import.meta.url);
registerCommand(solvedCommand, import.meta.url);
registerCommand(repCommand, import.meta.url);
registerCommand(leaderboardCommand, import.meta.url);

export { reputationService, calculateRank, nextRankThreshold };
