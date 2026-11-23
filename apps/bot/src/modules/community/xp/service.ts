// §16.4 XP & levels — pure service layer (no discord.js imports).
// Level formula, XP rolling, eligibility, multipliers, and level-up detection.

// ───────────────────────────── Level table ─────────────────────────────

const MAX_LEVEL = 500;

/** XP needed to go from level L to L+1: 5 * L^2 + 50 * L + 100. */
export function xpForNextLevel(level: number): number {
  const l = Math.max(0, Math.trunc(level));
  return 5 * l * l + 50 * l + 100;
}

/** Total XP required to reach level L: sum of xpForNext(0..L-1). */
const XP_TABLE: number[] = (() => {
  const table = new Array<number>(MAX_LEVEL + 1);
  table[0] = 0;
  for (let l = 1; l <= MAX_LEVEL; l += 1) {
    table[l] = (table[l - 1] ?? 0) + xpForNextLevel(l - 1);
  }
  return table;
})();

export function totalXpForLevel(level: number): number {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.trunc(level)));
  return XP_TABLE[l] ?? 0;
}

/** Returns the max level L such that totalXpForLevel(L) <= totalXp. */
export function levelFromTotalXp(totalXp: number): number {
  const xp = Math.max(0, Math.trunc(totalXp));
  let lo = 0;
  let hi = MAX_LEVEL;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const midVal = XP_TABLE[mid];
    if (midVal !== undefined && midVal <= xp) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Roll a random text XP award between 15 and 25 (inclusive). */
export function rollTextXp(): number {
  return Math.floor(Math.random() * 11) + 15;
}

/** True when a message is eligible for text XP. */
export function isEligibleMessage(
  content: string,
  isCommand: boolean,
  isAutoModDeleted: boolean,
): boolean {
  if (isCommand) return false;
  if (isAutoModDeleted) return false;
  const trimmed = content.trim();
  const wordCount =
    trimmed.length === 0 ? 0 : trimmed.split(/\s+/).filter(Boolean).length;
  const charCount = trimmed.length;
  return wordCount >= 3 || charCount >= 10;
}

/** Apply role, channel, and event multipliers to base XP. */
export function computeMultiplier(
  baseXp: number,
  roleMults: number[],
  channelMult: number,
  eventMult: number,
): number {
  const roleMult = roleMults.reduce((acc, m) => acc * m, 1);
  return Math.max(0, Math.round(baseXp * channelMult * eventMult * roleMult));
}

/** True when the member leveled up. */
export function checkLevelUp(oldLevel: number, newLevel: number): boolean {
  return newLevel > oldLevel;
}

/** Voice XP: 10 per full minute, only when eligible. */
export function computeVoiceXp(minutes: number, eligible: boolean): number {
  if (!eligible) return 0;
  return Math.max(0, Math.trunc(minutes)) * 10;
}

/**
 * Voice eligibility: at least 2 non-bot members present, the user is not
 * self-muted+deafened at the same time, and not in the AFK channel.
 */
export function shouldAwardVoiceXp(
  memberCount: number,
  selfMuted: boolean,
  selfDeafened: boolean,
  isAfk: boolean,
): boolean {
  return memberCount >= 2 && !(selfMuted && selfDeafened) && !isAfk;
}
