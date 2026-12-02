// §27.6 AI story adventure — pure service layer (NO discord.js imports, NO direct Redis/AI).
import { z } from "zod";
import {
  AdventureState,
  ADVENTURE_THEMES,
  MIN_STEPS,
  MAX_STEPS,
  VOTE_DURATION_MS,
  ABANDONED_GAME_TIMEOUT_MS,
  MAX_CHOICE_LENGTH,
  isValidTheme,
  getThemeByKey,
  getRandomTheme,
} from "./schemas.js";

// ───────────────────────────── AI Response Schema ─────────────────────────────

const AIStoryResponseSchema = z.object({
  narrative: z.string().max(1500),
  choices: z.array(z.string().max(MAX_CHOICE_LENGTH)).length(3),
  isEnding: z.boolean().default(false),
  endingSummary: z.string().max(500).optional().nullable(),
});

export type AIStoryResponse = z.infer<typeof AIStoryResponseSchema>;

export function parseAIStoryResponse(json: unknown): AIStoryResponse | null {
  const parsed = AIStoryResponseSchema.safeParse(json);
  if (!parsed.success) return null;
  const data = parsed.data;
  // Validate choices are exactly 3 and non-empty
  if (data.choices.length !== 3 || data.choices.some((c) => c.trim().length === 0)) {
    return null;
  }
  return data;
}

// ───────────────────────────── Service Types ─────────────────────────────

export interface StoryAdventureDeps {
  /** Check if guild has AI budget available for one more call. */
  checkBudget: (guildId: string) => Promise<{ allowed: boolean; remaining: number }>;
  /** Generate story step via AI. Returns parsed response or null on failure. */
  generateStep: (input: GenerateStepInput) => Promise<AIStoryResponse | null>;
  /** Record the ending badge for the user. */
  grantBadge: (guildId: string, userId: string, badgeKey: string) => Promise<{ granted: boolean; alreadyHad: boolean }>;
}

export interface GenerateStepInput {
  guildId: string;
  channelId: string;
  theme: string;
  step: number;
  maxSteps: number;
  summary: string;
  previousChoices: string[];
}

export interface CreateAdventureInput {
  id: string;
  guildId: string;
  channelId: string;
  authorId: string;
  theme: string;
  now: number;
}

export interface VoteResult {
  ok: boolean;
  reason?: "not-active" | "expired" | "ended" | "invalid-choice";
  winningChoice?: number;
  votes?: Record<number, number>;
  tieBroken?: boolean;
}

export interface StepResult {
  ok: boolean;
  reason?: "budget" | "ai-failed" | "ended" | "expired";
  state?: AdventureState;
  isEnding?: boolean;
  endingSummary?: string;
  badgeKey?: string;
}

// ───────────────────────────── Pure Service Functions ─────────────────────────────

/** Create a fresh adventure state. */
export function createAdventure(input: CreateAdventureInput): AdventureState {
  return {
    id: input.id,
    guildId: input.guildId,
    channelId: input.channelId,
    authorId: input.authorId,
    theme: input.theme,
    step: 0,
    summary: "",
    choices: [],
    voteEndsAt: 0,
    votes: { "0": 0, "1": 0, "2": 0 },
    ended: false,
    createdAt: input.now,
    lastActivityAt: input.now,
  };
}

/** Check if adventure has been abandoned (no activity past timeout). */
export function isAdventureExpired(state: AdventureState, now: number): boolean {
  return !state.ended && now - state.lastActivityAt > ABANDONED_GAME_TIMEOUT_MS;
}

/** Check if voting period has ended. */
export function isVoteExpired(state: AdventureState, now: number): boolean {
  return now >= state.voteEndsAt;
}

/** Tally votes and determine winner. Returns winning choice index (0-2) and tie info. */
export function tallyVotes(votes: Record<string, number>): { winner: number; tieBroken: boolean; tallies: Record<number, number> } {
  const tallies: Record<number, number> = { 0: 0, 1: 0, 2: 0 };
  for (const [choiceStr, count] of Object.entries(votes)) {
    const idx = Number.parseInt(choiceStr, 10);
    if (idx >= 0 && idx <= 2) {
      tallies[idx] = count;
    }
  }
  const maxVotes = Math.max(tallies[0]!, tallies[1]!, tallies[2]!);
  const winners = [0, 1, 2].filter((i) => tallies[i] === maxVotes);
  const winner = winners[0]!; // Deterministic: first option wins ties
  return { winner, tieBroken: winners.length > 1, tallies };
}

/** Record a vote. Pure: returns new state. */
export function recordVote(state: AdventureState, _userId: string, choiceIndex: number, now: number): { state: AdventureState; result: VoteResult } {
  if (state.ended) return { state, result: { ok: false, reason: "ended" } };
  if (isAdventureExpired(state, now)) return { state, result: { ok: false, reason: "expired" } };
  if (isVoteExpired(state, now)) return { state, result: { ok: false, reason: "expired" } };
  if (choiceIndex < 0 || choiceIndex > 2) return { state, result: { ok: false, reason: "invalid-choice" } };

  const key = String(choiceIndex);
  const newVotes = { ...state.votes, [key]: (state.votes[key] ?? 0) + 1 };
  const newState: AdventureState = {
    ...state,
    votes: newVotes,
    lastActivityAt: now,
  };

  return {
    state: newState,
    result: { ok: true, winningChoice: choiceIndex, votes: newVotes as Record<number, number> },
  };
}

