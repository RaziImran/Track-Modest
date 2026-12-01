import { describe, it, expect } from "vitest";
import {
  loadPersona,
  listPersonaKeys,
  formatPersonaSystemPrompt,
  getRandomCatchphrase,
  DEFAULT_PERSONA_KEY,
  type Persona,
} from "./personas.js";

describe("DEFAULT_PERSONA_KEY", () => {
  it("is friendly_guide", () => {
    expect(DEFAULT_PERSONA_KEY).toBe("friendly_guide");
  });
});

describe("listPersonaKeys", () => {
  it("returns all 5 persona keys", () => {
    const keys = listPersonaKeys();
    expect(keys).toHaveLength(5);
    expect(keys).toContain("friendly_guide");
    expect(keys).toContain("sarcastic_gamer");
    expect(keys).toContain("wise_mentor");
    expect(keys).toContain("anime_mascot");
    expect(keys).toContain("pirate");
  });
});

describe("loadPersona", () => {
  it("returns the friendly_guide persona", () => {
    const p = loadPersona("friendly_guide");
    expect(p).not.toBeNull();
    expect(p!.key).toBe("friendly_guide");
    expect(p!.name).toBe("Friendly Guide");
  });

  it("returns the sarcastic_gamer persona", () => {
    const p = loadPersona("sarcastic_gamer");
    expect(p).not.toBeNull();
    expect(p!.key).toBe("sarcastic_gamer");
    expect(p!.name).toBe("Sarcastic Gamer");
  });

  it("returns the wise_mentor persona", () => {
    const p = loadPersona("wise_mentor");
    expect(p).not.toBeNull();
    expect(p!.key).toBe("wise_mentor");
    expect(p!.name).toBe("Wise Mentor");
  });

  it("returns the anime_mascot persona", () => {
    const p = loadPersona("anime_mascot");
    expect(p).not.toBeNull();
    expect(p!.key).toBe("anime_mascot");
    expect(p!.name).toBe("Anime Mascot");
  });

  it("returns the pirate persona", () => {
    const p = loadPersona("pirate");
    expect(p).not.toBeNull();
    expect(p!.key).toBe("pirate");
    expect(p!.name).toBe("Pirate");
  });

  it("returns null for unknown key", () => {
    expect(loadPersona("nonexistent")).toBeNull();
    expect(loadPersona("")).toBeNull();
  });
});

describe("Persona structure", () => {
  it("friendly_guide has all required fields", () => {
    const p = loadPersona("friendly_guide")! as Persona;
    expect(p.bible.who).toContain("digital spirit");
    expect(p.bible.voice).toContain("Warm");
    expect(p.bible.likes).toContain("Puzzles");
    expect(p.bible.quirks).toContain("nickname");
    expect(p.bible.boundaries).toContain("Never pretends to be human");
    expect(p.speakingStyle).toContain("Warm, helpful");
    expect(p.exampleExchanges).toHaveLength(10);
    expect(p.catchphrases.length).toBeGreaterThanOrEqual(5);
    expect(p.catchphrases.length).toBeLessThanOrEqual(10);
    expect(p.emojiPalette.length).toBeGreaterThan(0);
    expect(p.moodLines.happy).toBeDefined();
    expect(p.moodLines.sad).toBeDefined();
  });

  it("sarcastic_gamer has gamer voice", () => {
    const p = loadPersona("sarcastic_gamer")! as Persona;
    expect(p.bible.voice).toContain("sarcasm");
    expect(p.bible.voice).toContain("gamer");
  });

  it("pirate has pirate voice", () => {
    const p = loadPersona("pirate")! as Persona;
    expect(p.bible.voice).toContain("pirate");
  });
});

describe("formatPersonaSystemPrompt", () => {
  it("includes bible data", () => {
    const p = loadPersona("friendly_guide")! as Persona;
    const prompt = formatPersonaSystemPrompt(p);
    expect(prompt).toContain("You are Nova, Friendly Guide.");
    expect(prompt).toContain("Character bible:");
    expect(prompt).toContain("Who:");
    expect(prompt).toContain("Voice:");
    expect(prompt).toContain("Likes:");
    expect(prompt).toContain("Quirks:");
    expect(prompt).toContain("Boundaries:");
    expect(prompt).toContain("Speaking style:");
    expect(prompt).toContain("Example exchanges:");
    expect(prompt).toContain("Catchphrases (");
    expect(prompt).toContain("Emoji palette:");
    expect(prompt).toContain("Hard rules:");
  });

  it("includes example exchanges", () => {
    const p = loadPersona("pirate")! as Persona;
    const prompt = formatPersonaSystemPrompt(p);
    expect(prompt).toContain("User: Hello Nova!");
    expect(prompt).toContain("Nova: Ahoy there, matey!");
  });

  it("includes catchphrases", () => {
    const p = loadPersona("wise_mentor")! as Persona;
    const prompt = formatPersonaSystemPrompt(p);
    for (const cp of p.catchphrases) {
      expect(prompt).toContain(cp);
    }
  });

  it("is a non-empty string", () => {
    const p = loadPersona("friendly_guide")! as Persona;
    const prompt = formatPersonaSystemPrompt(p);
    expect(typeof prompt).toBe("string");
    expect(prompt.length).toBeGreaterThan(100);
  });
});

describe("getRandomCatchphrase", () => {
  it("returns a catchphrase from the persona's list", () => {
    const p = loadPersona("friendly_guide")! as Persona;
    const cp = getRandomCatchphrase(p);
    expect(cp).not.toBeNull();
    expect(p.catchphrases).toContain(cp);
  });

  it("returns null for empty catchphrases", () => {
    const empty: Persona = {
      key: "test",
      name: "Test",
      bible: { who: "", voice: "", likes: "", quirks: "", boundaries: "" },
      speakingStyle: "",
      exampleExchanges: [],
      catchphrases: [],
      emojiPalette: [],
      moodLines: {
        happy: "", excited: "", thinking: "", sleepy: "", proud: "",
        surprised: "", sad: "", playful: "", cool: "",
      },
    };
    expect(getRandomCatchphrase(empty)).toBeNull();
  });
});
