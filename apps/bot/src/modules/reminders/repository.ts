import { prisma } from "@modest/db";
import type { ReminderRecord, ReminderType, RemindersServiceDeps } from "./schemas.js";

export class RemindersRepository {
  async getReminder(guildId: string, userId: string, type: ReminderType): Promise<ReminderRecord | null> {
    const row = await prisma.reminder.findUnique({
      where: { guildId_userId_reminderType: { guildId, userId, reminderType: type } },
    });
    return row ? this.map(row) : null;
  }

  async saveReminder(record: ReminderRecord): Promise<ReminderRecord> {
    const row = await prisma.reminder.upsert({
      where: { guildId_userId_reminderType: { guildId: record.guildId, userId: record.userId, reminderType: record.reminderType } },
      create: {
        guildId: record.guildId,
        userId: record.userId,
        reminderType: record.reminderType,
        enabled: record.enabled,
        quietHoursStart: record.quietHoursStart,
        quietHoursEnd: record.quietHoursEnd,
        lastReminderDate: record.lastReminderDate,
        timezone: record.timezone,
      },
      update: {
        enabled: record.enabled,
        quietHoursStart: record.quietHoursStart,
        quietHoursEnd: record.quietHoursEnd,
        lastReminderDate: record.lastReminderDate,
        timezone: record.timezone,
      },
    });
    return this.map(row);
  }

  static createServiceDeps(repo: RemindersRepository): RemindersServiceDeps {
    return {
      getReminder: (guildId, userId, type) => repo.getReminder(guildId, userId, type),
      saveReminder: (record) => repo.saveReminder(record),
    };
  }

  private map(row: any): ReminderRecord {
    return {
      id: row.id,
      guildId: row.guildId,
      userId: row.userId,
      reminderType: row.reminderType as ReminderType,
      enabled: row.enabled,
      quietHoursStart: row.quietHoursStart,
      quietHoursEnd: row.quietHoursEnd,
      lastReminderDate: row.lastReminderDate,
      timezone: row.timezone,
    };
  }
}

export const remindersRepository = new RemindersRepository();
