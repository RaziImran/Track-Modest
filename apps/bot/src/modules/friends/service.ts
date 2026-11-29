// §40.5 Friends, rivals, gifting — pure service layer (NO discord.js imports).
import {
  type AddFriendInput,
  type Friend,
  type FriendsServiceDeps,
  type Gift,
  type LeaderboardEntry,
  type MutationResult,
  type Rival,
  type SendGiftInput,
  DAILY_GIFT_LIMIT,
} from "./schemas.js";

// Today's date in YYYY-MM-DD (UTC, simplified to guild-local for the daily limit).
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function mutation(ok: boolean, skipped: boolean, reason?: string): MutationResult {
  return { ok, skipped, reason };
}

export class FriendsService {
  constructor(public readonly _deps: FriendsServiceDeps) {}

  // ───────────────────────────── Friends ─────────────────────────────

  /** Add a mutual friendship. Fails when adding yourself or when already friends. */
  async addFriend(input: AddFriendInput): Promise<{ ok: boolean; friend?: Friend; skipped: boolean; reason?: string }> {
    const { guildId, userId, friendUserId } = input;

    if (userId === friendUserId) {
      return { ...mutation(false, true, "cannotAddSelf"), friend: undefined };
    }

    const existing = await this._deps.getFriend(guildId, userId, friendUserId);
    if (existing && existing.status === "accepted") {
      return { ...mutation(false, true, "alreadyFriends"), friend: undefined };
    }

    const now = new Date();
    const friend: Friend = {
      guildId,
      userId,
      friendUserId,
      status: "accepted",
      createdAt: now,
    };
    await this._deps.createFriend(friend);
    // Mirror the row so either side can list the friendship.
    await this._deps.createFriend({
      guildId,
      userId: friendUserId,
      friendUserId: userId,
      status: "accepted",
      createdAt: now,
    });

    return { ok: true, friend, skipped: false };
  }

  /** Remove a mutual friendship (both directions). Returns whether any row was deleted. */
  async removeFriend(
    guildId: string,
    userId: string,
    friendUserId: string,
  ): Promise<{ ok: boolean; removed: boolean }> {
    const removedA = await this._deps.deleteFriend(guildId, userId, friendUserId);
    const removedB = await this._deps.deleteFriend(guildId, friendUserId, userId);
    return { ok: true, removed: removedA || removedB };
  }

  /** List a user's accepted friends in a guild, newest first. */
  async listFriends(guildId: string, userId: string): Promise<Friend[]> {
    return this._deps.listFriends(guildId, userId);
  }

  // ───────────────────────────── Gifting ─────────────────────────────

  /** Send an item gift to a friend, subject to the daily gift limit. */
  async sendGift(input: SendGiftInput): Promise<{
    ok: boolean;
    gift?: Gift;
    skipped: boolean;
    reason?: string;
  }> {
    const { guildId, giverId, receiverId, itemKey, quantity } = input;

    if (giverId === receiverId) {
      return { ...mutation(false, true, "cannotGiftSelf"), gift: undefined };
    }

    // Only friends can exchange gifts.
    const friendship = await this._deps.getFriend(guildId, giverId, receiverId);
    if (!friendship || friendship.status !== "accepted") {
      return { ...mutation(false, true, "notFriends"), gift: undefined };
    }

    // Daily limit on gift actions per giver.
    const date = today();
    const current = await this._deps.getDailyGiftCount(giverId, date);
    if (current >= DAILY_GIFT_LIMIT) {
      return { ...mutation(false, true, "dailyGiftLimit"), gift: undefined };
    }

    // Giver must own enough of the item.
    const owned = await this._deps.getInventoryQuantity(guildId, giverId, itemKey);
    if (owned < quantity) {
      return { ...mutation(false, true, "insufficientInventory"), gift: undefined };
    }

    const gift = await this._deps.createGift({
      guildId,
      giverId,
      receiverId,
      itemKey,
      quantity,
    });

    // Consume one daily gift action and deduct the item from the giver.
    await this._deps.incrementDailyGiftCount(giverId, date, 1);
    await this._deps.removeInventory(guildId, giverId, itemKey, quantity);

    return { ok: true, gift, skipped: false };
  }

  /** Claim an unclaimed gift addressed to the receiver, adding it to their inventory. */
  async claimGift(guildId: string, giftId: number, receiverId: string): Promise<{
    ok: boolean;
    gift?: Gift;
    skipped: boolean;
    reason?: string;
  }> {
    const gift = await this._deps.getGift(giftId);
    if (!gift) {
      return { ...mutation(false, true, "giftNotFound"), gift: undefined };
    }
    if (gift.receiverId !== receiverId) {
      return { ...mutation(false, true, "giftNotForYou"), gift: undefined };
    }
    if (gift.claimed) {
      return { ...mutation(false, true, "alreadyClaimed"), gift: undefined };
    }

    const claimed = await this._deps.claimGift(giftId, receiverId);
    if (!claimed) {
      return { ...mutation(false, true, "alreadyClaimed"), gift: undefined };
    }

    await this._deps.addInventory(guildId, receiverId, gift.itemKey, gift.quantity);

    return { ok: true, gift, skipped: false };
  }

  /** List unclaimed gifts addressed to a user. */
  async listUnclaimedGifts(
    guildId: string,
    receiverId: string,
  ): Promise<Gift[]> {
    return this._deps.listUnclaimedGifts(guildId, receiverId);
  }

  // ───────────────────────────── Rivals ─────────────────────────────

  /**
   * Compute the user's closest competitor: the ranked entrant just above them
   * on the XP leaderboard, with the XP gap. Returns null when the user is top
   * or not on the leaderboard (§40.5 rivals).
   */
  async computeRival(guildId: string, userId: string): Promise<Rival | null> {
    const userXp = await this._deps.getMemberXp(guildId, userId);
    const leaderboard = await this._deps.getXpLeaderboard(guildId, 50);

    let index = -1;
    for (let i = 0; i < leaderboard.length; i++) {
      const entry = leaderboard[i];
      if (entry && entry.userId === userId) {
        index = i;
        break;
      }
    }

    // Not on the leaderboard, or already the top entrant.
    if (index <= 0) return null;

    const rival = leaderboard[index - 1];
    if (!rival) return null;
    return {
      userId: rival.userId,
      xp: rival.score,
      xpGap: rival.score - userXp,
    };
  }

  // ───────────────────────────── Cross-server global leaderboards ──────────────────

  /** Top N opted-in users by game score across servers (games only, never rep). */
  async getGlobalGameLeaderboard(
    gameKey: string,
    limit: number,
  ): Promise<LeaderboardEntry[]> {
    return this._deps.getGlobalGameLeaderboard(gameKey, limit);
  }

  async isGlobalLeaderboardOptedIn(userId: string): Promise<boolean> {
    return this._deps.isGlobalLeaderboardOptedIn(userId);
  }

  async setGlobalLeaderboardOptIn(
    userId: string,
    optedIn: boolean,
  ): Promise<void> {
    await this._deps.setGlobalLeaderboardOptIn(userId, optedIn);
  }
}

// Singleton instance for command wiring
export let friendsService: FriendsService | null = null;

export function initFriendsService(deps: FriendsServiceDeps): FriendsService {
  friendsService = new FriendsService(deps);
  return friendsService;
}
