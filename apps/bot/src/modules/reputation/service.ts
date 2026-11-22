// §20 Reputation — pure service layer (no discord.js imports).
// All earning goes through award(). Caps, multipliers, anti-farming, ranks, trust shift.
import type {
  RepAwardInput,
  RepAwardResult,
  RepRank,
  RepRankInfo,
  RepSource,
  RepSourceSummary,
  RepHistoryEntry,
  ReputationServiceDeps,
} from "./schemas.js";

// ───────────────────────────── Constants ─────────────────────────────

const REP_FLOOR = -500;
const DAILY_CAP_BY_SOURCE: Record<RepSource, number> = {
  activity: 10,
  thanks: 25,
  helper: 30,
  streak: Infinity,
  suggestion: Infinity,
  quest: 10,
  event: 10,
  voice: 3,
  staff: Infinity,
  penalty_undo: Infinity,
};

const THANKS_MIN_REP_GIVER = 0;
const THANKS_MIN_ACCOUNT_AGE_DAYS = 7;

// ───────────────────────────── Ranks ─────────────────────────────

const RANK_THRESHOLDS: Array<{ rank: RepRank; minRep: number; maxRep: number | null; label: string }> = [
  { rank: "at_risk", minRep: -500, maxRep: -1, label: "⚠️ At risk" },
  { rank: "newcomer", minRep: 0, maxRep: 99, label: "🌱 Newcomer" },
  { rank: "member", minRep: 100, maxRep: 499, label: "🌿 Member" },
  { rank: "regular", minRep: 500, maxRep: 1999, label: "🌳 Regular" },
  { rank: "trusted", minRep: 2000, maxRep: 4999, label: "⭐ Trusted" },
  { rank: "legend", minRep: 5000, maxRep: null, label: "💎 Legend" },
];

export function calculateRank(rep: number): RepRankInfo {
  const entry = RANK_THRESHOLDS.find((r) => rep >= r.minRep && (r.maxRep === null || rep <= r.maxRep));
  if (!entry) {
    return { rank: "newcomer", minRep: 0, maxRep: 99, label: "🌱 Newcomer" };
  }
  return entry;
}

export function rankLabel(rank: RepRank): string {
  const entry = RANK_THRESHOLDS.find((r) => r.rank === rank);
  return entry?.label ?? "🌱 Newcomer";
}

export function nextRankThreshold(rank: RepRank): number | null {
  const idx = RANK_THRESHOLDS.findIndex((r) => r.rank === rank);
  if (idx === -1 || idx + 1 >= RANK_THRESHOLDS.length) return null;
  const next = RANK_THRESHOLDS[idx + 1];
  return next?.minRep ?? null;
}

// ───────────────────────────── Trust shift (§20.6) ─────────────────────────────

export function calculateTrustShift(rep: number, accountAgeDays: number): number {
  if (rep < 0) return 1;
  if (rep >= 2000 && accountAgeDays >= 30) return -1;
  return 0;
}

// ───────────────────────────── Eligibility helpers ─────────────────────────────

export function isEligibleActivityMessage(
  content: string,
  recentMessages: string[],
  isCommand: boolean,
): boolean {
  const wordCount = content.trim().split(/\s+/).filter(Boolean).length;
  const charCount = content.trim().length;
  if (wordCount < 5 && charCount < 25) return false;
  if (isCommand) return false;
  // Not a duplicate of the user's last 5 messages
  if (recentMessages.includes(content)) return false;
  return true;
}

export function isThanksMessage(content: string): boolean {
  return /\b(thanks|thank you|thx|ty|tysm|appreciate it|cheers)\b/i.test(content);
}

// ───────────────────────────── ReputationService ─────────────────────────────

export class ReputationService {
  constructor(public readonly deps: ReputationServiceDeps) {}

