import { describe, it, expect } from "vitest";
import { shouldShowTour, advanceStep, skipTour, isComplete, needsBadgeAward, needsCoinsAward, currentStepLabel } from "./service.js";
import type { TourState } from "./schemas.js";

const base: TourState = { guildId: "g", userId: "u", step: 0, completed: false, badgeAwarded: false, coinsAwarded: false };

describe("onboarding service", () => {
  it("shouldShowTour true for null", () => expect(shouldShowTour(null)).toBe(true));
  it("shouldShowTour false when completed", () => expect(shouldShowTour({ ...base, completed: true })).toBe(false));
  it("advance increments", () => expect(advanceStep(base).step).toBe(1));
  it("advance caps at 4 and completes", () => {
    const s = { ...base, step: 3 };
    const r = advanceStep(s);
    expect(r.step).toBe(4);
    expect(r.completed).toBe(true);
  });
  it("skip marks completed", () => expect(skipTour(base).completed).toBe(true));
  it("isComplete", () => {
    expect(isComplete(base)).toBe(false);
    expect(isComplete({ ...base, completed: true })).toBe(true);
    expect(isComplete({ ...base, step: 4 })).toBe(true);
  });
  it("needsBadgeAward", () => {
    const done = { ...base, step: 4, completed: true };
    expect(needsBadgeAward(done)).toBe(true);
    expect(needsBadgeAward({ ...done, badgeAwarded: true })).toBe(false);
  });
  it("needsCoinsAward", () => {
    const done = { ...base, step: 4, completed: true };
    expect(needsCoinsAward(done)).toBe(true);
    expect(needsCoinsAward({ ...done, coinsAwarded: true })).toBe(false);
  });
  it("currentStepLabel", () => {
    expect(currentStepLabel(base)).toBe("Hub");
    expect(currentStepLabel({ ...base, step: 4 })).toBe("Done");
  });
});
