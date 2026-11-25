import { z } from "zod";

export const GiveawayRequirementsSchema = z.object({
  requiredRole: z.string().optional(),
  minLevel: z.number().int().min(0).optional(),
  minRep: z.number().int().min(0).optional(),
  minAccountAgeDays: z.number().int().min(0).optional(),
});

export type GiveawayRequirements = z.infer<typeof GiveawayRequirementsSchema>;

export const GiveawayCreateInputSchema = z.object({
  prize: z.string().min(1).max(256),
  duration: z.string().min(1),
  winners: z.number().int().min(1).max(20),
  requiredRole: z.string().optional(),
  minLevel: z.number().int().min(0).optional(),
  minRep: z.number().int().min(0).optional(),
  minAccountAgeDays: z.number().int().min(0).optional(),
});

export type GiveawayCreateInput = z.infer<typeof GiveawayCreateInputSchema>;

export const GiveawaySettingsSchema = z.object({
  enabled: z.boolean().default(true),
  antiAltMinAge: z.number().int().min(0).default(7),
});

export type GiveawaySettings = z.infer<typeof GiveawaySettingsSchema>;

export interface GiveawayRecord {
  id: string;
  guildId: string;
  channelId: string;
  messageId: string;
  hostId: string;
  prize: string;
  winnerCount: number;
  requirements: GiveawayRequirements;
  entrants: string[];
  winners: string[];
  endsAt: Date;
  ended: boolean;
  createdAt: Date;
}
