// §40.5 Friends, rivals, gifting — module wiring: /friend command + service init.
import { registerCommand } from "../../core/commandRegistry.js";
import { friendCommand } from "./commands/friend.js";
import { FriendsRepository } from "./repository.js";
import { initFriendsService, friendsService } from "./service.js";

const friendsRepository = new FriendsRepository({
  redisUrl: process.env["REDIS_URL"] ?? "redis://localhost:6379",
});

initFriendsService(FriendsRepository.createServiceDeps(friendsRepository));

registerCommand(friendCommand, import.meta.url);

export { friendCommand };
export { friendsRepository };
export { initFriendsService, friendsService };
export type {
  Friend,
  Gift,
  LeaderboardEntry,
  Rival,
  MutationResult,
  AddFriendInput,
  SendGiftInput,
  FriendsServiceDeps,
} from "./schemas.js";
