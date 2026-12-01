// PLAT-04 Privacy (§34) — Prisma + Redis repository implementing the pure
// PrivacyServiceDeps contract. No discord.js imports.
import { prisma } from "@modest/db";
import { createRedis } from "@modest/shared";
import type {
  MemberExport,
  PrivacyServiceDeps,
} from "./schemas.js";

/** Redis key for the /my-data export cooldown (1 per 7 days, §34.3). */
function exportCooldownKey(userId: string): string {
  return `privacy:export:${userId}`;
}

/** Normalise a Prisma row into a JSON-safe record (BigInt→string, Date→ISO). */
function normalize(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  return value;
}

/** Convert a row to a JSON-safe Record, or null when absent. */
function toRecord(row: unknown): Record<string, unknown> | null {
  if (!row || typeof row !== "object") return null;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(row as Record<string, unknown>)) {
    out[key] = normalize(val);
  }
  return out;
}

/** Convert a list of rows to JSON-safe records. */
function toRecords(rows: unknown[]): Record<string, unknown>[] {
  return rows
    .map(toRecord)
    .filter((r): r is Record<string, unknown> => r !== null);
}

function toMemberExport(row: {
  guildId: string;
  userId: string;
  rep: number;
  xp: number;
  level: number;
  messageCount: number;
  voiceMinutes: number;
  birthday: string | null;
  timezone: string | null;
}): MemberExport {
  return {
    guildId: row.guildId,
    userId: row.userId,
    rep: row.rep,
    xp: row.xp,
    level: row.level,
    messageCount: row.messageCount,
    voiceMinutes: row.voiceMinutes,
    birthday: row.birthday,
    timezone: row.timezone,
  };
}

export class PrivacyRepository {
  private redisUrl: string | undefined;

  constructor(redisUrl?: string) {
    this.redisUrl = redisUrl;
  }

  // ── deletes (across all guilds for the user) ──

  async deleteMembers(userId: string): Promise<number> {
    const r = await prisma.member.deleteMany({ where: { userId } });
    return r.count;
  }

  async deleteCompanionMemory(userId: string): Promise<number> {
    const r = await prisma.companionMemory.deleteMany({ where: { userId } });
    return r.count;
  }

  async deleteCompanionBond(userId: string): Promise<number> {
    const r = await prisma.companionBond.deleteMany({ where: { userId } });
    return r.count;
  }

  async deleteQuests(userId: string): Promise<number> {
    const r = await prisma.quest.deleteMany({ where: { userId } });
    return r.count;
  }

  async deleteWallets(userId: string): Promise<number> {
    const r = await prisma.wallet.deleteMany({ where: { userId } });
    return r.count;
  }

  async deleteInventory(userId: string): Promise<number> {
    const r = await prisma.inventoryItem.deleteMany({ where: { userId } });
    return r.count;
  }

  async deleteShopkeeper(userId: string): Promise<number> {
    const r = await prisma.shopkeeperSave.deleteMany({ where: { userId } });
    return r.count;
  }

  async deleteSandboxPlayers(userId: string): Promise<number> {
    const r = await prisma.sandboxPlayer.deleteMany({ where: { userId } });
    return r.count;
  }

  async deleteGameStats(userId: string): Promise<number> {
    const r = await prisma.gameStat.deleteMany({ where: { userId } });
    return r.count;
  }

  async deleteUserGlobal(userId: string): Promise<number> {
    const r = await prisma.userGlobal.deleteMany({ where: { userId } });
    return r.count;
  }

  // ── fetches (for export) ──

  async fetchUserGlobal(userId: string): Promise<Record<string, unknown> | null> {
    const row = await prisma.userGlobal.findUnique({ where: { userId } });
    return toRecord(row);
  }

  async fetchMembers(userId: string): Promise<MemberExport[]> {
    const rows = await prisma.member.findMany({ where: { userId } });
    return rows.map(toMemberExport);
  }

  async fetchCompanionMemory(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await prisma.companionMemory.findMany({ where: { userId } });
    return toRecords(rows);
  }

  async fetchCompanionBond(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await prisma.companionBond.findMany({ where: { userId } });
    return toRecords(rows);
  }

