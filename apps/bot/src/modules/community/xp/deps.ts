// §16.4 XP & levels — shared dependency instances.
// Kept in a dedicated module to avoid a circular import between index.ts and
// the command files (commands import xpRepository; index imports the commands).
import { XpRepository } from "./repository.js";

export const xpRepository = new XpRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
});