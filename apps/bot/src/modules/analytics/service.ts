// §19.4-19.5 Analytics & weekly health report — pure service layer (no discord.js imports).
import type { DailyGuildStat, WeeklyReportInput } from "./schemas.js";

export interface ServerStatsSummary {
  messages: number;
  joins: number;
  leaves: number;
  netGrowth: number;
  activeUsers: number;
  voiceMinutes: number;
  automodHits: number;
  modActions: number;
  busiestHour: number | null;
}

export function computeServerStats(stat: DailyGuildStat): ServerStatsSummary {
  const messages = stat.messages ?? 0;
  const joins = stat.joins ?? 0;
  const leaves = stat.leaves ?? 0;
  const hourly = (stat.hourly ?? []).slice(0, 24);
  let busiestHour: number | null = null;
  let busiestCount = 0;
  for (let h = 0; h < 24; h++) {
    const c = hourly[h] ?? 0;
    if (c > busiestCount) {
      busiestCount = c;
      busiestHour = h;
    }
  }
  if (busiestCount === 0) busiestHour = null;
  return {
    messages,
    joins,
    leaves,
    netGrowth: joins - leaves,
    activeUsers: stat.activeUsers ?? 0,
    voiceMinutes: stat.voiceMinutes ?? 0,
    automodHits: stat.automodHits ?? 0,
    modActions: stat.modActions ?? 0,
    busiestHour,
  };
}

export function aggregateDailyStats(stats: DailyGuildStat[]): DailyGuildStat {
  const result: DailyGuildStat = {
    guildId: stats[0]?.guildId ?? "",
    date: stats[0]?.date ?? "",
    messages: 0,
    joins: 0,
    leaves: 0,
    activeUsers: 0,
    voiceMinutes: 0,
    automodHits: 0,
    modActions: 0,
    hourly: new Array(24).fill(0),
  };
  for (const s of stats) {
    result.messages += s.messages ?? 0;
    result.joins += s.joins ?? 0;
    result.leaves += s.leaves ?? 0;
    result.activeUsers = Math.max(result.activeUsers, s.activeUsers ?? 0);
    result.voiceMinutes += s.voiceMinutes ?? 0;
    result.automodHits += s.automodHits ?? 0;
    result.modActions += s.modActions ?? 0;
    const h = s.hourly ?? [];
    for (let i = 0; i < 24; i++) {
      result.hourly[i] = (result.hourly[i] ?? 0) + (h[i] ?? 0);
    }
  }
  return result;
}

export function formatWeeklyReport(input: WeeklyReportInput): string {
  const lines: string[] = [];
  lines.push(`New members: ${input.newMembers}`);
  lines.push(`Left members: ${input.leftMembers}`);
  lines.push(`Messages: ${input.messages}`);
  if (input.busiestHour !== null) {
    lines.push(`Busiest hour: ${input.busiestHour}:00`);
  }
  const automodEntries = Object.entries(input.automodHitsByRule);
  if (automodEntries.length > 0) {
    lines.push("Automod hits:");
    for (const [rule, count] of automodEntries) {
      lines.push(`  ${rule}: ${count}`);
    }
  }
  lines.push(`Raids blocked: ${input.raidsBlocked}`);
  const caseEntries = Object.entries(input.casesByType);
  if (caseEntries.length > 0) {
    lines.push("Cases:");
    for (const [type, count] of caseEntries) {
      lines.push(`  ${type}: ${count}`);
    }
  }
  lines.push(`Open reports: ${input.openReports}`);
  if (input.topHelpers.length > 0) {
    lines.push("Top helpers:");
    for (const h of input.topHelpers.slice(0, 3)) {
      lines.push(`  ${h.userId}: +${h.repEarned} rep`);
    }
  }
  if (input.strictnessRecommendation) {
    lines.push(`Strictness: ${input.strictnessRecommendation}`);
  }
  if (input.sizeSuggestion) {
    lines.push(`Size: ${input.sizeSuggestion}`);
  }
  return lines.join("\n");
}

export function isOptedOut(flag: boolean | null | undefined): boolean {
  return flag === true;
}

export function computeBusiestHour(hourly: number[]): number | null {
  let max = 0;
  let hour: number | null = null;
  for (let i = 0; i < 24; i++) {
    const c = hourly[i] ?? 0;
    if (c > max) {
      max = c;
      hour = i;
    }
  }
  return max === 0 ? null : hour;
}

export function computeRetention(joinedCount: number, stillPresentCount: number): number {
  if (joinedCount <= 0) return 0;
  return Math.round((stillPresentCount / joinedCount) * 10000) / 100;
}

export function isMondayTenAm(now: Date, tzOffsetMinutes: number): boolean {
  // now is UTC; convert to guild tz
  const local = new Date(now.getTime() + tzOffsetMinutes * 60000);
  return local.getUTCDay() === 1 && local.getUTCHours() === 10 && local.getUTCMinutes() === 0;
}

export function retentionPercent(joined: number, remaining: number): number {
  return computeRetention(joined, remaining);
}
