import { prisma } from "@modest/db";
import type { Quest } from "./gamification.js";
import { calculateBondLevel, calculateStreak } from "./gamification.js";

// Structural shape of a persisted CompanionBond (Prisma model, database-free).
export interface CompanionBond {
  guildId: string;
  userId: string;
  bondXp: number;
  bondLevel: number;
  streakDays: number;
  lastInteractionDate: string | null;
}

export async function getBond(guildId: string, userId: string): Promise<CompanionBond | null> {
  return prisma.companionBond.findUnique({
    where: { guildId_userId: { guildId, userId } },
  });
}

export async function saveBond(
  guildId: string,
  userId: string,
  bondXp: number,
  bondLevel: number,
  streakDays: number,
  lastInteractionDate: string | null,
): Promise<void> {
  await prisma.companionBond.upsert({
    where: { guildId_userId: { guildId, userId } },
    create: { guildId, userId, bondXp, bondLevel, streakDays, lastInteractionDate },
    update: { bondXp, bondLevel, streakDays, lastInteractionDate },
  });
}

export async function addBondXp(
  guildId: string,
  userId: string,
  xp: number,
): Promise<{ newXp: number; newLevel: number }> {
  const existing = await getBond(guildId, userId);
  const newXp = (existing?.bondXp ?? 0) + xp;
  const newLevel = calculateBondLevel(newXp);
  await saveBond(
    guildId,
    userId,
    newXp,
    newLevel,
    existing?.streakDays ?? 0,
    existing?.lastInteractionDate ?? null,
  );
  return { newXp, newLevel };
}

export async function updateStreak(
  guildId: string,
  userId: string,
  today: string,
): Promise<{ streakDays: number; streakBroken: boolean; streakFrozen: boolean }> {
  const bond = await getBond(guildId, userId);
  const previousStreak = bond?.streakDays ?? 0;
  const last = bond?.lastInteractionDate ?? null;

  if (last === today) {
    return { streakDays: Math.max(previousStreak, 1), streakBroken: false, streakFrozen: false };
  }

  const calc = calculateStreak(last, today);
  let streakDays: number;
  if (calc.streakFrozen) {
    streakDays = Math.max(previousStreak, 1); // preserved by the automatic freeze
  } else if (calc.streakBroken) {
    streakDays = 1; // reset — today starts a new streak
  } else {
    streakDays = previousStreak + 1; // consecutive day
  }

  await saveBond(guildId, userId, bond?.bondXp ?? 0, bond?.bondLevel ?? 0, streakDays, today);
  return { streakDays, streakBroken: calc.streakBroken, streakFrozen: calc.streakFrozen };
}

export async function getQuests(guildId: string, userId: string, date: string): Promise<Quest[]> {
  return prisma.quest.findMany({
    where: { guildId, userId, date },
    orderBy: { key: "asc" },
  });
}

export async function saveQuest(
  guildId: string,
  userId: string,
  date: string,
  key: string,
  target: number,
  rewardRep: number,
  rewardCoins: bigint,
): Promise<Quest> {
  return prisma.quest.upsert({
    where: { guildId_userId_date_key: { guildId, userId, date, key } },
    create: { guildId, userId, date, key, progress: 0, target, completed: false, rewardRep, rewardCoins },
    update: { target, rewardRep, rewardCoins },
  });
}

export async function incrementQuestProgress(
  guildId: string,
  userId: string,
  date: string,
  key: string,
  amount: number,
): Promise<{ completed: boolean; newProgress: number }> {
  const quest = await prisma.quest.findUnique({
    where: { guildId_userId_date_key: { guildId, userId, date, key } },
  });
  if (!quest) return { completed: false, newProgress: 0 };
  const newProgress = quest.progress + amount;
  const completed = quest.completed || newProgress >= quest.target;
  await prisma.quest.update({
    where: { id: quest.id },
    data: { progress: newProgress, completed },
  });
  return { completed, newProgress };
}

export async function completeQuest(
  guildId: string,
  userId: string,
  date: string,
  key: string,
): Promise<{ rewardRep: number; rewardCoins: bigint } | null> {
  const quest = await prisma.quest.findUnique({
    where: { guildId_userId_date_key: { guildId, userId, date, key } },
  });
  if (!quest) return null;
  await prisma.quest.update({ where: { id: quest.id }, data: { completed: true } });
  return { rewardRep: quest.rewardRep, rewardCoins: quest.rewardCoins };
}

// ───────────────────────────── Repository facade ─────────────────────────────

export const gamificationRepository = {
  getBond,
  saveBond,
  addBondXp,
  updateStreak,
  getQuests,
  saveQuest,
  incrementQuestProgress,
  completeQuest,
};
