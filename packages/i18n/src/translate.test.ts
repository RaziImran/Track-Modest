import { describe, expect, it } from "vitest";
import { translate } from "./translate.js";

describe("translate", () => {
  it("resolves a namespaced message", () => {
    expect(translate("giveaways:alreadyEnded")).toBe("This giveaway has ended.");
  });

  it("resolves nested keys and interpolates parameters", () => {
    expect(translate("giveaways:requirementFailed:accountAge")).toBe("Your account is too new.");
    expect(translate("giveaways:started", { id: "42" })).toBe("Giveaway started (id: 42)");
  });

  it("keeps an unknown key visible for diagnosis", () => {
    expect(translate("unknown:message")).toBe("unknown:message");
  });
});