  async fetchQuests(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await prisma.quest.findMany({ where: { userId } });
    return toRecords(rows);
  }

  async fetchWallet(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await prisma.wallet.findMany({ where: { userId } });
    return toRecords(rows);
  }

  async fetchInventory(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await prisma.inventoryItem.findMany({ where: { userId } });
    return toRecords(rows);
  }

  async fetchShopkeeper(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await prisma.shopkeeperSave.findMany({ where: { userId } });
    return toRecords(rows);
  }

  async fetchSandboxPlayers(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await prisma.sandboxPlayer.findMany({ where: { userId } });
    return toRecords(rows);
  }

  async fetchGameStats(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await prisma.gameStat.findMany({ where: { userId } });
    return toRecords(rows);
  }

  async fetchModerationCases(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await prisma.case.findMany({ where: { targetId: userId } });
    return toRecords(rows);
  }

  async fetchBanListEntries(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await prisma.banListEntry.findMany({ where: { userId } });
    return toRecords(rows);
  }

  // ── rate-limit state for /my-data (Redis, 1 per 7 days) ──

  async getLastExportAt(userId: string): Promise<Date | null> {
    if (!this.redisUrl) return null;
    const redis = createRedis(this.redisUrl);
    try {
      const raw = await redis.get(exportCooldownKey(userId));
      if (!raw) return null;
      const ms = Number.parseInt(raw, 10);
      return Number.isNaN(ms) ? null : new Date(ms);
    } catch {
      return null;
    } finally {
      await redis.disconnect();
    }
  }

  async setLastExportAt(userId: string, at: Date): Promise<void> {
    if (!this.redisUrl) return;
    const redis = createRedis(this.redisUrl);
    try {
      // TTL slightly longer than the 7-day cooldown so the key outlives it.
      const ttlSec = 7 * 24 * 60 * 60 + 60;
      await redis.set(exportCooldownKey(userId), at.getTime().toString(), "EX", ttlSec);
    } catch {
      // Cooldown persistence is best-effort; never block the export on Redis.
    } finally {
      await redis.disconnect();
    }
  }

  /** Build the pure service deps backed by this repository. */
  createServiceDeps(): PrivacyServiceDeps {
    return {
      deleteMembers: (userId) => this.deleteMembers(userId),
      deleteCompanionMemory: (userId) => this.deleteCompanionMemory(userId),
      deleteCompanionBond: (userId) => this.deleteCompanionBond(userId),
      deleteQuests: (userId) => this.deleteQuests(userId),
      deleteWallets: (userId) => this.deleteWallets(userId),
      deleteInventory: (userId) => this.deleteInventory(userId),
      deleteShopkeeper: (userId) => this.deleteShopkeeper(userId),
      deleteSandboxPlayers: (userId) => this.deleteSandboxPlayers(userId),
      deleteGameStats: (userId) => this.deleteGameStats(userId),
      deleteUserGlobal: (userId) => this.deleteUserGlobal(userId),
      fetchUserGlobal: (userId) => this.fetchUserGlobal(userId),
      fetchMembers: (userId) => this.fetchMembers(userId),
      fetchCompanionMemory: (userId) => this.fetchCompanionMemory(userId),
      fetchCompanionBond: (userId) => this.fetchCompanionBond(userId),
      fetchQuests: (userId) => this.fetchQuests(userId),
      fetchWallet: (userId) => this.fetchWallet(userId),
      fetchInventory: (userId) => this.fetchInventory(userId),
      fetchShopkeeper: (userId) => this.fetchShopkeeper(userId),
      fetchSandboxPlayers: (userId) => this.fetchSandboxPlayers(userId),
      fetchGameStats: (userId) => this.fetchGameStats(userId),
      fetchModerationCases: (userId) => this.fetchModerationCases(userId),
      fetchBanListEntries: (userId) => this.fetchBanListEntries(userId),
      getLastExportAt: (userId) => this.getLastExportAt(userId),
      setLastExportAt: (userId, at) => this.setLastExportAt(userId, at),
    };
  }
}

export const privacyRepository = new PrivacyRepository(
  typeof process !== "undefined" ? process.env["REDIS_URL"] : undefined,
);