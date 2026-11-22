// §20 Reputation — Zod validation schemas and shared types.
import { z } from "zod";

export const RepSourceSchema = z.enum([
  "activity",
  "thanks",
  "helper",
  "streak",
  "suggestion",
  "quest",
  "event",
  "voice",
  "staff",
  "penalty_undo",
]);
export type RepSource = z.infer<typeof RepSourceSchema>;

export const RepRankSchema = z.enum([
  "newcomer",
  "member",
  "regular",
  "trusted",
  "legend",
  "at_risk",
]);
export type RepRank = z.infer<typeof RepRankSchema>;

export const RepAwardInputSchema = z.object({
  guildId: z.string(),
  userId: z.string(),
  source: RepSourceSchema,
  baseAmount: z.number().int(),
  ref: z.string().optional(),
});
export type RepAwardInput = z.infer<typeof RepAwardInputSchema>;

export interface RepAwardResult {
  delta: number;
  newRep: number;
  rank: RepRank;
  rankChanged: boolean;
  capped: boolean;
  skipped: boolean;
  skipReason?: string;
  source: RepSource;
}

export interface RepRankInfo {
  rank: RepRank;
  minRep: number;
  maxRep: number | null;
  label: string;
}

export interface RepSourceSummary {
  source: RepSource;
  total: number;
  count: number;
}

export interface RepHistoryEntry {
  delta: number;
  source: RepSource;
  sourceRef: string | null;
  createdAt: Date;
}

export interface ReputationServiceDeps {
  getMemberRep: (guildId: string, userId: string) => Promise<number>;
  setMemberRep: (
    guildId: string,
    userId: string,
    rep: number,
    cleanSince: Date,
  ) => Promise<number>;
  createRepEvent: (
    input: { guildId: string; userId: string; delta: number; source: string; sourceRef?: string },
  ) => Promise<void>;
  getDailyCap: (guildId: string, userId: string, date: string, source: string) => Promise<number>;
  setDailyCap: (
    guildId: string,
    userId: string,
    date: string,
    source: string,
    amount: number,
  ) => Promise<void>;
  incrementDailyCap: (
    guildId: string,
    userId: string,
    date: string,
    source: string,
    amount: number,
  ) => Promise<number>;
  getAccountAgeDays: (userId: string) => Promise<number>;
  getGuildJoinDays: (guildId: string, userId: string) => Promise<number>;
  getThanksPairCount: (giverId: string, receiverId: string, windowDays: number) => Promise<number>;
  recordThanksPair: (giverId: string, receiverId: string) => Promise<void>;
  getRecentThanksBetween: (
    giverId: string,
    receiverId: string,
    windowDays: number,
  ) => Promise<{ aToB: number; bToA: number }>;
  isRepFrozen: (guildId: string, userId: string) => Promise<boolean>;
  getRankRoles: (guildId: string) => Promise<Record<string, string>>;
  updateRankRole: (guildId: string, userId: string, rank: RepRank) => Promise<void>;
  getRecentMessages: (guildId: string, userId: string, limit: number) => Promise<string[]>;
  isAutoModRemovedRecently: (guildId: string, userId: string, withinSec: number) => Promise<boolean>;
  /** Last N RepEvents for a user (§20.7 history). */
  getRepEvents: (
    guildId: string,
    userId: string,
    limit: number,
  ) => Promise<Array<{ delta: number; source: string; sourceRef: string | null; createdAt: Date }>>;
  /** Top N members by rep for leaderboard (§20.7). */
  getLeaderboard: (guildId: string, limit: number) => Promise<Array<{ userId: string; rep: number }>>;
}
