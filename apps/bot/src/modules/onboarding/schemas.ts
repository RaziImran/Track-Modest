import { z } from "zod";

export const TOUR_STEPS = ["Hub", "Profile", "Nova", "Games"] as const;
export const TOUR_STEP_COUNT = 4;

export const TourStateSchema = z.object({
  guildId: z.string(),
  userId: z.string(),
  step: z.number().int().min(0).max(TOUR_STEP_COUNT).default(0),
  completed: z.boolean().default(false),
  badgeAwarded: z.boolean().default(false),
  coinsAwarded: z.boolean().default(false),
});

export type TourState = z.infer<typeof TourStateSchema>;

export const DEFAULT_TOUR_STATE: Omit<TourState, "guildId" | "userId"> = {
  step: 0,
  completed: false,
  badgeAwarded: false,
  coinsAwarded: false,
};
