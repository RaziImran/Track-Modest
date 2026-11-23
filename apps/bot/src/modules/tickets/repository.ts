// §18.1 Tickets repository — Prisma (Ticket model, GuildConfig overrides) + Redis.
// Settings/categories are stored in GuildConfig.overrides under "tickets.*" keys,
// mirroring the community module. Cooldowns live in Redis.
import { prisma } from "@modest/db";
import { createRedis, type Redis } from "@modest/shared";
import { setOverride } from "../settings/repository.js";
import {
  DEFAULT_TICKET_SETTINGS,
  TicketSettingsSchema,
  type TicketCategory,
  type TicketRecord,
  type TicketSettings,
} from "./schemas.js";
import { generateTicketNumber } from "./service.js";

export interface TicketsRepositoryDeps {
  redisUrl: string;
}

// The anti-spam cooldown window for opening a ticket (seconds).
export const TICKET_COOLDOWN_SECONDS = 60;

function ticketCooldownKey(guildId: string, userId: string): string {
  return `tickets:cooldown:${guildId}:${userId}`;
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asInt(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export class TicketsRepository {
  private redis: Redis;

  constructor(deps: TicketsRepositoryDeps) {
    this.redis = createRedis(deps.redisUrl);
  }

  // ───────────────────────────── Prisma: Ticket ─────────────────────────────

  /** Create a ticket, assigning the next sequential number within the guild. */
  async createTicket(input: {
    guildId: string;
    userId: string;
    categoryId: string;
    channelId: string;
  }): Promise<TicketRecord> {
    const existing = await prisma.ticket.findMany({
      where: { guildId: input.guildId },
      select: { number: true },
    });
    const number = generateTicketNumber(existing.map((t) => t.number));
    const row = await prisma.ticket.create({
      data: {
        guildId: input.guildId,
        number,
        channelId: input.channelId,
        openerId: input.userId,
        category: input.categoryId,
        status: "open",
      },
    });
    return this.mapRow(row);
  }

  async getTicket(ticketId: number): Promise<TicketRecord | null> {
    const row = await prisma.ticket.findUnique({ where: { id: ticketId } });
    return row ? this.mapRow(row) : null;
  }

  async getTicketByChannelId(channelId: string): Promise<TicketRecord | null> {
    const row = await prisma.ticket.findUnique({ where: { channelId } });
    return row ? this.mapRow(row) : null;
  }

  async getOpenTicketsByUser(guildId: string, userId: string): Promise<TicketRecord[]> {
    const rows = await prisma.ticket.findMany({
      where: { guildId, openerId: userId, status: { in: ["open", "claimed"] } },
    });
    return rows.map((r) => this.mapRow(r));
  }

  async claimTicket(ticketId: number, staffUserId: string): Promise<void> {
    await prisma.ticket.update({
      where: { id: ticketId },
      data: { claimedBy: staffUserId, status: "claimed" },
    });
  }

  async closeTicket(ticketId: number, transcriptUrl: string | null, rating?: number): Promise<void> {
    await prisma.ticket.update({
      where: { id: ticketId },
      data: {
        status: "closed",
        transcriptUrl,
        closedAt: new Date(),
        ...(typeof rating === "number" ? { rating } : {}),
      },
    });
  }

  /** Record a 1–5 rating on a (just-)closed ticket. */
  async setTicketRating(ticketId: number, rating: number): Promise<void> {
    await prisma.ticket.update({ where: { id: ticketId }, data: { rating } });
  }

  /** Tickets still open/claimed and inactive beyond the auto-close window. */
  async getTicketsForAutoClose(guildId: string, autoCloseHours: number): Promise<TicketRecord[]> {
    const cutoff = new Date(Date.now() - autoCloseHours * 3600000);
    const rows = await prisma.ticket.findMany({
      where: {
        guildId,
        status: { in: ["open", "claimed"] },
        createdAt: { lte: cutoff },
      },
    });
    return rows.map((r) => this.mapRow(r));
  }

  // ───────────────────────────── Settings / categories (overrides) ─────────────────────────────

  async getTicketSettings(guildId: string): Promise<TicketSettings> {
    const overrides = await this.getOverrides(guildId);
    const parsed = TicketSettingsSchema.safeParse({
      enabled: asBool(overrides["tickets.enabled"], DEFAULT_TICKET_SETTINGS.enabled),
      mode: asString(overrides["tickets.mode"]) ?? DEFAULT_TICKET_SETTINGS.mode,
      maxOpenPerUser: asInt(overrides["tickets.maxOpenPerUser"], DEFAULT_TICKET_SETTINGS.maxOpenPerUser),
      autoCloseHours: asInt(overrides["tickets.autoCloseHours"], DEFAULT_TICKET_SETTINGS.autoCloseHours),
      transcriptChannelId: asString(overrides["tickets.transcriptChannelId"]),
      channelId: asString(overrides["tickets.channelId"]),
      categories: Array.isArray(overrides["tickets.categories"])
        ? overrides["tickets.categories"]
        : [],
    });
    return parsed.success ? parsed.data : DEFAULT_TICKET_SETTINGS;
  }

  async setTicketSettings(guildId: string, settings: Partial<TicketSettings>): Promise<void> {
    if (settings.enabled !== undefined) {
      await setOverride(guildId, "tickets.enabled", settings.enabled);
    }
    if (settings.mode !== undefined) {
      await setOverride(guildId, "tickets.mode", settings.mode);
    }
    if (settings.maxOpenPerUser !== undefined) {
      await setOverride(guildId, "tickets.maxOpenPerUser", settings.maxOpenPerUser);
    }
    if (settings.autoCloseHours !== undefined) {
      await setOverride(guildId, "tickets.autoCloseHours", settings.autoCloseHours);
    }
    if (settings.transcriptChannelId !== undefined) {
      await setOverride(guildId, "tickets.transcriptChannelId", settings.transcriptChannelId);
    }
    if (settings.channelId !== undefined) {
      await setOverride(guildId, "tickets.channelId", settings.channelId);
    }
    if (settings.categories !== undefined) {
      await setOverride(guildId, "tickets.categories", settings.categories);
    }
  }

  async getTicketCategories(guildId: string): Promise<TicketCategory[]> {
    const settings = await this.getTicketSettings(guildId);
    return settings.categories;
  }

  async setTicketCategories(guildId: string, categories: TicketCategory[]): Promise<void> {
    await setOverride(guildId, "tickets.categories", categories);
  }

  // ───────────────────────────── Redis: cooldown ─────────────────────────────

  /** Seconds remaining on the open cooldown, or 0 if none. */
  async getTicketCooldown(guildId: string, userId: string): Promise<number> {
    try {
      const ttl = await this.redis.ttl(ticketCooldownKey(guildId, userId));
      return ttl > 0 ? ttl : 0;
    } catch {
      return 0;
    }
  }

  async setTicketCooldown(guildId: string, userId: string): Promise<void> {
    try {
      await this.redis.set(ticketCooldownKey(guildId, userId), "1", "EX", TICKET_COOLDOWN_SECONDS);
    } catch {
      // Cooldown is best-effort; never block ticket creation on Redis being down.
    }
  }

  // ───────────────────────────── helpers ─────────────────────────────

  private async getOverrides(guildId: string): Promise<Record<string, unknown>> {
    const row = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { overrides: true },
    });
    return (row?.overrides as Record<string, unknown> | undefined) ?? {};
  }

  private mapRow(row: {
    id: number;
    guildId: string;
    number: number;
    channelId: string;
    openerId: string;
    category: string;
    claimedBy: string | null;
    status: string;
    rating: number | null;
    transcriptUrl: string | null;
    createdAt: Date;
    closedAt: Date | null;
  }): TicketRecord {
    return {
      id: row.id,
      guildId: row.guildId,
      number: row.number,
      channelId: row.channelId,
      openerId: row.openerId,
      category: row.category,
      claimedBy: row.claimedBy,
      status: row.status,
      rating: row.rating,
      transcriptUrl: row.transcriptUrl,
      createdAt: row.createdAt,
      closedAt: row.closedAt,
    };
  }
}

export { generateTicketNumber } from "./service.js";
export type { TicketRecord, TicketSettings, TicketCategory } from "./schemas.js";