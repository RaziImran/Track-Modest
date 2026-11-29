// §40.3 Collections — module wiring: /collections command + cross-module badge grant API.
import { registerCommand } from "../../core/commandRegistry.js";
import { collectionsCommand } from "./commands/collections.js";
import { CollectionsRepository } from "./repository.js";
import { grantBadge as serviceGrantBadge } from "./service.js";
import type { GrantBadgeResult } from "./schemas.js";

const collectionsRepository = new CollectionsRepository();
const deps = CollectionsRepository.createServiceDeps(collectionsRepository);

registerCommand(collectionsCommand, import.meta.url);

/** Cross-module badge grant API: badges.grant(g, u, key). Idempotent. */
export async function grantBadge(
  guildId: string,
  userId: string,
  badgeKey: string,
): Promise<GrantBadgeResult> {
  return serviceGrantBadge(deps, { guildId, userId, badgeKey });
}

export { collectionsCommand };
export { collectionsRepository };
export type { BadgeRecord } from "./schemas.js";
export type { CollectionsServiceDeps, GrantBadgeInput, GrantBadgeResult } from "./schemas.js";
