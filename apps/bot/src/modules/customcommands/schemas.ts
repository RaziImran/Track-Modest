// §18.3 Custom commands & auto-responders — Zod schemas and shared types.
// Persistence: Prisma CustomCommand rows (one row per command/autoresponder).
// Global module settings live in GuildConfig.overrides under "customcommands.*".
import { z } from "zod";

// ───────────────────────────── Enums ─────────────────────────────

export const CustomCommandKindSchema = z.enum(["command", "autoresponder"]);
export type CustomCommandKind = z.infer<typeof CustomCommandKindSchema>;

export const MatchModeSchema = z.enum(["exact", "contains", "startsWith", "regex"]);
export type MatchMode = z.infer<typeof MatchModeSchema>;

// ───────────────────────────── Response payload ─────────────────────────────

// Advanced fields (embed, reactions, ephemeral) are edited in the dashboard;
// the in-Discord modal only sets content. All fields are optional.
export const CustomResponseSchema = z.object({
  content: z.string().max(2000).optional(),
  embed: z.unknown().optional(),
  reactions: z.array(z.string().min(1).max(32)).max(20).optional(),
  ephemeral: z.boolean().optional(),
});
export type CustomResponse = z.infer<typeof CustomResponseSchema>;

// ───────────────────────────── Persisted definition ─────────────────────────────

export interface CustomCommandDef {
  id: number;
  guildId: string;
  trigger: string;
  kind: CustomCommandKind;
  matchMode: MatchMode;
  response: CustomResponse;
  allowedRoles: string[];
  cooldownSec: number;
  uses: number;
  createdBy: string;
  createdAt: Date;
}

// ───────────────────────────── Module settings (overrides) ─────────────────────────────

export const CustomCommandsSettingsSchema = z.object({
  enabled: z.boolean(),
  defaultCooldownSec: z.number().int().min(0).max(3600),
});
export type CustomCommandsSettings = z.infer<typeof CustomCommandsSettingsSchema>;

export const defaultCustomCommandsSettings: CustomCommandsSettings = {
  enabled: true,
  defaultCooldownSec: 30,
};

// ───────────────────────────── Input DTOs ─────────────────────────────

export interface CreateCustomCommandInput {
  guildId: string;
  trigger: string;
  kind: CustomCommandKind;
  matchMode?: MatchMode;
  response: CustomResponse;
  allowedRoles?: string[];
  cooldownSec?: number;
  createdBy: string;
}

// Template variables available to custom-command responses.
// Same as welcome templates plus {args}, {channel}, {random:a|b|c}.
export interface CustomCommandVars {
  user: string;
  username: string;
  server: string;
  memberCount: string;
  memberCountOrdinal: string;
  accountAge: string;
  rulesChannel: string;
  inviter: string;
  args: string;
  channel: string;
}