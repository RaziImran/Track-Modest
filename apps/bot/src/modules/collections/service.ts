// §40.3 Collections — pure service layer (NO discord.js imports).
import type {
  BadgeCollection,
  BadgeRecord,
  CollectionItem,
  CollectionMilestone,
  CollectionsServiceDeps,
  GameCollectionDefinition,
  GrantBadgeInput,
  GrantBadgeResult,
  ItemCollection,
} from "./schemas.js";
import { COLLECTION_MILESTONES, GAME_COLLECTIONS } from "./schemas.js";

/** Completion percentage for a collection, clamped to 0-100. */
export function getCollectionCompletion(ownedCount: number, totalCount: number): number {
  if (totalCount <= 0) return 0;
  return Math.min(100, Math.floor((ownedCount / totalCount) * 100));
}

/** Milestone rewards reached at 25/50/75/100% completion. */
export function getMilestoneRewards(completion: number): CollectionMilestone[] {
  return COLLECTION_MILESTONES.filter((m) => m.percent <= completion);
}

/** View a member's badge collection progress. */
export async function getBadgeCollection(
  deps: CollectionsServiceDeps,
  guildId: string,
  userId: string,
): Promise<BadgeCollection> {
  const badges = await deps.getBadges();
  const memberBadges = await deps.getMemberBadges(guildId, userId);
  const ownedKeys = new Set(memberBadges.map((b) => b.badgeKey));
  const ownedBadges = badges.filter((b) => ownedKeys.has(b.key));
  const completion = getCollectionCompletion(ownedBadges.length, badges.length);
  return {
    guildId,
    userId,
    totalBadges: badges.length,
    ownedBadges,
    ownedKeys: [...ownedKeys],
    ownedCount: ownedBadges.length,
    completion,
  };
}

/** Grant a badge to a member. Idempotent: re-granting an owned badge is a no-op. */
export async function grantBadge(
  deps: CollectionsServiceDeps,
  input: GrantBadgeInput,
): Promise<GrantBadgeResult> {
  const badges = await deps.getBadges();
  const badge = badges.find((b) => b.key === input.badgeKey);
  if (!badge) {
    return { granted: false, alreadyHad: false, badge: null };
  }
  const alreadyHad = await deps.hasMemberBadge(input.guildId, input.userId, input.badgeKey);
  if (alreadyHad) {
    return { granted: false, alreadyHad: true, badge };
  }
  await deps.grantMemberBadge(input.guildId, input.userId, input.badgeKey);
  return { granted: true, alreadyHad: false, badge };
}

/** View a member's item collection for a single game (fish encyclopedia, card collection, Hollowdeep bestiary). */
export async function getItemCollection(
  deps: CollectionsServiceDeps,
  guildId: string,
  userId: string,
  game: string,
): Promise<ItemCollection | null> {
  const definition = GAME_COLLECTIONS.find((g) => g.game === game);
  if (!definition) return null;
  const inventory = await deps.getInventoryItems({ guildId, userId });
  const quantityByKey = new Map(inventory.map((i) => [i.itemKey, i.quantity]));
  const items: CollectionItem[] = definition.items.map((entry) => {
    const quantity = quantityByKey.get(entry.itemKey) ?? 0;
    return { itemKey: entry.itemKey, name: entry.name, quantity, owned: quantity > 0 };
  });
  const ownedCount = items.filter((i) => i.owned).length;
  const completion = getCollectionCompletion(ownedCount, definition.items.length);
  return {
    game: definition.game,
    label: definition.label,
    items,
    total: definition.items.length,
    ownedCount,
    completion,
  };
}

/** List all registered game collection definitions. */
export function getGameCollections(): GameCollectionDefinition[] {
  return GAME_COLLECTIONS;
}

export type {
  BadgeRecord,
  BadgeCollection,
  CollectionItem,
  ItemCollection,
  GrantBadgeResult,
};
