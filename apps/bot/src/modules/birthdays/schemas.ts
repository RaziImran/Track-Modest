// §17.2 Birthdays — Zod schemas for settings and data shapes.
import { z } from "zod";

export const BirthdaySettingsSchema = z.object({
  enabled: z.boolean().default(false),
  channelId: z.string().optional(),
  roleId: z.string().optional(),
  announceEnabled: z.boolean().default(true),
  coinGiftAmount: z.number().int().min(0).default(0),
});

export type BirthdaySettings = z.infer<typeof BirthdaySettingsSchema>;

export const defaultBirthdaySettings: BirthdaySettings = {
  enabled: false,
  channelId: undefined,
  roleId: undefined,
  announceEnabled: true,
  coinGiftAmount: 0,
};

export interface MemberBirthdayData {
  userId: string;
  birthday: string; // "MM-DD"
  timezone: string | null;
}

export interface UpcomingBirthday {
  userId: string;
  daysUntil: number;
  date: Date; // The next occurrence date in UTC
}

export const SetBirthdaySchema = z.object({
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
});

export type SetBirthdayInput = z.infer<typeof SetBirthdaySchema>;

export const TimezoneSchema = z.object({
  timezone: z.string().min(1),
});

export type TimezoneInput = z.infer<typeof TimezoneSchema>;