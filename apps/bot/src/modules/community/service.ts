// §16.1 Welcome & goodbye — pure service layer (no discord.js imports).
// Template rendering, raid/verification suppression, and background-image cache.
import type {
  GoodbyeRenderInput,
  GoodbyeRenderResult,
  SuppressReason,
  TemplateVars,
  WelcomeRenderInput,
  WelcomeRenderResult,
  WelcomeSettings,
  GoodbyeSettings,
} from "./schemas.js";

export type {
  WelcomeSettings,
  GoodbyeSettings,
  TemplateVars,
  SuppressReason,
  WelcomeRenderInput,
  WelcomeRenderResult,
  GoodbyeRenderInput,
  GoodbyeRenderResult,
};

// ───────────────────────────── Default templates ─────────────────────────────

const DEFAULT_WELCOME_TEMPLATE =
  "Welcome {user} to {server}! You are member {memberCountOrdinal} ({memberCount}).";

const DEFAULT_GOODBYE_TEMPLATE = "Goodbye {user}. {server} now has {memberCount} members.";

// ───────────────────────────── Formatting helpers ─────────────────────────────

export function formatMemberCount(count: number): string {
  return Math.max(0, Math.trunc(count)).toLocaleString("en-US");
}

export function formatMemberCountOrdinal(count: number): string {
  const n = Math.max(0, Math.trunc(count));
  const rem = n % 100;
  const digit = n % 10;
  const suffix =
    digit === 1 && rem !== 11
      ? "st"
      : digit === 2 && rem !== 12
        ? "nd"
        : digit === 3 && rem !== 13
          ? "rd"
          : "th";
  return `${formatMemberCount(n)}${suffix}`;
}

export function formatAccountAge(days: number): string {
  const d = Math.max(0, Math.trunc(days));
  if (d < 1) return "less than a day";
  return `${d} day${d === 1 ? "" : "s"}`;
}

// ───────────────────────────── Template variables ─────────────────────────────

export function applyTemplateVars(template: string, vars: TemplateVars): string {
  let result = template;
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined || value === null) continue;
    result = result.split(`{${key}}`).join(String(value));
  }
  return result;
}

// ───────────────────────────── Suppression (raid safety, verification gate) ───

export function isUnverified(verificationStatus: string | null | undefined): boolean {
  return verificationStatus !== "verified";
}

export interface SuppressionCheck {
  suppress: boolean;
  reason: SuppressReason;
  waitForVerification: boolean;
}

export function shouldSuppressWelcome(input: {
  welcomeEnabled: boolean;
  waitForVerification: boolean;
  isUnverified: boolean;
  isRaidActive: boolean;
}): SuppressionCheck {
  if (!input.welcomeEnabled) {
    return { suppress: true, reason: "disabled", waitForVerification: false };
  }
  if (input.isRaidActive) {
    return { suppress: true, reason: "raid", waitForVerification: input.waitForVerification };
  }
  if (input.waitForVerification && input.isUnverified) {
    return { suppress: true, reason: "unverified", waitForVerification: true };
  }
  return { suppress: false, reason: null, waitForVerification: input.waitForVerification };
}

// ───────────────────────────── Rendering ─────────────────────────────

function buildWelcomeVars(input: WelcomeRenderInput): TemplateVars {
  const memberCount = formatMemberCount(input.memberCount);
  return {
    user: `<@${input.userId}>`,
    username: input.username,
    server: input.guildName,
    memberCount,
    memberCountOrdinal: formatMemberCountOrdinal(input.memberCount),
    accountAge: formatAccountAge(input.accountAgeDays),
    rulesChannel: input.rulesChannelId ? `<#${input.rulesChannelId}>` : "the rules channel",
    inviter: input.inviterId ? `<@${input.inviterId}>` : "someone",
  };
}

export function renderWelcomeData(input: WelcomeRenderInput): WelcomeRenderResult {
  const { settings } = input;

  const suppression = shouldSuppressWelcome({
    welcomeEnabled: settings.enabled,
    waitForVerification: settings.waitForVerification,
    isUnverified: input.isUnverified,
    isRaidActive: input.isRaidActive,
  });
  if (suppression.suppress) {
    return {
      send: false,
      suppressReason: suppression.reason,
      waitForVerification: suppression.waitForVerification,
      content: "",
      useImageCard: false,
      background: undefined,
      avatarUrl: undefined,
    };
  }

  const vars = buildWelcomeVars(input);
  const content = applyTemplateVars(settings.message ?? DEFAULT_WELCOME_TEMPLATE, vars);

  return {
    send: true,
    suppressReason: null,
    waitForVerification: false,
    content,
    useImageCard: settings.imageCard,
    background: settings.background ?? undefined,
    avatarUrl: input.avatarUrl ?? undefined,
  };
}

function buildGoodbyeVars(input: GoodbyeRenderInput): TemplateVars {
  const memberCount = formatMemberCount(input.memberCount);
  return {
    user: `<@${input.userId}>`,
    username: input.username,
    server: input.guildName,
    memberCount,
    memberCountOrdinal: formatMemberCountOrdinal(input.memberCount),
    accountAge: "",
    rulesChannel: "",
    inviter: "",
  };
}

export function renderGoodbyeData(input: GoodbyeRenderInput): GoodbyeRenderResult {
  const { settings } = input;
  if (!settings.channelId) {
    return { send: false, suppressReason: null, content: "" };
  }
  const vars = buildGoodbyeVars(input);
  const content = applyTemplateVars(settings.message ?? DEFAULT_GOODBYE_TEMPLATE, vars);
  return { send: true, suppressReason: null, content };
}

// ───────────────────────────── Background image cache (memory) ─────────────────────────────

const backgroundCache = new Map<string, Buffer>();

export function getCachedBackground(key: string): Buffer | undefined {
  return backgroundCache.get(key);
}

export function setCachedBackground(key: string, buffer: Buffer): void {
  backgroundCache.set(key, buffer);
}

export function clearBackgroundCache(): void {
  backgroundCache.clear();
}
