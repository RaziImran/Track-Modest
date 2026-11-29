// §40.5 Friends, rivals, gifting — Zod validation schemas and shared types.
// Pure, no discord.js imports. Maps to the Friend / Gift Prisma models.
import { z } from "zod";

export const FriendStatusSchema = z.enum(["pending", "accepted", "blocked"]);
export type FriendStatus = z.infer<typeof FriendStatusSchema>;

// Maximum number of gift actions a user can send per day (§40.5 daily limit).
export const DAILY_GIFT_LIMIT = 3;

/** A mutual friendship row within a guild. Both directions are stored. */
export interface Friend {
  guildId: string;
  userId: string;
  friendUserId: string;
  status: FriendStatus;
  createdAt: Date;
}

/** A gift sent from one user to another, claimed by the receiver. */
export interface Gift {
  id: number;
  guildId: string;
  giverId: string;
  receiverId: string;
  itemKey: string;
  quantity: number;
  claimed: boolean;
  createdAt: Date;
}

/** A single leaderboard entry. */
export interface LeaderboardEntry {
  userId: string;
  score: number;
}

/** The closest competitor above the user on a leaderboard. */
export interface Rival {
  userId: string;
  xp: number;
  xpGap: number;
}

/** Outcome of a mutating friend/gift operation. */
export interface MutationResult {
  ok: boolean;
  skipped: boolean;
  reason?: string;
}

/** Dependencies injected into FriendsService (kept pure, no discord.js). */
export interface FriendsServiceDeps {
  getFriend: (_guildId: string, _userId: string, _friendUserId: string) => Promise<Friend | null>;
  createFriend: (_friend: Friend) => Promise<void>;
  deleteFriend: (_guildId: string, _userId: string, _friendUserId: string) => Promise<boolean>;
  listFriends: (_guildId: string, _userId: string) => Promise<Friend[]>;
  createGift: (_input: {
    guildId: string;
    giverId: string;
    receiverId: string;
    itemKey: string;
    quantity: number;
  }) => Promise<Gift>;
  getGift: (_giftId: number) => Promise<Gift | null>;
  claimGift: (_giftId: number, _receiverId: string) => Promise<boolean>;
  listUnclaimedGifts: (_guildId: string, _receiverId: string) => Promise<Gift[]>;
  getMemberXp: (_guildId: string, _userId: string) => Promise<number>;
  getXpLeaderboard: (
    _guildId: string,
    _limit: number,
  ) => Promise<LeaderboardEntry[]>;
  /** Top N opted-in users by game score across servers (games only, never rep). */
  getGlobalGameLeaderboard: (
    _gameKey: string,
    _limit: number,
  ) => Promise<LeaderboardEntry[]>;
  isGlobalLeaderboardOptedIn: (_userId: string) => Promise<boolean>;
  setGlobalLeaderboardOptIn: (_userId: string, _optedIn: boolean) => Promise<void>;
  /** Gifts sent by a giver today (for the daily gift limit). */
  getDailyGiftCount: (_giverId: string, _date: string) => Promise<number>;
  incrementDailyGiftCount: (
    _giverId: string,
    _date: string,
    _amount: number,
  ) => Promise<number>;
  getInventoryQuantity: (
    _guildId: string,
    _userId: string,
    _itemKey: string,
  ) => Promise<number>;
  removeInventory: (
    _guildId: string,
    _userId: string,
    _itemKey: string,
    _quantity: number,
  ) => Promise<boolean>;
  addInventory: (
    _guildId: string,
    _userId: string,
    _itemKey: string,
    _quantity: number,
  ) => Promise<void>;
}

export interface AddFriendInput {
  guildId: string;
  userId: string;
  friendUserId: string;
}

export const AddFriendInputSchema = z.object({
  guildId: z.string().min(1),
  userId: z.string().min(1),
  friendUserId: z.string().min(1),
});
export type AddFriendInputParsed = z.infer<typeof AddFriendInputSchema>;

export interface SendGiftInput {
  guildId: string;
  giverId: string;
  receiverId: string;
  itemKey: string;
  quantity: number;
}

export const SendGiftInputSchema = z.object({
  guildId: z.string().min(1),
  giverId: z.string().min(1),
  receiverId: z.string().min(1),
  itemKey: z.string().min(1).max(100),
  quantity: z.number().int().min(1).max(999),
});
export type SendGiftInputParsed = z.infer<typeof SendGiftInputSchema>;
