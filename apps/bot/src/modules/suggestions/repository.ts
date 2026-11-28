// §17.5 Suggestions repository — Prisma (Suggestion model, GuildConfig overrides).
import { prisma } from "@modest/db";
import { setOverride, getOverrides } from "../settings/repository.js";
import {
  DEFAULT_SUGGESTION_SETTINGS,
  SuggestionSettingsSchema,
  type SuggestionData,
  type SuggestionSettings,
  type SuggestionStatus,
} from "./schemas.js";
import { getNextSuggestionNumber } from "./service.js";

export interface SuggestionsRepositoryDeps {
  redisUrl: string;
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function mapPrismaRow(row: {
  id: number;
  guildId: string;
  number: number;
  authorId: string;
  content: string;
  messageId: string | null;
  up: string[];
  down: string[];
  status: string;
  staffNote: string | null;
  createdAt: Date;
}): SuggestionData {
  return {
    id: row.id,
    guildId: row.guildId,
    number: row.number,
    authorId: row.authorId,
    content: row.content,
    messageId: row.messageId,
    up: row.up,
    down: row.down,
    status: row.status as SuggestionStatus,
    staffNote: row.staffNote,
    createdAt: row.createdAt,
  };
}

export class SuggestionsRepository {
  constructor(_deps: SuggestionsRepositoryDeps) {
    // Redis not currently used for suggestions; reserved for future cooldowns/rate limits
  }

  // ───────────────────────────── Prisma: Suggestion ─────────────────────────────

  /** Create a suggestion, assigning the next sequential number within the guild. */
  async createSuggestion(input: {
    guildId: string;
    authorId: string;
    content: string;
  }): Promise<SuggestionData> {
    const existing = await prisma.suggestion.findMany({
      where: { guildId: input.guildId },
      select: { number: true },
    });
    const number = getNextSuggestionNumber(existing.map((s) => s.number));

    const row = await prisma.suggestion.create({
      data: {
        guildId: input.guildId,
        number,
        authorId: input.authorId,
        content: input.content,
        status: "pending",
        up: [],
        down: [],
      },
    });

    return mapPrismaRow(row);
  }

  async getSuggestion(guildId: string, number: number): Promise<SuggestionData | null> {
    const row = await prisma.suggestion.findFirst({
      where: { guildId, number },
    });
    return row ? mapPrismaRow(row) : null;
  }

  async getSuggestionByMessageId(guildId: string, messageId: string): Promise<SuggestionData | null> {
    const row = await prisma.suggestion.findFirst({
      where: { guildId, messageId },
    });
    return row ? mapPrismaRow(row) : null;
  }

  async getSuggestionById(id: number): Promise<SuggestionData | null> {
    const row = await prisma.suggestion.findUnique({ where: { id } });
    return row ? mapPrismaRow(row) : null;
  }

  async updateSuggestionStatus(
    guildId: string,
    number: number,
    status: SuggestionData["status"],
    staffNote?: string | null,
  ): Promise<SuggestionData | null> {
    const row = await prisma.suggestion.findFirst({
      where: { guildId, number },
    });
    if (!row) return null;

    const updated = await prisma.suggestion.update({
      where: { id: row.id },
      data: {
        status,
        staffNote: staffNote ?? null,
      },
    });
    return mapPrismaRow(updated);
  }

  async updateSuggestionMessageId(
    guildId: string,
    number: number,
    messageId: string,
  ): Promise<void> {
    const row = await prisma.suggestion.findFirst({
      where: { guildId, number },
    });
    if (!row) return;

    await prisma.suggestion.update({
      where: { id: row.id },
      data: { messageId },
    });
  }

  async updateVotes(
    guildId: string,
    number: number,
    up: string[],
    down: string[],
  ): Promise<SuggestionData | null> {
    const row = await prisma.suggestion.findFirst({
      where: { guildId, number },
    });
    if (!row) return null;

    const updated = await prisma.suggestion.update({
      where: { id: row.id },
      data: { up, down },
    });
    return mapPrismaRow(updated);
  }

  async getSuggestions(
    guildId: string,
    options?: {
      status?: SuggestionData["status"];
      limit?: number;
      offset?: number;
    },
  ): Promise<SuggestionData[]> {
    const rows = await prisma.suggestion.findMany({
      where: {
        guildId,
        ...(options?.status ? { status: options.status } : {}),
      },
      orderBy: { number: "desc" },
      take: options?.limit ?? 25,
      skip: options?.offset ?? 0,
    });
    return rows.map(mapPrismaRow);
  }

  // ───────────────────────────── Settings (overrides) ─────────────────────────────

  async getSuggestionSettings(guildId: string): Promise<SuggestionSettings> {
    const overrides = await getOverrides(guildId);
    const parsed = SuggestionSettingsSchema.safeParse({
      enabled: asBool(overrides["suggestions.enabled"], DEFAULT_SUGGESTION_SETTINGS.enabled),
      channelId: asString(overrides["suggestions.channelId"]),
    });
    return parsed.success ? parsed.data : DEFAULT_SUGGESTION_SETTINGS;
  }

  async setSuggestionSettings(
    guildId: string,
    settings: Partial<SuggestionSettings>,
  ): Promise<void> {
    if (settings.enabled !== undefined) {
      await setOverride(guildId, "suggestions.enabled", settings.enabled);
    }
    if (settings.channelId !== undefined) {
      await setOverride(guildId, "suggestions.channelId", settings.channelId);
    }
  }
}

export { getNextSuggestionNumber } from "./service.js";
export type { SuggestionData, SuggestionSettings } from "./schemas.js";