  // §20.2 award() — single entry point for all rep earning.
  async award(input: RepAwardInput): Promise<RepAwardResult> {
    const { guildId, userId, source, baseAmount, ref } = input;

    // §20.3 repFrozen blocks all gains and losses
    if (await this.deps.isRepFrozen(guildId, userId)) {
      return {
        delta: 0,
        newRep: await this.deps.getMemberRep(guildId, userId),
        rank: calculateRank(await this.deps.getMemberRep(guildId, userId)).rank,
        rankChanged: false,
        capped: false,
        skipped: true,
        skipReason: "repFrozen",
        source,
      };
    }

    // Source-specific validation
    const validation = await this.validateSource(input);
    if (validation.skipped) {
      const currentRep = await this.deps.getMemberRep(guildId, userId);
      return {
        delta: 0,
        newRep: currentRep,
        rank: calculateRank(currentRep).rank,
        rankChanged: false,
        capped: false,
        skipped: true,
        skipReason: validation.skipReason,
        source,
      };
    }

    // §20.3 Multipliers
    const [accountAgeDays, guildJoinDays] = await Promise.all([
      this.deps.getAccountAgeDays(userId),
      this.deps.getGuildJoinDays(guildId, userId),
    ]);

    let multiplier = 1;

    // m_newAccount: 0.5 if receiver's account < 7 days OR joined guild < 3 days ago
    if (accountAgeDays < THANKS_MIN_ACCOUNT_AGE_DAYS || guildJoinDays < 3) {
      multiplier *= 0.5;
    }

    // m_pair (thanks only): 1.0 first time in 7 days, 0.5 second, 0 third+
    if (source === "thanks") {
      const pairCount = await this.deps.getThanksPairCount(ref ?? "", userId, 7);
      if (pairCount === 0) multiplier *= 1.0;
      else if (pairCount === 1) multiplier *= 0.5;
      else multiplier *= 0;
    }

    // m_event: guild-configured event multiplier (max 2.0), only for activity/helper/quest
    // TODO: read from config when config engine is wired; default 1.0

    const finalAmount = Math.round(baseAmount * multiplier);
    const effectiveAmount = Math.max(0, finalAmount); // minimum 0 for positive sources

    // Daily cap check
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD in guild timezone (simplified)
    const currentCap = await this.deps.getDailyCap(guildId, userId, today, source);
    const cap = DAILY_CAP_BY_SOURCE[source];
    let capped = false;
    let amountToAdd = effectiveAmount;

    if (cap !== Infinity) {
      const remaining = cap - currentCap;
      if (remaining <= 0) {
        capped = true;
        amountToAdd = 0;
      } else {
        amountToAdd = Math.min(effectiveAmount, remaining);
      }
    }

    // Apply the delta
    const currentRep = await this.deps.getMemberRep(guildId, userId);
    const newRep = Math.max(REP_FLOOR, currentRep + amountToAdd);

    // Write RepEvent
    if (amountToAdd !== 0) {
      await this.deps.createRepEvent({
        guildId,
        userId,
        delta: amountToAdd,
        source,
        sourceRef: ref,
      });
      await this.deps.setMemberRep(guildId, userId, newRep, new Date());
    }

    // Update daily cap
    if (cap !== Infinity && amountToAdd > 0) {
      await this.deps.incrementDailyCap(guildId, userId, today, source, amountToAdd);
    }

    const newRankInfo = calculateRank(newRep);
    const oldRankInfo = calculateRank(currentRep);
    const rankChanged = newRankInfo.rank !== oldRankInfo.rank;

    // Update rank role if changed
    if (rankChanged) {
      await this.deps.updateRankRole(guildId, userId, newRankInfo.rank);
    }

    return {
      delta: amountToAdd,
      newRep,
      rank: newRankInfo.rank,
      rankChanged,
      capped,
      skipped: false,
      source,
    };
  }

