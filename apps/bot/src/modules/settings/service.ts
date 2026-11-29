// §9.5 Settings panel — pure service layer (no discord.js imports).
import {
  describeProfile,
  resolveSetting,
  BASE_TABLE,
  type SizeTier,
  type Strictness,
} from "@modest/config-engine";
import {
  SettingsCategory,
  CATEGORY_SETTINGS,
  CATEGORY_MODULES,
  SETTING_LABELS,
  MODULE_LABELS,
} from "./schemas.js";

export interface SettingEntry {
  path: string;
  label: string;
  value: unknown;
  isCustom: boolean;
  source: "profile" | "custom";
}

export interface CategoryView {
  category: SettingsCategory;
  settings: SettingEntry[];
  modules: Array<{ key: string; label: string; enabled: boolean }>;
  description: string;
}

export interface SettingsServiceDeps {
  getGuildConfig: (guildId: string) => Promise<{
    sizeTier: SizeTier;
    sizeTierLocked: boolean;
    strictness: Strictness;
    modules: Record<string, boolean>;
    overrides: Record<string, unknown>;
    channelOverrides: Record<string, unknown>;
    staffRoles: Record<string, string[]>;
    logChannels: Record<string, string>;
    modLogChannelId: string | null;
  } | null>;
}

export class SettingsService {
  public deps: SettingsServiceDeps;

  constructor(deps: SettingsServiceDeps) {
    this.deps = deps;
  }

  /** Build the category view for a guild. */
  async getCategoryView(
    guildId: string,
    category: SettingsCategory,
  ): Promise<CategoryView | null> {
    const config = await this.deps.getGuildConfig(guildId);
    if (!config) return null;

    const settingKeys = CATEGORY_SETTINGS[category];
    const moduleKeys = CATEGORY_MODULES[category];

    const settings: SettingEntry[] = [];
    for (const key of settingKeys) {
      const value = key in BASE_TABLE ? resolveSetting(
        {
          guildId,
          sizeTier: config.sizeTier,
          sizeTierLocked: config.sizeTierLocked,
          strictness: config.strictness,
          modules: config.modules,
          overrides: config.overrides,
          channelOverrides: config.channelOverrides as Record<string, any>,
          staffRoles: config.staffRoles,
          logChannels: config.logChannels,
          modLogChannelId: config.modLogChannelId ?? undefined,
        },
        key as any,
        { guildId },
      ) : (config.overrides[key] ?? []);
      const isCustom = key in config.overrides;
      settings.push({
        path: key,
        label: SETTING_LABELS[key] ?? key,
        value,
        isCustom,
        source: isCustom ? "custom" : "profile",
      });
    }

    const modules = moduleKeys.map((key) => ({
      key,
      label: MODULE_LABELS[key] ?? key,
      enabled: !!config.modules[key],
    }));

    const descriptions: Record<SettingsCategory, string> = {
      General: "Core server settings like size tier and strictness.",
      Protection: "Anti-nuke and verification settings.",
      AutoMod: "Automated moderation rules for spam, mentions, links, and more.",
      Logging: "Audit log verbosity and channels.",
      Welcome: "Welcome messages and auto-roles for new members.",
      Roles: "Staff role assignments for moderation commands.",
      Reputation: "Reputation and warning settings.",
      XP: "Experience and leveling system settings.",
      Nova: "AI companion settings.",
      "Economy & Games": "Economy, wallets, and server games.",
      Tickets: "Support ticket system settings.",
      Modmail: "Modmail (DM-to-thread relay) settings.",
      Starboard: "Starboard settings.",
      Giveaways: "Giveaway settings.",
      Polls: "Poll creation and voting settings.",
      Birthdays: "Birthday announcement and role settings.",
      Suggestions: "Suggestion system settings.",
      "Custom Commands": "Custom commands and auto-responder settings.",
      "Temp Voice": "Temporary voice channel settings.",
      "Embed Builder": "Embed builder settings.",
      "Scheduled Messages": "Scheduled and recurring message settings.",
      "Sticky Messages": "Sticky message settings.",
      "Social Feeds": "Social feed (YouTube, Twitch, RSS, Reddit) settings.",
      "Onboarding Tour": "New member onboarding tour settings.",
      "Webhooks": "Outgoing webhook delivery settings.",
      "Backups": "Server backup and restore settings.",
      "Analytics": "Analytics and weekly health report settings.",
      "Friends": "Friends and gifting settings.",
      "Season Pass": "Season pass tier and reward settings.",
      "Collections": "Badge and item collection tracking settings.",
      "Streaks": "Daily, Nova, and quest streak settings.",
      "Reminders": "Opt-in DM reminders and quiet hours.",
      "Guardrails": "Engagement safety: drop odds display, break reminders, leaderboard and DM opt-outs.",
      "Profile": "Profile card and badge collection settings.",
      Advanced: "Custom overrides, channel overrides, and reset options.",
    };

    return {
      category,
      settings,
      modules,
      description: descriptions[category],
    };
  }

  /** Compute the profile preview lines for a guild's current size/strictness. */
  getPreviewLines(sizeTier: SizeTier, strictness: Strictness): string[] {
    return describeProfile(sizeTier, strictness, "en");
  }
}
