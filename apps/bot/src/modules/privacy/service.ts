// PLAT-04 Privacy (§34) — pure service layer (NO discord.js / Prisma imports).
// Implements user rights from §34.3:
//   • deleteUserData  → /forget-me: erase a user's data across all guilds while
//                        KEEPING moderation Cases + BanListEntries (legitimate
//                        interest for server safety).
//   • exportUserData  → /my-data: build a JSON export of everything stored.
//   • rate-limit decision for /my-data (1 export per 7 days).
import type {
  DeleteResult,
  MemberExport,
  PrivacyServiceDeps,
  UserDataExport,
} from "./schemas.js";
import { emptyDeleteResult } from "./schemas.js";

/** /my-data cooldown: one export per 7 days (§34.3). */
export const EXPORT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Decide whether an export is allowed given the last export time. Pure.
 * Returns the next allowed timestamp so callers can message the user.
 */
export function decideExportRateLimit(
  lastExportAt: Date | null,
  now: Date = new Date(),
): { allowed: boolean; nextAllowedAt: Date | null } {
  if (!lastExportAt) {
    return { allowed: true, nextAllowedAt: null };
  }
  const elapsed = now.getTime() - lastExportAt.getTime();
  if (elapsed >= EXPORT_COOLDOWN_MS) {
    return { allowed: true, nextAllowedAt: null };
  }
  return {
    allowed: false,
    nextAllowedAt: new Date(lastExportAt.getTime() + EXPORT_COOLDOWN_MS),
  };
}

/** Sum a list of per-table counts into a running total. Pure helper. */
export function totalDeleted(result: DeleteResult): number {
  return (
    result.members +
    result.companionMemory +
    result.companionBond +
    result.quests +
    result.wallets +
    result.inventory +
    result.shopkeeper +
    result.sandboxPlayers +
    result.gameStats +
    result.userGlobal
  );
}

/**
 * Erase every stored row for a user across all guilds (§34.3).
 *
 * Deletes: Member rows (rep/XP/coins reset), CompanionMemory, CompanionBond,
 * Quests, wallets, inventory, Shopkeeper & Hollowdeep (SandboxPlayer) data,
 * GameStat, and UserGlobal.
 *
 * KEEPS: moderation Cases and BanListEntries — these are intentionally NOT
 * touched (legitimate interest for server safety); the user is told to request
 * them via the support contact.
 */
export async function deleteUserData(
  deps: PrivacyServiceDeps,
  userId: string,
): Promise<DeleteResult> {
  const result = emptyDeleteResult(userId);

  result.members = await deps.deleteMembers(userId);
  result.companionMemory = await deps.deleteCompanionMemory(userId);
  result.companionBond = await deps.deleteCompanionBond(userId);
  result.quests = await deps.deleteQuests(userId);
  result.wallets = await deps.deleteWallets(userId);
  result.inventory = await deps.deleteInventory(userId);
  result.shopkeeper = await deps.deleteShopkeeper(userId);
  result.sandboxPlayers = await deps.deleteSandboxPlayers(userId);
  result.gameStats = await deps.deleteGameStats(userId);
  result.userGlobal = await deps.deleteUserGlobal(userId);

  result.total = totalDeleted(result);
  return result;
}

/** Assemble a UserDataExport from already-fetched rows. Pure. */
export function buildExport(
  userId: string,
  data: {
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
    moderationCases: Record<string, unknown>[];
    banListEntries: Record<string, unknown>[];
  },
  now: Date = new Date(),
): UserDataExport {
  return {
    exportedAt: now.toISOString(),
    userId,
    userGlobal: data.userGlobal,
    members: data.members,
    companionMemory: data.companionMemory,
    companionBond: data.companionBond,
    quests: data.quests,
    wallet: data.wallet,
    inventory: data.inventory,
    shopkeeper: data.shopkeeper,
    sandboxPlayers: data.sandboxPlayers,
    gameStats: data.gameStats,
    moderationCases: data.moderationCases,
    banListEntries: data.banListEntries,
  };
}

/**
 * Build a full JSON export of everything stored for a user (§34.3).
 * Includes the moderation Cases + BanListEntries that /forget-me retains, so
 * the export stays transparent about what is held under legitimate interest.
 */
export async function exportUserData(
  deps: PrivacyServiceDeps,
  userId: string,
  now: Date = new Date(),
): Promise<UserDataExport> {
  const [
    userGlobal,
    members,
    companionMemory,
    companionBond,
    quests,
    wallet,
    inventory,
    shopkeeper,
    sandboxPlayers,
    gameStats,
    moderationCases,
    banListEntries,
  ] = await Promise.all([
    deps.fetchUserGlobal(userId),
    deps.fetchMembers(userId),
    deps.fetchCompanionMemory(userId),
    deps.fetchCompanionBond(userId),
    deps.fetchQuests(userId),
    deps.fetchWallet(userId),
    deps.fetchInventory(userId),
    deps.fetchShopkeeper(userId),
    deps.fetchSandboxPlayers(userId),
    deps.fetchGameStats(userId),
    deps.fetchModerationCases(userId),
    deps.fetchBanListEntries(userId),
  ]);

  return buildExport(
    userId,
    {
      userGlobal,
      members,
      companionMemory,
      companionBond,
      quests,
      wallet,
      inventory,
      shopkeeper,
      sandboxPlayers,
      gameStats,
      moderationCases,
      banListEntries,
    },
    now,
  );
}