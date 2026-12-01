export type ModuleName =
  | "setup"
  | "config"
  | "moderation"
  | "automod"
  | "antiraid"
  | "logging"
  | "reputation"
  | "rep"
  | "xp"
  | "companion"
  | "community"
  | "customcommands"
  | "economy"
  | "friends"
  | "games"
  | "tickets"
  | "modmail"
  | "birthdays"
  | "starboard"
  | "giveaways"
  | "polls"
  | "suggestions"
  | "tempvoice"
  | "embedbuilder"
  | "scheduledmessages"
  | "stickymessages"
  | "socialfeeds"
  | "onboarding"
  | "webhooks"
  | "backups"
  | "analytics"
  | "collections"
  | "streaks"
  | "reminders"
  | "guardrails"
  | "profile"
  | "nova"
  | "copilot"
  | "core" | "seasonpass" | "privacy" | "premium";

export interface CommandContext {
  interaction: unknown;
  config: unknown;
  staffLevel: "none" | "helper" | "moderator" | "admin" | "owner";
  t: (key: string, params?: Record<string, unknown>) => string;
  success: (message: string, ctx?: unknown) => Promise<void>;
  error: (message: string, ctx?: unknown) => Promise<void>;
  confirm: (message: string, ctx?: unknown) => Promise<boolean>;
}

export interface BotCommand {
  data: { name: string; toJSON: () => unknown };
  module: ModuleName;
  defaultMemberPermissions?: unknown;
  botPermissions?: unknown[];
  staffLevel?: "none" | "helper" | "moderator" | "admin" | "owner";
  cooldownSeconds?: number;
  defer?: "ephemeral" | "public" | false;
  execute(ctx: CommandContext): Promise<void>;
  autocomplete?(ctx: unknown): Promise<void>;
}
