import { z } from "zod";

export const StarboardSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  channelId: z.string().optional(),
  emoji: z.string().default("⭐"),
  threshold: z.number().int().min(0).default(0),
  allowSelfStar: z.boolean().default(false),
  ignoreNsfw: z.boolean().default(true),
});

export type StarboardSettings = z.infer<typeof StarboardSettingsSchema>;

export const DEFAULT_STARBOARD_SETTINGS: StarboardSettings = {
  enabled: true,
  channelId: undefined,
  emoji: "⭐",
  threshold: 0,
  allowSelfStar: false,
  ignoreNsfw: true,
};

export interface StarboardEntry {
  guildId: string;
  originalMessageId: string;
  starboardMessageId: string;
  stars: number;
}
