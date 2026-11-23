// §16.1 Welcome & goodbye — Zod validation schemas and shared types.
// Settings live in GuildConfig.overrides under "welcome.*" and "goodbye.*" keys.
import { z } from "zod";

export const WelcomeSettingsSchema = z.object({
  enabled: z.boolean(),
  channelId: z.string().min(1).optional().nullable(),
  message: z.string().min(1).max(1024).optional().nullable(),
  imageCard: z.boolean(),
  background: z.string().min(1).max(500).optional().nullable(),
  dm: z.boolean(),
  waitForVerification: z.boolean(),
});
export type WelcomeSettings = z.infer<typeof WelcomeSettingsSchema>;

export const GoodbyeSettingsSchema = z.object({
  channelId: z.string().min(1).optional().nullable(),
  message: z.string().min(1).max(1024).optional().nullable(),
});
export type GoodbyeSettings = z.infer<typeof GoodbyeSettingsSchema>;

export const defaultWelcomeSettings: WelcomeSettings = {
  enabled: false,
  channelId: undefined,
  message: undefined,
  imageCard: true,
  background: undefined,
  dm: false,
  waitForVerification: true,
};

export const defaultGoodbyeSettings: GoodbyeSettings = {
  channelId: undefined,
  message: undefined,
};

export interface TemplateVars {
  user: string; // mention, e.g. <@123>
  username: string;
  server: string;
  memberCount: string; // "1,234"
  memberCountOrdinal: string; // "1,234th"
  accountAge: string;
  rulesChannel: string;
  inviter: string;
}

export type SuppressReason = "disabled" | "raid" | "unverified" | null;

export interface WelcomeRenderInput {
  guildId: string;
  guildName: string;
  memberCount: number;
  userId: string;
  username: string;
  accountAgeDays: number;
  rulesChannelId?: string | null;
  inviterId?: string | null;
  avatarUrl?: string | null;
  settings: WelcomeSettings;
  isUnverified: boolean;
  isRaidActive: boolean;
}

export interface WelcomeRenderResult {
  send: boolean;
  suppressReason: SuppressReason;
  waitForVerification: boolean;
  content: string;
  useImageCard: boolean;
  background: string | undefined;
  avatarUrl: string | undefined;
}

export interface GoodbyeRenderInput {
  guildName: string;
  memberCount: number;
  userId: string;
  username: string;
  settings: GoodbyeSettings;
}

export interface GoodbyeRenderResult {
  send: boolean;
  suppressReason: SuppressReason;
  content: string;
}
