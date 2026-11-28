// §19.3 Server backups — module registration and command wiring.
/* global console */
import { client } from "../../client.js";
import { Events } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { backupCommand, handleRestoreButton, buildBackupData } from "./commands/backup.js";
import { BackupRepository } from "./repository.js";
import { initBackupService, backupService, BackupServiceImpl } from "./service.js";
import { getGuildConfig } from "../settings/repository.js";
import { prisma } from "@modest/db";
import { Queue } from "bullmq";
import { decodeId } from "../../core/componentIds.js";

const repo = new BackupRepository({
  prisma,
  isPremiumGuild: async (guildId: string) => {
    const config = await getGuildConfig(guildId);
    return config?.sizeTier === "LARGE" || config?.sizeTier === "MASSIVE";
  },
});

initBackupService(BackupRepository.createServiceDeps(repo));

registerCommand(backupCommand, import.meta.url);

// ───────────────────────────── Button interaction handler ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const parsed = decodeId(interaction.customId);
  if (!parsed || parsed.module !== "backups") return;

  const t = (interaction as any).t;
  if (t) {
    await handleRestoreButton(interaction, t);
  }
});

// ───────────────────────────── Weekly auto-backup scheduling ─────────────────────────────

export const WEEKLY_BACKUP_QUEUE = "backups:weekly";
export const WEEKLY_BACKUP_JOB = "backup:weekly";

export interface WeeklyBackupJobData {
  guildId: string;
}

let weeklyBackupQueue: Queue<WeeklyBackupJobData> | null = null;

function getWeeklyBackupQueue(redisUrl: string): Queue<WeeklyBackupJobData> {
  if (!weeklyBackupQueue) {
    weeklyBackupQueue = new Queue<WeeklyBackupJobData>(WEEKLY_BACKUP_QUEUE, {
      connection: { url: redisUrl },
    });
  }
  return weeklyBackupQueue;
}

/** Schedule the weekly backup for a guild (runs every Monday 03:00 UTC). */
export async function scheduleWeeklyBackup(guildId: string, redisUrl: string): Promise<void> {
  const queue = getWeeklyBackupQueue(redisUrl);
  
  // Calculate delay until next Monday 03:00 UTC
  const now = new Date();
  const nextMonday = new Date(now);
  nextMonday.setUTCDate(now.getUTCDate() + ((1 + 7 - now.getUTCDay()) % 7 || 7));
  nextMonday.setUTCHours(3, 0, 0, 0);
  
  const delayMs = Math.max(0, nextMonday.getTime() - now.getTime());
  
  await queue.add(WEEKLY_BACKUP_JOB, { guildId }, { 
    delay: delayMs,
    repeat: { pattern: "0 3 * * 1" }, // Every Monday 03:00 UTC
    jobId: `weekly-backup:${guildId}`,
  });
}

/** Worker entry: perform the weekly backup for a guild. */
export async function runWeeklyBackup(
  guildId: string,
  deps: {
    client: any;
    redisUrl: string;
  },
): Promise<{ success: boolean; backupId?: number; error?: string }> {
  const guild = deps.client.guilds.cache.get(guildId);
  if (!guild) {
    return { success: false, error: "Guild not found" };
  }

  // Use the bot's user ID as creator for auto-backups
  const botUserId = deps.client.user?.id;
  if (!botUserId) {
    return { success: false, error: "Bot user not available" };
  }

  try {
    // Build backup data (reuse the command logic)
    const backupData = await buildBackupData(guild);
    
    const result = await backupService!.create(guildId, botUserId, backupData);
    
    return { success: true, backupId: result.id };
  } catch (error) {
    console.error(`[backups] Weekly backup failed for ${guildId}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

/** Initialize weekly backups for all guilds (called on bot startup). */
export async function initWeeklyBackups(
  client: any,
  redisUrl: string,
): Promise<void> {
  // Schedule for all guilds the bot is in
  for (const guild of client.guilds.cache.values()) {
    await scheduleWeeklyBackup(guild.id, redisUrl);
  }
}

export { backupService, initBackupService, BackupServiceImpl };