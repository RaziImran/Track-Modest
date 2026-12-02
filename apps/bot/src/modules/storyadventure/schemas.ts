// §27.6 AI story adventure — Zod validation schemas and shared types.
import { z } from "zod";

export const AdventureStartSchema = z.object({
  guildId: z.string(),
  channelId: z.string(),
  authorId: z.string(),
  theme: z.string().min(1).max(50).optional(),
});

export type AdventureStartInput = z.infer<typeof AdventureStartSchema>;

export const AdventureStateSchema = z.object({
  id: z.string(),
  guildId: z.string(),
  channelId: z.string(),
  authorId: z.string(),
  theme: z.string(),
  step: z.number().int().min(0).max(12),
  summary: z.string(),
  choices: z.array(z.string().max(80)).length(3),
  voteEndsAt: z.number().int(),
  votes: z.record(z.string(), z.number().int().min(0).max(2)),
  ended: z.boolean(),
  createdAt: z.number().int(),
  lastActivityAt: z.number().int(),
});

export type AdventureState = z.infer<typeof AdventureStateSchema>;

export interface AdventureTheme {
  key: string;
  name: string;
  badgeKey: string;
}

export const ADVENTURE_THEMES: readonly AdventureTheme[] = [
  { key: "fantasy", name: "Fantasy", badgeKey: "adventure_fantasy" },
  { key: "sci_fi", name: "Sci-Fi", badgeKey: "adventure_sci_fi" },
  { key: "mystery", name: "Mystery", badgeKey: "adventure_mystery" },
  { key: "horror", name: "Horror", badgeKey: "adventure_horror" },
  { key: "post_apocalyptic", name: "Post-Apocalyptic", badgeKey: "adventure_post_apocalyptic" },
  { key: "steampunk", name: "Steampunk", badgeKey: "adventure_steampunk" },
] as const;

export const ADVENTURE_THEME_KEYS = ADVENTURE_THEMES.map((t) => t.key) as readonly string[];

export const MIN_STEPS = 8;
export const MAX_STEPS = 12;
export const VOTE_DURATION_MS = 30_000;
export const ABANDONED_GAME_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
export const MAX_CHOICE_LENGTH = 80;

export const ADVENTURE_CUSTOM_ID_PREFIX = "storyadventure";

export function buildVoteCustomId(adventureId: string, choiceIndex: number): string {
  return `${ADVENTURE_CUSTOM_ID_PREFIX}:vote:${adventureId}:${choiceIndex}`;
}

export function parseVoteCustomId(id: string): { adventureId: string; choiceIndex: number } | null {
  const parts = id.split(":");
  if (parts.length !== 4) return null;
  const [prefix, action, adventureId, choiceStr] = parts;
  if (prefix !== "storyadventure" || action !== "vote") return null;
  if (!adventureId || !choiceStr) return null;
  const choiceIndex = Number.parseInt(choiceStr, 10);
  if (Number.isNaN(choiceIndex) || choiceIndex < 0 || choiceIndex > 2) return null;
  return { adventureId, choiceIndex };
}

export function isValidTheme(theme: string): boolean {
  return ADVENTURE_THEME_KEYS.includes(theme);
}

export function getThemeByKey(key: string): AdventureTheme | null {
  return ADVENTURE_THEMES.find((t) => t.key === key) ?? null;
}

export function getRandomTheme(rng: () => number = Math.random): AdventureTheme {
  const idx = Math.floor(rng() * ADVENTURE_THEMES.length);
  return ADVENTURE_THEMES[idx]!;
}