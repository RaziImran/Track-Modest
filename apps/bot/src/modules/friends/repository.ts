// §40.5 Friends & gifts repository — Prisma + Redis operations.
import { prisma } from "@modest/db";
import { createRedis, type Redis } from "@modest/shared";
import type {
  Friend,
  FriendStatus,
  FriendsServiceDeps,
  Gift,
} from "./schemas.js";

export interface FriendsRepositoryDeps {
  redisUrl: string;
}

export class FriendsRepository {
  private redis: Redis;

  constructor(deps: FriendsRepositoryDeps) {
    this.redis = createRedis(deps.redisUrl);
  }

  // ───────────────────────────── Prisma: Friend ─────────────────────────────

  async getFriend(
    guildId: string,
    userId: string,
    friendUserId: string,
  ): Promise<Friend | null> {
    const row = await prisma.friend.findUnique({
      where: { guildId_userId_friendUserId: { guildId, userId, friendUserId } },
    });
    return row ? toFriend(row) : null;
  }

  async createFriend(friend: Friend): Promise<void> {
    await prisma.friend.create({
      data: {
        guildId: friend.guildId,
        userId: friend.userId,
        friendUserId: friend.friendUserId,
        status: friend.status,
      },
    });
  }

  async deleteFriend(
    guildId: string,
    userId: string,
    friendUserId: string,
  ): Promise<boolean> {
    const row = await prisma.friend.findUnique({
      where: { guildId_userId_friendUserId: { guildId, userId, friendUserId } },
    });
    if (!row) return false;
    await prisma.friend.delete({
      where: { guildId_userId_friendUserId: { guildId, userId, friendUserId } },
    });
    return true;
  }

  async listFriends(guildId: string, userId: string): Promise<Friend[]> {
    const rows = await prisma.friend.findMany({
      where: { guildId, userId, status: "accepted" },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toFriend);
  }

  // ───────────────────────────── Prisma: Gift ─────────────────────────────

  async createGift(input: {
    guildId: string;
    giverId: string;
    receiverId: string;
    itemKey: string;
    quantity: number;
  }): Promise<Gift> {
    const row = await prisma.gift.create({
      data: {
        guildId: input.guildId,
        giverId: input.giverId,
        receiverId: input.receiverId,
        itemKey: input.itemKey,
        quantity: input.quantity,
      },
    });
    return toGift(row);
  }

  async getGift(giftId: number): Promise<Gift | null> {
    const row = await prisma.gift.findUnique({ where: { id: giftId } });
    return row ? toGift(row) : null;
  }

  /** Mark a gift as claimed, only if it exists, matches the receiver, and is unclaimed. */
  async claimGift(giftId: number, receiverId: string): Promise<boolean> {
    const row = await prisma.gift.findUnique({ where: { id: giftId } });
    if (!row || row.receiverId !== receiverId || row.claimed) return false;
    await prisma.gift.update({
      where: { id: giftId },
      data: { claimed: true },
    });
    return true;
  }

  async listUnclaimedGifts(
    guildId: string,
    receiverId: string,
  ): Promise<Gift[]> {
    const rows = await prisma.gift.findMany({
      where: { guildId, receiverId, claimed: false },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toGift);
  }

  // ───────────────────────────── Redis: daily gift count ─────────────────────────────

  private giftCountKey(giverId: string, date: string): string {
    return `gift:daily:${giverId}:${date}`;
  }

  async getDailyGiftCount(giverId: string, date: string): Promise<number> {
    const raw = await this.redis.get(this.giftCountKey(giverId, date));
    return raw ? parseInt(raw, 10) : 0;
  }

  async incrementDailyGiftCount(
    giverId: string,
    date: string,
    amount: number,
  ): Promise<number> {
    const key = this.giftCountKey(giverId, date);
    const newVal = await this.redis.incrby(key, amount);
    await this.redis.expire(key, 172800); // 2 days TTL for timezone edge cases
    return newVal;
  }

  // ───────────────────────────── Service deps wiring ─────────────────────────────

  static createServiceDeps(repo: FriendsRepository): FriendsServiceDeps {
    return {
      getFriend: (g, u, f) => repo.getFriend(g, u, f),
      createFriend: (f) => repo.createFriend(f),
      deleteFriend: (g, u, f) => repo.deleteFriend(g, u, f),
      listFriends: (g, u) => repo.listFriends(g, u),
      createGift: (input) => repo.createGift(input),
      getGift: (id) => repo.getGift(id),
      claimGift: (id, r) => repo.claimGift(id, r),
      listUnclaimedGifts: (g, r) => repo.listUnclaimedGifts(g, r),
      getMemberXp: async (_g, _u) => 0,
      getXpLeaderboard: async (_g, _l) => [],
      getGlobalGameLeaderboard: async (_g, _l) => [],
      isGlobalLeaderboardOptedIn: async () => false,
      setGlobalLeaderboardOptIn: async () => undefined,
      getDailyGiftCount: (g, d) => repo.getDailyGiftCount(g, d),
      incrementDailyGiftCount: (g, d, a) => repo.incrementDailyGiftCount(g, d, a),
      getInventoryQuantity: async () => 0,
      removeInventory: async () => false,
      addInventory: async () => undefined,
    };
  }
}

function toFriend(row: {
  guildId: string;
  userId: string;
  friendUserId: string;
  status: string;
  createdAt: Date;
}): Friend {
  return {
    guildId: row.guildId,
    userId: row.userId,
    friendUserId: row.friendUserId,
    status: row.status as FriendStatus,
    createdAt: row.createdAt,
  };
}

function toGift(row: {
  id: number;
  guildId: string;
  giverId: string;
  receiverId: string;
  itemKey: string;
  quantity: number;
  claimed: boolean;
  createdAt: Date;
}): Gift {
  return {
    id: row.id,
    guildId: row.guildId,
    giverId: row.giverId,
    receiverId: row.receiverId,
    itemKey: row.itemKey,
    quantity: row.quantity,
    claimed: row.claimed,
    createdAt: row.createdAt,
  };
}
