// §25.3 Economy — Zod validation schemas and shared types.
import { z } from "zod";

export const BalanceSchema = z.object({
  guildId: z.string(),
  userId: z.string(),
});

export type BalanceInput = z.infer<typeof BalanceSchema>;

export const CoinsDeltaSchema = z.object({
  guildId: z.string(),
  userId: z.string(),
  delta: z.bigint(),
  reason: z.enum([
    "daily",
    "weekly",
    "work",
    "shop_sale",
    "trade",
    "admin",
    "rep_award",
    "birthday_gift",
    "level_reward",
    "voice_xp",
    "chat",
  ]),
  ref: z.string().optional(),
});

export type CoinsDeltaInput = z.infer<typeof CoinsDeltaSchema>;

export interface WalletRecord {
  guildId: string;
  userId: string;
  coins: string;
  bank: string;
  lastDaily: Date | null;
  lastWeekly: Date | null;
  lastWork: Date | null;
  dailyStreak: number;
}

export interface LedgerEntryRecord {
  id: string;
  guildId: string;
  userId: string;
  delta: string;
  balanceAfter: string;
  reason: string;
  ref: string | null;
  createdAt: Date;
}

export interface EconomyResult {
  success: boolean;
  coins?: string;
  balanceAfter?: string;
  error?: string;
}

/** Shop item configuration (stored in guild config overrides as JSON). */
export interface ShopItem {
  key: string;
  name: string;
  price: number;
  stock: number | null; // null = unlimited
  requiredLevel?: number;
  roleId?: string; // role to grant on purchase
  expiryDays?: number; // optional role expiry
  description?: string;
}

/** User inventory item (from Prisma InventoryItem model). */
export interface InventoryItemRecord {
  guildId: string;
  userId: string;
  itemKey: string;
  quantity: number;
}

/** /pay transfer result. */
export interface PayResult {
  success: boolean;
  fromCoins?: string;
  toCoins?: string;
  tax?: number;
  error?: "insufficient_balance" | "account_too_young" | "negative_rep";
}

/** Member profile for anti-abuse checks. */
export interface MemberProfile {
  userId: string;
  guildId: string;
  createdAt: Date;
  rep: number;
  messageCount: number;
}

/** Alt funneling detection result. */
export interface AltFunnelingResult {
  flagged: boolean;
  senderCount: number;
  senders: Array<{ userId: string; messageCount: number }>;
}

/** Button press rate limit check result. */
export interface ButtonRateLimitResult {
  allowed: boolean;
  currentRate: number;
  cooldownApplied: boolean;
}
