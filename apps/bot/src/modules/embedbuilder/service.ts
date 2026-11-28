// §18.4 Embed builder — pure service layer (no discord.js imports).
// All decision logic lives here so it is unit-testable in isolation.
// Discord glue (EmbedBuilder construction, command handling) lives in index.ts/commands/.
import type { EmbedData, EmbedPreview, SavedEmbed } from "./schemas.js";

const DEFAULT_COLOR = 0x5865f2;

/** Validate an embed data object. Returns { valid, error }. */
export function validateEmbed(embed: EmbedData): { valid: boolean; error: string | null } {
  const hasContent = !!(
    embed?.title ||
    embed?.description ||
    embed?.fields ||
    embed?.image ||
    embed?.thumbnail ||
    embed?.author
  );
  if (!hasContent) {
    return { valid: false, error: "embed:error:empty" };
  }

  if (embed.title && embed.title.length > 256) {
    return { valid: false, error: "embed:error:titleTooLong" };
  }
  if (embed.description && embed.description.length > 4096) {
    return { valid: false, error: "embed:error:descriptionTooLong" };
  }
  if (embed.fields && embed.fields.length > 25) {
    return { valid: false, error: "embed:error:tooManyFields" };
  }
  for (const field of embed.fields ?? []) {
    if (field.name.length > 256) {
      return { valid: false, error: "embed:error:fieldNameTooLong" };
    }
    if (field.value.length > 1024) {
      return { valid: false, error: "embed:error:fieldValueTooLong" };
    }
  }
  if (embed.footer && embed.footer.text.length > 2048) {
    return { valid: false, error: "embed:error:footerTooLong" };
  }
  if (embed.author && embed.author.name.length > 256) {
    return { valid: false, error: "embed:error:authorTooLong" };
  }

  return { valid: true, error: null };
}

/** Build a preview summary of an embed for dashboard display. */
export function buildEmbedPreview(embed: EmbedData): EmbedPreview {
  const validation = validateEmbed(embed);
  return {
    title: embed.title ?? null,
    description: embed.description ?? null,
    color: embed.color ?? null,
    fieldCount: embed.fields?.length ?? 0,
    hasImage: !!embed.image,
    hasFooter: !!embed.footer,
    hasAuthor: !!embed.author,
    timestamp: !!embed.timestamp,
    valid: validation.valid,
    error: validation.error,
  };
}

/** Normalise embed data, applying defaults. */
export function normalizeEmbed(embed: EmbedData): EmbedData {
  return {
    title: embed.title ?? null,
    description: embed.description ?? null,
    color: embed.color ?? DEFAULT_COLOR,
    author: embed.author ?? null,
    fields: embed.fields ?? null,
    footer: embed.footer ?? null,
    image: embed.image ?? null,
    thumbnail: embed.thumbnail ?? null,
    timestamp: embed.timestamp ?? false,
  };
}

/** Create a new saved embed record. */
export function createSavedEmbed(
  input: { guildId: string; name: string; embed: EmbedData; createdBy: string },
  now: Date = new Date(),
): SavedEmbed {
  return {
    name: input.name,
    embed: input.embed,
    guildId: input.guildId,
    createdBy: input.createdBy,
    createdAt: now,
    updatedAt: now,
  };
}

/** Update a saved embed record. */
export function updateSavedEmbed(
  existing: SavedEmbed,
  patch: { name?: string; embed?: EmbedData },
  now: Date = new Date(),
): SavedEmbed {
  return {
    ...existing,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.embed !== undefined ? { embed: patch.embed } : {}),
    updatedAt: now,
  };
}

/** Default colour for embeds. */
export const EMBED_DEFAULT_COLOR = DEFAULT_COLOR;
