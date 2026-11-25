// §17.2 Birthdays — repository layer (Prisma + Redis).
import { prisma } from "@modest/db";
import { setOverride, removeOverride } from "../settings/repository.js";
import type { BirthdaySettings, MemberBirthdayData } from "./schemas.js";
import { defaultBirthdaySettings } from "./schemas.js";

export interface BirthdaysRepositoryDeps {
  redisUrl: string;
}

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

function asNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const n = Number.parseInt(value, 10);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

async function getOverrides(guildId: string): Promise<Record<string, unknown>> {
  const row = await prisma.guildConfig.findUnique({
    where: { guildId },
    select: { overrides: true },
  });
  return (row?.overrides as Record<string, unknown>) ?? {};
}

function parseBirthdaySettings(overrides: Record<string, unknown>): BirthdaySettings {
  return {
    enabled: asBool(overrides["birthdays.enabled"], defaultBirthdaySettings.enabled),
    channelId: asString(overrides["birthdays.channelId"]),
    roleId: asString(overrides["birthdays.roleId"]),
    announceEnabled: asBool(overrides["birthdays.announceEnabled"], defaultBirthdaySettings.announceEnabled),
    coinGiftAmount: asNumber(overrides["birthdays.coinGiftAmount"], defaultBirthdaySettings.coinGiftAmount),
  };
}

export class BirthdaysRepository {
  constructor(_deps: BirthdaysRepositoryDeps) {
    // Redis not needed for birthdays currently, but kept for interface consistency
  }

  // ───────────────────────────── Guild settings ─────────────────────────────

  async getBirthdaySettings(guildId: string): Promise<BirthdaySettings> {
    const overrides = await getOverrides(guildId);
    return parseBirthdaySettings(overrides);
  }

  async setBirthdaySettings(guildId: string, settings: Partial<BirthdaySettings>): Promise<void> {
    const current = await getOverrides(guildId);
    const merged = { ...parseBirthdaySettings(current), ...settings };

    await setOverride(guildId, "birthdays.enabled", merged.enabled);
    if (merged.channelId !== undefined) {
      await setOverride(guildId, "birthdays.channelId", merged.channelId);
    } else {
      await removeOverride(guildId, "birthdays.channelId");
    }
    if (merged.roleId !== undefined) {
      await setOverride(guildId, "birthdays.roleId", merged.roleId);
    } else {
      await removeOverride(guildId, "birthdays.roleId");
    }
    await setOverride(guildId, "birthdays.announceEnabled", merged.announceEnabled);
    await setOverride(guildId, "birthdays.coinGiftAmount", merged.coinGiftAmount);
  }

  async setBirthdaySetting(
    guildId: string,
    key: keyof BirthdaySettings,
    value: unknown
  ): Promise<void> {
    const path = `birthdays.${key}`;
    if (value === undefined || value === null || value === "") {
      await removeOverride(guildId, path);
    } else {
      await setOverride(guildId, path, value);
    }
  }

  // ───────────────────────────── Member data ─────────────────────────────

  async setMemberBirthday(guildId: string, userId: string, birthday: string | null): Promise<void> {
    await prisma.member.upsert({
      where: { guildId_userId: { guildId, userId } },
      update: { birthday },
      create: { guildId, userId, birthday },
    });
  }

  async setMemberTimezone(guildId: string, userId: string, timezone: string | null): Promise<void> {
    await prisma.member.upsert({
      where: { guildId_userId: { guildId, userId } },
      update: { timezone },
      create: { guildId, userId, timezone },
    });
  }

  async getMembersWithBirthdays(guildId: string): Promise<MemberBirthdayData[]> {
    const members = await prisma.member.findMany({
      where: {
        guildId,
        birthday: { not: null },
      },
      select: {
        userId: true,
        birthday: true,
        timezone: true,
      },
    });

    return members.map((m) => ({
      userId: m.userId,
      birthday: m.birthday ?? "",
      timezone: m.timezone,
    }));
  }
}