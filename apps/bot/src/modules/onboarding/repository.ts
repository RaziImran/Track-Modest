import { prisma } from "@modest/db";
import type { TourState } from "./schemas.js";

export class OnboardingRepository {
  async getTour(guildId: string, userId: string): Promise<TourState | null> {
    const row = await (prisma as any).onboardingTour.findUnique({ where: { guildId_userId: { guildId, userId } } });
    if (!row) return null;
    return {
      guildId: row.guildId,
      userId: row.userId,
      step: row.step,
      completed: row.completed,
      badgeAwarded: row.badgeAwarded,
      coinsAwarded: row.coinsAwarded,
    };
  }

  async upsertTour(state: TourState): Promise<void> {
    await (prisma as any).onboardingTour.upsert({
      where: { guildId_userId: { guildId: state.guildId, userId: state.userId } },
      update: { step: state.step, completed: state.completed, badgeAwarded: state.badgeAwarded, coinsAwarded: state.coinsAwarded },
      create: { guildId: state.guildId, userId: state.userId, step: state.step, completed: state.completed, badgeAwarded: state.badgeAwarded, coinsAwarded: state.coinsAwarded },
    });
  }

  async resetTour(guildId: string, userId: string): Promise<void> {
    await (prisma as any).onboardingTour.upsert({
      where: { guildId_userId: { guildId, userId } },
      update: { step: 0, completed: false, badgeAwarded: false, coinsAwarded: false },
      create: { guildId, userId, step: 0, completed: false, badgeAwarded: false, coinsAwarded: false },
    });
  }
}

export const onboardingRepository = new OnboardingRepository();