/** Process vote tally and advance to next step. Pure: returns new state and result. */
export function processVoteTally(
  state: AdventureState,
  now: number,
  deps: Pick<StoryAdventureDeps, "checkBudget" | "generateStep" | "grantBadge">,
): Promise<StepResult> {
  if (state.ended) return Promise.resolve({ ok: false, reason: "ended" });
  if (isAdventureExpired(state, now)) return Promise.resolve({ ok: false, reason: "expired" });

  const { winner, tieBroken: _tieBroken, tallies: _tallies } = tallyVotes(state.votes);
  const chosenChoice = state.choices[winner] ?? "";

  // Build new summary
  const newSummary = state.summary
    ? `${state.summary} The group chose: "${chosenChoice}".`
    : `The adventure began. The group chose: "${chosenChoice}".`;

  const nextStep = state.step + 1;
  const maxSteps = Math.floor(Math.random() * (MAX_STEPS - MIN_STEPS + 1)) + MIN_STEPS;

  // Check if this was the final step
  if (nextStep >= maxSteps) {
    // Generate ending
    return generateEnding(state, newSummary, nextStep, maxSteps, deps);
  }

  // Generate next step
  return generateNextStep(state, newSummary, nextStep, maxSteps, deps);
}

/** Generate the next story step via AI. */
async function generateNextStep(
  state: AdventureState,
  summary: string,
  step: number,
  maxSteps: number,
  deps: Pick<StoryAdventureDeps, "checkBudget" | "generateStep">,
): Promise<StepResult> {
  const budget = await deps.checkBudget(state.guildId);
  if (!budget.allowed) {
    return { ok: false, reason: "budget" };
  }

  const aiResult = await deps.generateStep({
    guildId: state.guildId,
    channelId: state.channelId,
    theme: state.theme,
    step,
    maxSteps,
    summary,
    previousChoices: state.choices,
  });

  if (!aiResult) {
    return { ok: false, reason: "ai-failed" };
  }

  const voteEndsAt = Date.now() + VOTE_DURATION_MS;
  const newState: AdventureState = {
    ...state,
    step,
    summary,
    choices: aiResult.choices,
    voteEndsAt,
    votes: { "0": 0, "1": 0, "2": 0 },
    lastActivityAt: Date.now(),
  };

  return { ok: true, state: newState, isEnding: false };
}

/** Generate the ending via AI and grant badge. */
async function generateEnding(
  state: AdventureState,
  summary: string,
  step: number,
  maxSteps: number,
  deps: Pick<StoryAdventureDeps, "checkBudget" | "generateStep" | "grantBadge">,
): Promise<StepResult> {
  const budget = await deps.checkBudget(state.guildId);
  if (!budget.allowed) {
    return { ok: false, reason: "budget" };
  }

  // Generate ending with isEnding=true
  const aiResult = await deps.generateStep({
    guildId: state.guildId,
    channelId: state.channelId,
    theme: state.theme,
    step,
    maxSteps,
    summary,
    previousChoices: state.choices,
  });

  if (!aiResult) {
    return { ok: false, reason: "ai-failed" };
  }

  const theme = getThemeByKey(state.theme);
  const badgeKey = theme?.badgeKey ?? `adventure_${state.theme}`;

  // Grant badge to author (and optionally participants - for now just author)
  await deps.grantBadge(state.guildId, state.authorId, badgeKey);

  const newState: AdventureState = {
    ...state,
    step,
    summary: aiResult.endingSummary ?? summary,
    choices: [],
    voteEndsAt: 0,
    votes: {},
    ended: true,
    lastActivityAt: Date.now(),
  };

  return {
    ok: true,
    state: newState,
    isEnding: true,
    endingSummary: aiResult.endingSummary ?? "The adventure concludes.",
    badgeKey,
  };
}

/** Validate theme and return normalized theme key. */
export function validateTheme(theme?: string): string {
  if (!theme) return getRandomTheme().key;
  if (isValidTheme(theme)) return theme;
  return getRandomTheme().key;
}

/** Build system prompt for AI story generation. */
export function buildStoryPrompt(input: GenerateStepInput): string {
  const isEnding = input.step >= input.maxSteps - 1;
  const theme = ADVENTURE_THEMES.find((t) => t.key === input.theme)?.name ?? input.theme;

  const lines = [
    `You are Nova, narrating a collaborative ${theme} story adventure.`,
    `Current step: ${input.step + 1} of ${input.maxSteps}.`,
    `Story so far: ${input.summary || "(beginning)"}`,
    `Previous choices: ${input.previousChoices.join("; ") || "none"}`,
    "",
    "Hard rules:",
    "- Content must be 13+ (no sexual content, extreme violence, hate speech, or illegal acts).",
    "- No real people, copyrighted characters, or commercial IP.",
    "- Keep narration under 1500 characters.",
    "- Choices must be under 80 characters each.",
    "- Exactly 3 distinct choices.",
    "",
    isEnding
      ? "This is the FINAL step. Provide a satisfying conclusion (endingSummary) and 3 dummy choices (they won't be shown). Set isEnding: true."
      : "Provide the next scene and exactly 3 meaningful choices for the players to vote on. Set isEnding: false.",
    "",
    "Return ONLY valid JSON matching this schema:",
    JSON.stringify(AIStoryResponseSchema.shape, null, 2),
  ];

  return lines.join("\n");
}

/** Build AI request contents. */
export function buildStoryContents(input: GenerateStepInput): Array<{ type: "text"; text: string }> {
  return [{ type: "text", text: `Theme: ${input.theme}\nStep: ${input.step + 1}/${input.maxSteps}\nSummary: ${input.summary || "(beginning)"}\nPrevious choices: ${input.previousChoices.join("; ") || "none"}` }];
}

// ───────────────────────────── Exported for tests ─────────────────────────────

export { AIStoryResponseSchema };