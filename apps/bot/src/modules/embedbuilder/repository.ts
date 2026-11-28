// §18.4 Embed builder repository — saved embeds stored in GuildConfig overrides.
import { setOverride, getOverrides, removeOverride } from "../settings/repository.js";
import type { SavedEmbed } from "./schemas.js";

const SAVED_EMBEDS_KEY = "embedbuilder.saved";
const EMBED_SETTINGS_KEY = "embedbuilder.enabled";

export class EmbedBuilderRepository {
  async listSaved(guildId: string): Promise<SavedEmbed[]> {
    const overrides = await getOverrides(guildId);
    const saved = (overrides[SAVED_EMBEDS_KEY] as Record<string, unknown> | undefined) ?? {};
    return Object.values(saved).map((v) => v as SavedEmbed);
  }

  async getSaved(guildId: string, name: string): Promise<SavedEmbed | null> {
    const saved = await this.listSaved(guildId);
    return saved.find((e) => e.name === name) ?? null;
  }

  async saveEmbed(guildId: string, embed: SavedEmbed): Promise<void> {
    const overrides = await getOverrides(guildId);
    const saved = (overrides[SAVED_EMBEDS_KEY] as Record<string, unknown> | undefined) ?? {};
    saved[embed.name] = embed;
    await setOverride(guildId, SAVED_EMBEDS_KEY, saved);
  }

  async removeSaved(guildId: string, name: string): Promise<boolean> {
    const overrides = await getOverrides(guildId);
    const saved = (overrides[SAVED_EMBEDS_KEY] as Record<string, unknown> | undefined) ?? {};
    if (!(name in saved)) return false;
    const { [name]: _removed, ...rest } = saved;
    await setOverride(guildId, SAVED_EMBEDS_KEY, rest);
    return true;
  }

  // ───────────────────────────── Settings ─────────────────────────────

  async getSettings(guildId: string): Promise<boolean> {
    const overrides = await getOverrides(guildId);
    return overrides[EMBED_SETTINGS_KEY] !== false;
  }

  async setSettings(guildId: string, enabled: boolean): Promise<void> {
    if (enabled) {
      await setOverride(guildId, EMBED_SETTINGS_KEY, true);
    } else {
      await removeOverride(guildId, EMBED_SETTINGS_KEY);
    }
  }
}

export const embedBuilderRepository = new EmbedBuilderRepository();
