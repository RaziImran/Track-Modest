// PLAT-04 Privacy (§34) — Zod validation schemas, shared types, and the pure
// persistence contract. NO discord.js imports in this file.
import { z } from "zod";

/** Scope of a /forget-me or /my-data request (always a single guild context). */
export const PrivacyScopeSchema = z.object({
  guildId: z.string().min(1),
  userId: z.string().min(1),
});
export type PrivacyScope = z.infer<typeof PrivacyScopeSchema>;

/** A single member row included in an export (rep/XP/coins reset on delete). */
export interface MemberExport {
  guildId: string;
  userId: string;
  rep: number;
  xp: number;
  level: number;
  messageCount: number;
  voiceMinutes: number;
  birthday: string | null;
  timezone: string | null;
}

/** Row counts returned after a /forget-me deletion, for the confirmation reply. */
export interface DeleteResult {
  userId: string;
  members: number;
  companionMemory: number;
  companionBond: number;
  quests: number;
  wallets: number;
  inventory: number;
  shopkeeper: number;
  sandboxPlayers: number;
  gameStats: number;
  userGlobal: number;
  /** Total rows removed across every table. */
  total: number;
}

/** Structured JSON export of everything stored for a user (§34.3). */
export interface UserDataExport {
  exportedAt: string;
  userId: string;
  userGlobal: Record<string, unknown> | null;
  members: MemberExport[];
  companionMemory: Record<string, unknown>[];
  companionBond: Record<string, unknown>[];
  quests: Record<string, unknown>[];
  wallet: Record<string, unknown>[];
  inventory: Record<string, unknown>[];
  shopkeeper: Record<string, unknown>[];
  sandboxPlayers: Record<string, unknown>[];
  gameStats: Record<string, unknown>[];
  /** Kept under legitimate-interest exception (§34.3) — shown for transparency. */
  moderationCases: Record<string, unknown>[];
  banListEntries: Record<string, unknown>[];
}

/**
 * Pure persistence contract for the privacy service. Implemented by the
 * repository with Prisma; every method is scoped by userId (and guildId where
 * the underlying model is guild-scoped). Keeping this interface free of
 * discord.js and Prisma types lets the service be unit-tested in isolation.
 */
export interface PrivacyServiceDeps {
  // ── deletes (across all guilds for the user) ──
  deleteMembers: (_userId: string) => Promise<number>;
  deleteCompanionMemory: (_userId: string) => Promise<number>;
  deleteCompanionBond: (_userId: string) => Promise<number>;
  deleteQuests: (_userId: string) => Promise<number>;
  deleteWallets: (_userId: string) => Promise<number>;
  deleteInventory: (_userId: string) => Promise<number>;
  deleteShopkeeper: (_userId: string) => Promise<number>;
  deleteSandboxPlayers: (_userId: string) => Promise<number>;
  deleteGameStats: (_userId: string) => Promise<number>;
  deleteUserGlobal: (_userId: string) => Promise<number>;

  // ── fetches (for export) ──
  fetchUserGlobal: (_userId: string) => Promise<Record<string, unknown> | null>;
  fetchMembers: (_userId: string) => Promise<MemberExport[]>;
  fetchCompanionMemory: (_userId: string) => Promise<Record<string, unknown>[]>;
  fetchCompanionBond: (_userId: string) => Promise<Record<string, unknown>[]>;
  fetchQuests: (_userId: string) => Promise<Record<string, unknown>[]>;
  fetchWallet: (_userId: string) => Promise<Record<string, unknown>[]>;
  fetchInventory: (_userId: string) => Promise<Record<string, unknown>[]>;
  fetchShopkeeper: (_userId: string) => Promise<Record<string, unknown>[]>;
  fetchSandboxPlayers: (_userId: string) => Promise<Record<string, unknown>[]>;
  fetchGameStats: (_userId: string) => Promise<Record<string, unknown>[]>;
  fetchModerationCases: (_userId: string) => Promise<Record<string, unknown>[]>;
  fetchBanListEntries: (_userId: string) => Promise<Record<string, unknown>[]>;

  // ── rate-limit state for /my-data (1 per 7 days) ──
  getLastExportAt: (_userId: string) => Promise<Date | null>;
  setLastExportAt: (_userId: string, _at: Date) => Promise<void>;
}

/** A fresh, empty delete result for a user. */
export function emptyDeleteResult(userId: string): DeleteResult {
  return {
    userId,
    members: 0,
    companionMemory: 0,
    companionBond: 0,
    quests: 0,
    wallets: 0,
    inventory: 0,
    shopkeeper: 0,
    sandboxPlayers: 0,
    gameStats: 0,
    userGlobal: 0,
    total: 0,
  };
}