  // §20.4 Penalty — applied inside moderation transaction.
  // Returns the new rep after applying the penalty.
  async penalty(guildId: string, userId: string, delta: number): Promise<number> {
    if (await this.deps.isRepFrozen(guildId, userId)) {
      return this.deps.getMemberRep(guildId, userId);
    }
    const currentRep = await this.deps.getMemberRep(guildId, userId);
    const newRep = Math.max(REP_FLOOR, currentRep + delta);
    await this.deps.createRepEvent({
      guildId,
      userId,
      delta,
      source: "penalty_undo",
    });
    await this.deps.setMemberRep(guildId, userId, newRep, new Date());
    return newRep;
  }

  // §20.4 Undo restores penalty (inverse RepEvent with source penalty_undo)
  async undoPenalty(
    guildId: string,
    userId: string,
    originalDelta: number,
  ): Promise<number> {
    // Inverse of the original penalty
    const inverseDelta = -originalDelta;
    return this.penalty(guildId, userId, inverseDelta);
  }

  // §20.5 Rank-up check — returns new rank if changed, null otherwise
  async checkRankChange(guildId: string, userId: string, newRep: number): Promise<RepRank | null> {
    const oldRep = await this.deps.getMemberRep(guildId, userId);
    const oldRank = calculateRank(oldRep).rank;
    const newRank = calculateRank(newRep).rank;
    if (oldRank === newRank) return null;
    await this.deps.updateRankRole(guildId, userId, newRank);
    return newRank;
  }

  // §20.6 Compromised account detection
  async isCompromised(
    guildId: string,
    userId: string,
    sameLinkChannelCount: number,
    triggeredPhishing: boolean,
  ): Promise<boolean> {
    const rep = await this.deps.getMemberRep(guildId, userId);
    const rank = calculateRank(rep);
    // Only Trusted/Legend can be "compromised" (high rep suddenly acting oddly)
    if (rank.rank !== "trusted" && rank.rank !== "legend") return false;
    return sameLinkChannelCount >= 3 || triggeredPhishing;
  }

  // §20.7 Rep history (last N events)
  async getRepHistory(
    guildId: string,
    userId: string,
    limit: number,
  ): Promise<Array<{ delta: number; source: string; sourceRef: string | null; createdAt: Date }>> {
    return this.deps.getRepEvents(guildId, userId, limit);
  }

  // §20.7 Leaderboard — top N by rep
  async getLeaderboard(guildId: string, limit: number): Promise<Array<{ userId: string; rep: number; rankLabel: string }>> {
    const rows = await this.deps.getLeaderboard(guildId, limit);
    return rows.map((r) => ({
      userId: r.userId,
      rep: r.rep,
      rankLabel: rankLabel(calculateRank(r.rep).rank),
    }));
  }

  // Validate source-specific preconditions
  private async validateSource(input: RepAwardInput): Promise<{ skipped: boolean; skipReason?: string }> {
    const { source, ref } = input;

    if (source === "thanks") {
      if (!ref) return { skipped: true, skipReason: "thanksMissingGiver" };
      // Giver must have rep >= 0
      const giverRep = await this.deps.getMemberRep(input.guildId, ref);
      if (giverRep < THANKS_MIN_REP_GIVER) {
        return { skipped: true, skipReason: "thanksGiverNegativeRep" };
      }
    }

    return { skipped: false };
  }

  async getTopSources(_guildId: string, _userId: string): Promise<RepSourceSummary[]> {
    // This would query RepEvents grouped by source for the current month.
    // Implemented in repository; service just orchestrates.
    throw new Error("getTopSources not implemented in service — use repository");
  }

  // Get rep history (§20.8)
  async getHistory(_guildId: string, _userId: string, _limit: number): Promise<RepHistoryEntry[]> {
    throw new Error("getHistory not implemented in service — use repository");
  }
}

// Singleton instance for command wiring
export let reputationService: ReputationService | null = null;

export function initReputationService(deps: ReputationServiceDeps): ReputationService {
  reputationService = new ReputationService(deps);
  return reputationService;
}
