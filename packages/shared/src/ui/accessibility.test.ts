import { describe, it, expect } from "vitest";
import {
  DEFAULT_USER_PREFERENCES,
  resolveUserPreference,
  resolveReducedMotion,
  TONE_ICONS,
  toneIcon,
  withToneIcon,
  resolveAltText,
  ensureButtonLabel,
  FALLBACK_BUTTON_LABEL,
  type MeaningTone,
} from "./accessibility.js";

describe("reducedMotion preference (default/override)", () => {
  it("defaults ui.reducedMotion to false (animations enabled)", () => {
    expect(DEFAULT_USER_PREFERENCES["ui.reducedMotion"]).toBe(false);
  });

  it("resolves the default when preferences are undefined", () => {
    expect(resolveReducedMotion(undefined)).toBe(false);
  });

  it("resolves the default when preferences are null", () => {
    expect(resolveReducedMotion(null)).toBe(false);
  });

  it("resolves the default when the user has no stored value", () => {
    expect(resolveReducedMotion({})).toBe(false);
  });

  it("respects an explicit opt-in to reduced motion", () => {
    expect(resolveReducedMotion({ "ui.reducedMotion": true })).toBe(true);
  });

  it("respects an explicit opt-out (false)", () => {
    expect(resolveReducedMotion({ "ui.reducedMotion": false })).toBe(false);
  });

  it("falls back to default for a non-boolean stored value", () => {
    expect(
      resolveReducedMotion({ "ui.reducedMotion": "yes" as unknown as boolean }),
    ).toBe(false);
  });

  it("resolveUserPreference resolves arbitrary keys with default fallback", () => {
    expect(resolveUserPreference(undefined, "ui.reducedMotion")).toBe(false);
    expect(resolveUserPreference({ "ui.reducedMotion": true }, "ui.reducedMotion")).toBe(true);
  });
});

describe("colour is never the only cue (tone icons)", () => {
  const tones: MeaningTone[] = ["success", "danger", "warning", "info", "neutral"];

  it("has an icon for every tone", () => {
    for (const tone of tones) {
      expect(TONE_ICONS[tone]).toBeTruthy();
      expect(toneIcon(tone)).toBe(TONE_ICONS[tone]);
    }
  });

  it("pairs distinct tones with distinct icons", () => {
    const icons = tones.map((tone) => toneIcon(tone));
    expect(new Set(icons).size).toBe(icons.length);
  });

  it("withToneIcon prefixes the icon before the text", () => {
    expect(withToneIcon("Saved", "success")).toBe(`${TONE_ICONS.success} Saved`);
    expect(withToneIcon("Failed", "danger")).toBe(`${TONE_ICONS.danger} Failed`);
  });

  it("withToneIcon tolerates empty text", () => {
    expect(withToneIcon("", "info")).toBe(`${TONE_ICONS.info}`.trim());
  });

  it("toneIcon falls back to neutral for an unknown tone", () => {
    expect(toneIcon("bogus" as MeaningTone)).toBe(TONE_ICONS.neutral);
  });
});

describe("image alt text", () => {
  it("returns trimmed alt text when provided", () => {
    expect(resolveAltText("  A cat  ")).toBe("A cat");
  });

  it("uses the fallback when alt text is blank", () => {
    expect(resolveAltText("   ", "Fallback")).toBe("Fallback");
  });

  it("returns null when neither alt text nor fallback is usable", () => {
    expect(resolveAltText(undefined, undefined)).toBeNull();
    expect(resolveAltText("", "  ")).toBeNull();
  });
});

describe("emoji-only button label fallback", () => {
  it("keeps a real label (trimmed)", () => {
    expect(ensureButtonLabel("  Confirm  ", "✅")).toBe("Confirm");
  });

  it("provides a fallback text label for an empty label", () => {
    expect(ensureButtonLabel("", "🎉")).toBe(FALLBACK_BUTTON_LABEL);
  });

  it("provides a fallback text label for a whitespace-only label", () => {
    expect(ensureButtonLabel("   ", "🎉")).toBe(FALLBACK_BUTTON_LABEL);
  });

  it("provides a fallback text label when label is undefined", () => {
    expect(ensureButtonLabel(undefined, "🎉")).toBe(FALLBACK_BUTTON_LABEL);
  });

  it("fallback label is non-empty", () => {
    expect(FALLBACK_BUTTON_LABEL.length).toBeGreaterThan(0);
    expect(ensureButtonLabel("")).toBe(FALLBACK_BUTTON_LABEL);
  });
});