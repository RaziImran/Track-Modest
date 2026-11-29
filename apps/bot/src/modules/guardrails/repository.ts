// §40.7 Guardrails — Prisma repository layer.
import { prisma } from "@modest/db";
import type { GuardrailSettings, GuardrailsServiceDeps } from "./schemas.js";

export class GuardrailsRepository {
  async getSettings(guildId: string, userId: string): Promise<GuardrailSettings | null> {
    const row = await prisma.guardrailSettings.findUnique({
      where: { guildId_userId: { guildId, userId } },
    });
    return row ? this.map(row) : null;
  }

  async saveSettings(settings: GuardrailSettings): Promise<GuardrailSettings> {
    const row = await prisma.guardrailSettings.upsert({
      where: { guildId_userId: { guildId: settings.guildId, userId: settings.userId } },
      create: {
        guildId: settings.guildId,
        userId: settings.userId,
        showDropOdds: settings.showDropOdds,
        breakReminderEnabled: settings.breakReminderEnabled,
        leaderboardOptOut: settings.leaderboardOptOut,
        privacyOptOut: settings.privacyOptOut,
      },
      update: {
        showDropOdds: settings.showDropOdds,
        breakReminderEnabled: settings.breakReminderEnabled,
        leaderboardOptOut: settings.leaderboardOptOut,
        privacyOptOut: settings.privacyOptOut,
      },
    });
    return this.map(row);
  }

  static createServiceDeps(repo: GuardrailsRepository): GuardrailsServiceDeps {
    return {
      getSettings: (guildId, userId) => repo.getSettings(guildId, userId),
      saveSettings: (settings) => repo.saveSettings(settings),
    };
  }

  private map(row: {
    guildId: string;
    userId: string;
    showDropOdds: boolean;
    breakReminderEnabled: boolean;
    leaderboardOptOut: boolean;
    privacyOptOut: boolean;
  }): GuardrailSettings {
    return {
      guildId: row.guildId,
      userId: row.userId,
      showDropOdds: row.showDropOdds,
      breakReminderEnabled: row.breakReminderEnabled,
      leaderboardOptOut: row.leaderboardOptOut,
      privacyOptOut: row.privacyOptOut,
    };
  }
}

export const guardrailsRepository = new GuardrailsRepository();