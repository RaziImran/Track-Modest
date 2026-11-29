import { z } from "zod";

export const ReminderTypeSchema = z.enum(["daily_reward", "streak_ending", "crops_ready"]);
export type ReminderType = z.infer<typeof ReminderTypeSchema>;

export interface ReminderRecord {
  id: string;
  guildId: string;
  userId: string;
  reminderType: ReminderType;
  enabled: boolean;
  quietHoursStart: number;
  quietHoursEnd: number;
  lastReminderDate: Date | null;
  timezone: string;
}

export interface RemindersServiceDeps {
  getReminder: (_guildId: string, _userId: string, _type: ReminderType) => Promise<ReminderRecord | null>;
  saveReminder: (_record: ReminderRecord) => Promise<ReminderRecord>;
}

export function emptyReminderRecord(guildId: string, userId: string, type: ReminderType): ReminderRecord {
  return {
    id: "",
    guildId,
    userId,
    reminderType: type,
    enabled: false,
    quietHoursStart: 22,
    quietHoursEnd: 8,
    lastReminderDate: null,
    timezone: "UTC",
  };
}
