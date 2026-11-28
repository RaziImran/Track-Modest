import { z } from "zod";

/** tempvoice.* config overrides (§18.7). */
export const TempVoiceSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  /** Channel id of the "➕ Create a room" join-to-create voice channel. */
  createChannelId: z.string().optional(),
  /** Default user limit applied to new rooms (0 = unlimited). */
  defaultLimit: z.number().int().min(0).max(99).default(0),
});

export type TempVoiceSettings = z.infer<typeof TempVoiceSettingsSchema>;

export const RoomRenameInputSchema = z.object({
  name: z.string().min(1).max(100),
});

export type RoomRenameInput = z.infer<typeof RoomRenameInputSchema>;

export const RoomLimitInputSchema = z.object({
  limit: z.number().int().min(0).max(99),
});

export type RoomLimitInput = z.infer<typeof RoomLimitInputSchema>;

export interface TempVoiceChannelRecord {
  channelId: string;
  guildId: string;
  ownerId: string;
  createdAt: Date;
}