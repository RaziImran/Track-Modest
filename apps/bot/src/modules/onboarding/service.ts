import { TOUR_STEP_COUNT, type TourState } from "./schemas.js";

export function shouldShowTour(state: TourState | null): boolean {
  if (!state) return true;
  return !state.completed;
}

export function advanceStep(state: TourState): TourState {
  const next = Math.min(state.step + 1, TOUR_STEP_COUNT);
  const completed = next >= TOUR_STEP_COUNT;
  return { ...state, step: next, completed };
}

export function skipTour(state: TourState): TourState {
  return { ...state, completed: true };
}

export function isComplete(state: TourState): boolean {
  return state.completed || state.step >= TOUR_STEP_COUNT;
}

export function needsBadgeAward(state: TourState): boolean {
  return isComplete(state) && !state.badgeAwarded;
}

export function needsCoinsAward(state: TourState): boolean {
  return isComplete(state) && !state.coinsAwarded;
}

export function currentStepLabel(state: TourState): string {
  const labels = ["Hub", "Profile", "Nova", "Games"];
  if (state.step >= labels.length) return "Done";
  return labels[state.step] ?? "Hub";
}
