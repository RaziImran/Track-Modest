// §17.4 Giveaways — pure service layer (no discord.js imports).
import crypto from "node:crypto";

export interface GiveawayRequirements {
  requiredRole?: string;
  minLevel?: number;
  minRep?: number;
  minAccountAgeDays?: number;
}

export interface MemberLike {
  roles: string[];
  joinedAt: Date;
  user: { createdAt: Date };
  level?: number;
  rep?: number;
}

export interface EmbedData {
  title?: string;
  description: string;
  fields: Array<{ name: string; value: string; inline?: boolean }>;
  footer?: string;
}

export function parseDuration(input: string): number {
  const regex = /(\d+)\s*(d|h|m|s)/gi;
  let total = 0;
  let matched = false;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(input)) !== null) {
    matched = true;
    const value = parseInt(m[1]!, 10);
    const unit = m[2]!.toLowerCase();
    switch (unit) {
      case "d": total += value * 86400000; break;
      case "h": total += value * 3600000; break;
      case "m": total += value * 60000; break;
      case "s": total += value * 1000; break;
    }
  }
  if (!matched) return 0;
  return total;
}

export function formatDuration(ms: number): string {
  if (ms <= 0) return "0s";
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (mins) parts.push(`${mins}m`);
  if (secs && parts.length === 0) parts.push(`${secs}s`);
  return parts.join(" ");
}

export function checkRequirements(member: MemberLike, requirements: GiveawayRequirements, guildSizeTier: string): { met: boolean; failed?: string } {
  const tier = guildSizeTier.toUpperCase();
  const mediumPlus = tier === "MEDIUM" || tier === "LARGE" || tier === "MASSIVE";
  if (requirements.requiredRole && !member.roles.includes(requirements.requiredRole)) return { met: false, failed: "role" };
  if (requirements.minLevel !== undefined && (member.level ?? 0) < requirements.minLevel) return { met: false, failed: "level" };
  if (requirements.minRep !== undefined && (member.rep ?? 0) < requirements.minRep) return { met: false, failed: "rep" };
  const defaultMinAge = mediumPlus ? 7 : 0;
  const minAgeDays = requirements.minAccountAgeDays ?? defaultMinAge;
  if (minAgeDays > 0) {
    const ageMs = Date.now() - member.user.createdAt.getTime();
    const ageDays = ageMs / 86400000;
    if (ageDays < minAgeDays) return { met: false, failed: "accountAge" };
  }
  return { met: true };
}

export function pickWinners(entrants: string[], winnerCount: number, guildMembers: Set<string>): string[] {
  const eligible = entrants.filter((id) => guildMembers.has(id));
  const count = Math.min(winnerCount, eligible.length);
  if (count <= 0) return [];
  const pool = [...eligible];
  const winners: string[] = [];
  for (let i = 0; i < count; i++) {
    const idx = crypto.randomInt(0, pool.length);
    winners.push(pool.splice(idx, 1)[0]!);
  }
  return winners;
}

export function buildGiveawayEmbed(prize: string, endsAt: Date, winnerCount: number, requirements: GiveawayRequirements, entrantCount: number): EmbedData {
  const fields: Array<{ name: string; value: string; inline?: boolean }> = [
    { name: "Winners", value: String(winnerCount), inline: true },
    { name: "Entrants", value: String(entrantCount), inline: true },
    { name: "Ends", value: `<t:${Math.floor(endsAt.getTime() / 1000)}:R>`, inline: true },
  ];
  const reqLines: string[] = [];
  if (requirements.requiredRole) reqLines.push(`Role: <@&${requirements.requiredRole}>`);
  if (requirements.minLevel) reqLines.push(`Min level: ${requirements.minLevel}`);
  if (requirements.minRep) reqLines.push(`Min rep: ${requirements.minRep}`);
  if (requirements.minAccountAgeDays) reqLines.push(`Account age: ${requirements.minAccountAgeDays}d`);
  if (reqLines.length) fields.push({ name: "Requirements", value: reqLines.join("\n"), inline: false });
  return { title: `🎉 ${prize}`, description: "Click 🎉 Enter to participate!", fields };
}
