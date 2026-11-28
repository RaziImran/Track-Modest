// §18.4 Embed builder — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

// A single embed field
export const EmbedFieldSchema = z.object({
  name: z.string().min(1).max(256),
  value: z.string().min(1).max(1024),
  inline: z.boolean().optional(),
});
export type EmbedField = z.infer<typeof EmbedFieldSchema>;

// The embed data structure (stored and built into EmbedBuilder in the Discord layer)
export const EmbedDataSchema = z.object({
  title: z.string().min(1).max(256).optional().nullable(),
  description: z.string().min(1).max(4096).optional().nullable(),
  color: z.number().int().min(0).max(0xffffff).optional().nullable(),
  author: z
    .object({
      name: z.string().min(1).max(256),
      url: z.string().url().optional().nullable(),
      icon_url: z.string().url().optional().nullable(),
    })
    .optional()
    .nullable(),
  fields: z.array(EmbedFieldSchema).max(25).optional().nullable(),
  footer: z
    .object({
      text: z.string().min(1).max(2048),
      icon_url: z.string().url().optional().nullable(),
    })
    .optional()
    .nullable(),
  image: z.object({ url: z.string().url() }).optional().nullable(),
  thumbnail: z.object({ url: z.string().url() }).optional().nullable(),
  timestamp: z.boolean().optional(),
});
export type EmbedData = z.infer<typeof EmbedDataSchema>;

// A saved embed (persisted in GuildConfig overrides under embedbuilder.saved.<name>)
export interface SavedEmbed {
  name: string;
  embed: EmbedData;
  guildId: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

// Module settings
export const EmbedBuilderSettingsSchema = z.object({
  enabled: z.boolean().default(true),
});
export type EmbedBuilderSettings = z.infer<typeof EmbedBuilderSettingsSchema>;

export const defaultEmbedBuilderSettings: EmbedBuilderSettings = {
  enabled: true,
};

// Input for creating/updating a saved embed
export const SaveEmbedInputSchema = z.object({
  guildId: z.string().min(1),
  name: z.string().min(1).max(64),
  embed: EmbedDataSchema,
});
export type SaveEmbedInput = z.infer<typeof SaveEmbedInputSchema>;

// Result of building an embed description for preview
export interface EmbedPreview {
  title: string | null;
  description: string | null;
  color: number | null;
  fieldCount: number;
  hasImage: boolean;
  hasFooter: boolean;
  hasAuthor: boolean;
  timestamp: boolean;
  valid: boolean;
  error: string | null;
}
