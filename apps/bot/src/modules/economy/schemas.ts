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
