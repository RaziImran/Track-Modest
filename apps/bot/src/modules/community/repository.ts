// §16.1 Community repository — Prisma + Redis operations for welcome/goodbye settings.
// Settings are stored in GuildConfig.overrides under "welcome.*" / "goodbye.*" keys.
// Raid state is read from Redis (the key antiraid sets while a raid boost is active).
import { prisma } from "@modest/db";
import { createRedis, redisKeys, type Redis } from "@modest/shared";
import { setOverride, toggleModule } from "../settings/repository.js";
import type { GoodbyeSettings, WelcomeSettings } from "./schemas.js";
import {
  defaultWelcomeSettings,
} from "./schemas.js";
import {
  parseRoleIds,
  parseDelayMinutes,
  type AutoRoleSettings,
} from "./autoroles.js";

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true) return true;
  if (value === false) return false;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string" && value.length > 0) return value;
  return undefined;
}

function parseWelcomeSettings(overrides: Record<string, unknown>): WelcomeSettings {
  return {
    enabled: asBool(overrides["welcome.enabled"], defaultWelcomeSettings.enabled),
    channelId: asString(overrides["welcome.channelId"]),
    message: asString(overrides["welcome.message"]),
    imageCard: asBool(overrides["welcome.imageCard"], defaultWelcomeSettings.imageCard),
    background: asString(overrides["welcome.background"]),
    dm: asBool(overrides["welcome.dm"], defaultWelcomeSettings.dm),
    waitForVerification: asBool(
      overrides["welcome.waitForVerification"],
      defaultWelcomeSettings.waitForVerification,
    ),
  };
}

export interface CommunityRepositoryDeps {
  redisUrl: string;
}

export class CommunityRepository {
  private redis: Redis;

  constructor(_deps: CommunityRepositoryDeps) {
    this.redis = createRedis(_deps.redisUrl);
  }

  // ───────────────────────────── Prisma: settings ─────────────────────────────

  async getWelcomeSettings(guildId: string): Promise<WelcomeSettings> {
    const overrides = await this.getOverrides(guildId);
    return parseWelcomeSettings(overrides);
  }

  async getGoodbyeSettings(guildId: string): Promise<GoodbyeSettings> {
    const overrides = await this.getOverrides(guildId);
    return {
      channelId: asString(overrides["goodbye.channelId"]),
      message: asString(overrides["goodbye.message"]),
    };
  }

  // ───────────────────────────── Prisma: auto-roles (§16.2) ─────────────────────────────

  async getAutoRoleSettings(guildId: string): Promise<AutoRoleSettings> {
    const overrides = await this.getOverrides(guildId);
    return {
      onJoin: parseRoleIds(overrides["autoroles.onJoin"]),
      bots: parseRoleIds(overrides["autoroles.bots"]),
      delayMinutes: parseDelayMinutes(overrides["autoroles.delayMinutes"]),
    };
  }

  async setAutoRoleField(
    guildId: string,
    field: keyof AutoRoleSettings,
    value: unknown,
  ): Promise<void> {
    await setOverride(guildId, `autoroles.${field}`, coerceSettingValue(value));
  }

  async setWelcomeSetting(
    guildId: string,
    path: keyof WelcomeSettings,
    value: unknown,
  ): Promise<void> {
    await setOverride(guildId, `welcome.${path}`, coerceSettingValue(value));
  }

  async setGoodbyeSetting(
    guildId: string,
    path: keyof GoodbyeSettings,
    value: unknown,
  ): Promise<void> {
    await setOverride(guildId, `goodbye.${path}`, coerceSettingValue(value));
  }

  async toggleWelcomeModule(guildId: string, enabled: boolean): Promise<void> {
    await toggleModule(guildId, "community", enabled);
  }

  // ───────────────────────────── Redis: raid state ─────────────────────────────

  /** True while a raid boost is active for the guild (welcome messages suppressed). */
  async isRaidActive(guildId: string): Promise<boolean> {
    try {
      return (await this.redis.exists(redisKeys.raidState(guildId))) === 1;
    } catch {
      // Redis unavailable → fail open so welcomes are not silently suppressed.
      return false;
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
}

function coerceSettingValue(value: unknown): unknown {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}
