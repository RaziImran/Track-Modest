import { prisma } from "@modest/db";
import { setOverride } from "../settings/repository.js";
import {
  DEFAULT_STARBOARD_SETTINGS,
  StarboardSettingsSchema,
  type StarboardEntry,
  type StarboardSettings,
} from "./schemas.js";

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

export class StarboardRepository {
  async getStarboardSettings(guildId: string): Promise<StarboardSettings> {
    const row = await prisma.guildConfig.findUnique({ where: { guildId }, select: { overrides: true } });
    const overrides = (row?.overrides as Record<string, unknown> | undefined) ?? {};
    const parsed = StarboardSettingsSchema.safeParse({
      enabled: asBool(overrides["starboard.enabled"], DEFAULT_STARBOARD_SETTINGS.enabled),
      channelId: asString(overrides["starboard.channelId"]),
      emoji: asString(overrides["starboard.emoji"]) ?? DEFAULT_STARBOARD_SETTINGS.emoji,
      threshold: asInt(overrides["starboard.threshold"], DEFAULT_STARBOARD_SETTINGS.threshold),
      allowSelfStar: asBool(overrides["starboard.allowSelfStar"], DEFAULT_STARBOARD_SETTINGS.allowSelfStar),
      ignoreNsfw: asBool(overrides["starboard.ignoreNsfw"], DEFAULT_STARBOARD_SETTINGS.ignoreNsfw),
    });
    return parsed.success ? parsed.data : DEFAULT_STARBOARD_SETTINGS;
  }

  async setStarboardSettings(guildId: string, settings: Partial<StarboardSettings>): Promise<void> {
    if (settings.enabled !== undefined) await setOverride(guildId, "starboard.enabled", settings.enabled);
    if (settings.channelId !== undefined) await setOverride(guildId, "starboard.channelId", settings.channelId);
    if (settings.emoji !== undefined) await setOverride(guildId, "starboard.emoji", settings.emoji);
    if (settings.threshold !== undefined) await setOverride(guildId, "starboard.threshold", settings.threshold);
    if (settings.allowSelfStar !== undefined) await setOverride(guildId, "starboard.allowSelfStar", settings.allowSelfStar);
    if (settings.ignoreNsfw !== undefined) await setOverride(guildId, "starboard.ignoreNsfw", settings.ignoreNsfw);
  }

  async getStarboardEntry(guildId: string, originalMessageId: string): Promise<StarboardEntry | null> {
    const row = await prisma.starboardEntry.findUnique({ where: { guildId_originalMessageId: { guildId, originalMessageId } } });
    if (!row) return null;
    return { guildId: row.guildId, originalMessageId: row.originalMessageId, starboardMessageId: row.starboardMessageId, stars: row.stars };
  }

  async upsertStarboardEntry(guildId: string, originalMessageId: string, starboardMessageId: string, stars: number): Promise<void> {
    await prisma.starboardEntry.upsert({
      where: { guildId_originalMessageId: { guildId, originalMessageId } },
      update: { starboardMessageId, stars },
      create: { guildId, originalMessageId, starboardMessageId, stars },
    });
  }

  async deleteStarboardEntry(guildId: string, originalMessageId: string): Promise<void> {
    await prisma.starboardEntry.delete({ where: { guildId_originalMessageId: { guildId, originalMessageId } } }).catch(() => undefined);
  }
}

export const starboardRepository = new StarboardRepository();
