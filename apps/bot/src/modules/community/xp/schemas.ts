// §16.4 XP & levels — Zod validation schemas and shared types.
// XP settings live in GuildConfig.overrides under "xp.*" keys.
import { z } from "zod";

export const XpSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  noXpChannels: z.array(z.string()).default([]),
  multipliers: z.record(z.string(), z.number()).default({}),
  eventMultiplier: z.number().min(0).default(1),
  announce: z.enum(["same", "channel", "dm", "off"]).default("same"),
  stackRoles: z.boolean().default(true),
  voiceEnabled: z.boolean().default(true),
});
export type XpSettings = z.infer<typeof XpSettingsSchema>;

export const defaultXpSettings: XpSettings = {
  enabled: true,
  noXpChannels: [],
  multipliers: {},
  eventMultiplier: 1,
  announce: "same",
  stackRoles: true,
  voiceEnabled: true,
};

export const XpAwardInputSchema = z.object({
  guildId: z.string(),
  userId: z.string(),
  amount: z.number().int(),
  source: z.enum(["text", "voice"]),
});
export type XpAwardInput = z.infer<typeof XpAwardInputSchema>;

export interface XpAwardResult {
  xpAdded: number;
  totalXp: number;
  level: number;
  leveledUp: boolean;
  oldLevel: number;
  newLevel: number;
  xpForNext: number;
}

export interface LevelUpInfo {
  guildId: string;
  userId: string;
  oldLevel: number;
  newLevel: number;
  totalXp: number;
}

export interface LeaderboardEntry {
  userId: string;
  xp: number;
  level: number;
  voiceMinutes: number;
}

export interface XpRepositoryDeps {
  redisUrl: string;
}
