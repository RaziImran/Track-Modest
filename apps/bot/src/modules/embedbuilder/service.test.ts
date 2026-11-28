// §18.4 Embed builder — service unit tests (pure, no discord.js).
import { describe, it, expect } from "vitest";
import {
  validateEmbed,
  buildEmbedPreview,
  normalizeEmbed,
  createSavedEmbed,
  updateSavedEmbed,
  EMBED_DEFAULT_COLOR,
} from "./service.js";
import type { EmbedData } from "./schemas.js";

describe("Embed Builder Service", () => {
  const baseEmbed: EmbedData = {
    title: "Test Embed",
    description: "This is a test embed",
    color: 0x5865f2,
    fields: [{ name: "Field 1", value: "Value 1", inline: true }],
    footer: { text: "Footer text" },
    timestamp: true,
  };

  describe("validateEmbed", () => {
    it("accepts a valid embed", () => {
      const result = validateEmbed(baseEmbed);
      expect(result.valid).toBe(true);
      expect(result.error).toBeNull();
    });

    it("rejects an empty embed", () => {
      const result = validateEmbed({});
      expect(result.valid).toBe(false);
      expect(result.error).toBe("embed:error:empty");
    });

    it("rejects title too long", () => {
      const result = validateEmbed({ ...baseEmbed, title: "x".repeat(257) });
      expect(result.valid).toBe(false);
      expect(result.error).toBe("embed:error:titleTooLong");
    });

    it("rejects description too long", () => {
      const result = validateEmbed({ ...baseEmbed, description: "x".repeat(4097) });
      expect(result.valid).toBe(false);
      expect(result.error).toBe("embed:error:descriptionTooLong");
    });

    it("rejects too many fields", () => {
      const manyFields = Array.from({ length: 26 }, (_, i) => ({ name: `F${i}`, value: `V${i}` }));
      const result = validateEmbed({ ...baseEmbed, fields: manyFields });
      expect(result.valid).toBe(false);
      expect(result.error).toBe("embed:error:tooManyFields");
    });

    it("rejects field name too long", () => {
      const result = validateEmbed({ ...baseEmbed, fields: [{ name: "x".repeat(257), value: "v" }] });
      expect(result.valid).toBe(false);
      expect(result.error).toBe("embed:error:fieldNameTooLong");
    });

    it("rejects field value too long", () => {
      const result = validateEmbed({ ...baseEmbed, fields: [{ name: "n", value: "x".repeat(1025) }] });
      expect(result.valid).toBe(false);
      expect(result.error).toBe("embed:error:fieldValueTooLong");
    });

    it("rejects footer too long", () => {
      const result = validateEmbed({ ...baseEmbed, footer: { text: "x".repeat(2049) } });
      expect(result.valid).toBe(false);
      expect(result.error).toBe("embed:error:footerTooLong");
    });

    it("rejects author name too long", () => {
      const result = validateEmbed({ ...baseEmbed, author: { name: "x".repeat(257) } });
      expect(result.valid).toBe(false);
      expect(result.error).toBe("embed:error:authorTooLong");
    });
  });

  describe("buildEmbedPreview", () => {
    it("builds a preview from a valid embed", () => {
      const preview = buildEmbedPreview(baseEmbed);
      expect(preview.valid).toBe(true);
      expect(preview.title).toBe("Test Embed");
      expect(preview.description).toBe("This is a test embed");
      expect(preview.fieldCount).toBe(1);
      expect(preview.hasFooter).toBe(true);
      expect(preview.timestamp).toBe(true);
      expect(preview.error).toBeNull();
    });

    it("marks invalid embeds as invalid", () => {
      const preview = buildEmbedPreview({ title: "x".repeat(300) });
      expect(preview.valid).toBe(false);
      expect(preview.error).toBe("embed:error:titleTooLong");
    });

    it("handles empty embed", () => {
      const preview = buildEmbedPreview({});
      expect(preview.valid).toBe(false);
      expect(preview.error).toBe("embed:error:empty");
    });
  });

  describe("normalizeEmbed", () => {
    it("applies defaults to missing fields", () => {
      const result = normalizeEmbed({ title: "Hello" });
      expect(result.title).toBe("Hello");
      expect(result.description).toBeNull();
      expect(result.color).toBe(EMBED_DEFAULT_COLOR);
      expect(result.author).toBeNull();
      expect(result.fields).toBeNull();
      expect(result.footer).toBeNull();
      expect(result.image).toBeNull();
      expect(result.thumbnail).toBeNull();
      expect(result.timestamp).toBe(false);
    });

    it("preserves existing values", () => {
      const result = normalizeEmbed(baseEmbed);
      expect(result.title).toBe("Test Embed");
      expect(result.color).toBe(0x5865f2);
      expect(result.timestamp).toBe(true);
    });
  });

  describe("createSavedEmbed", () => {
    it("creates a saved embed record with timestamps", () => {
      const now = new Date("2024-01-15T10:30:00Z");
      const result = createSavedEmbed(
        { guildId: "g1", name: "welcome", embed: baseEmbed, createdBy: "u1" },
        now,
      );
      expect(result.name).toBe("welcome");
      expect(result.guildId).toBe("g1");
      expect(result.createdBy).toBe("u1");
      expect(result.createdAt).toEqual(now);
      expect(result.updatedAt).toEqual(now);
    });
  });

  describe("updateSavedEmbed", () => {
    it("updates fields and sets updatedAt", () => {
      const existing: any = {
        name: "old",
        embed: { title: "Old" },
        guildId: "g1",
        createdBy: "u1",
        createdAt: new Date("2024-01-01"),
        updatedAt: new Date("2024-01-01"),
      };
      const now = new Date("2024-01-15");
      const result = updateSavedEmbed(existing, { name: "new", embed: { title: "New" } }, now);
      expect(result.name).toBe("new");
      expect(result.embed.title).toBe("New");
      expect(result.updatedAt).toEqual(now);
      expect(result.createdAt).toEqual(existing.createdAt);
    });

    it("partial update keeps existing values", () => {
      const existing: any = {
        name: "old",
        embed: { title: "Old" },
        guildId: "g1",
        createdBy: "u1",
        createdAt: new Date("2024-01-01"),
        updatedAt: new Date("2024-01-01"),
      };
      const result = updateSavedEmbed(existing, { name: "new" }, new Date());
      expect(result.name).toBe("new");
      expect(result.embed.title).toBe("Old");
    });
  });

  describe("image and thumbnail validation", () => {
    it("accepts valid image URL", () => {
      const result = validateEmbed({ image: { url: "https://example.com/image.png" } });
      expect(result.valid).toBe(true);
    });

    it("accepts valid thumbnail URL", () => {
      const result = validateEmbed({ thumbnail: { url: "https://example.com/thumb.png" } });
      expect(result.valid).toBe(true);
    });

    it("includes image/thumbnail in preview", () => {
      const preview = buildEmbedPreview({ image: { url: "https://example.com/image.png" }, thumbnail: { url: "https://example.com/thumb.png" } });
      expect(preview.hasImage).toBe(true);
      expect(preview.valid).toBe(true);
    });

    it("includes author in preview", () => {
      const preview = buildEmbedPreview({ author: { name: "Author" } });
      expect(preview.hasAuthor).toBe(true);
      expect(preview.valid).toBe(true);
    });
  });

  describe("EMBED_DEFAULT_COLOR", () => {
    it("exports the default color constant", () => {
      expect(EMBED_DEFAULT_COLOR).toBe(0x5865f2);
    });
  });
});
