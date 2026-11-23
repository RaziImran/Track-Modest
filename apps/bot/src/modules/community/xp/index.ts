// §16.4 XP & levels — module registration and wiring.
// Text XP on MessageCreate, voice XP tracking on VoiceStateUpdate.
import { client } from "../../../client.js";
import { Events } from "discord.js";
import { registerCommand } from "../../../core/commandRegistry.js";
import { rankCommand } from "./commands/rank.js";
import { leaderboardCommand } from "./commands/leaderboard.js";
import { xpadminCommand } from "./commands/xpadmin.js";
import { XpRepository } from "./repository.js";
import {
  checkLevelUp,
  computeMultiplier,
  computeVoiceXp,
  isEligibleMessage,
  rollTextXp,
  shouldAwardVoiceXp,
} from "./service.js";
import { defaultXpSettings, type XpSettings } from "./schemas.js";

registerCommand(rankCommand, import.meta.url);
registerCommand(leaderboardCommand, import.meta.url);
registerCommand(xpadminCommand, import.meta.url);

const xpRepository = new XpRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
});

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true) return true;
  if (value === false) return false;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value) && value.every((v) => typeof v === "string")) {
    return value as string[];
  }
  return [];
}

function asNumberMap(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === "number") out[k] = v;
    }
  }
  return out;
}

function parseXpSettings(overrides: Record<string, unknown>): XpSettings {
  const announceRaw = overrides["xp.announce"];
  const validAnnounce: XpSettings["announce"][] = ["same", "channel", "dm", "off"];
  const announce =
    typeof announceRaw === "string" && validAnnounce.includes(announceRaw as XpSettings["announce"])
      ? (announceRaw as XpSettings["announce"])
      : defaultXpSettings.announce;
  return {
    enabled: asBool(overrides["xp.enabled"], defaultXpSettings.enabled),
    noXpChannels: asStringArray(overrides["xp.noXpChannels"]),
    multipliers: asNumberMap(overrides["xp.multipliers"]),
    eventMultiplier:
      typeof overrides["xp.eventMultiplier"] === "number"
        ? (overrides["xp.eventMultiplier"] as number)
        : defaultXpSettings.eventMultiplier,
    announce,
    stackRoles: asBool(overrides["xp.stackRoles"], defaultXpSettings.stackRoles),
    voiceEnabled: asBool(overrides["xp.voiceEnabled"], defaultXpSettings.voiceEnabled),
  };
}

/** Announce a level-up in a text channel. */
async function announceLevelUp(channel: any, userId: string, newLevel: number): Promise<void> {
  try {
    await channel.send(`<@${userId}> reached level ${newLevel}!`);
  } catch {
    // Channel not sendable — silently skip.
  }
}

/** Grant/remove level roles for a newly reached level. */
async function grantLevelRoles(
  guild: any,
  member: any,
  newLevel: number,
  settings: XpSettings,
): Promise<void> {
  if (!member) return;
  const roles = await xpRepository.getLevelRoles(guild.id);
  const toAdd: string[] = [];
  const toRemove: string[] = [];
  if (settings.stackRoles) {
    for (const r of roles) {
      if (r.level <= newLevel && !member.roles.cache.has(r.roleId)) toAdd.push(r.roleId);
    }
  } else {
    const role = roles.find((r) => r.level === newLevel);
    if (role && !member.roles.cache.has(role.roleId)) toAdd.push(role.roleId);
    for (const r of roles) {
      if (r.level !== newLevel && member.roles.cache.has(r.roleId)) toRemove.push(r.roleId);
    }
  }
  if (toAdd.length > 0) {
    await member.roles.add(toAdd, "Level-up reward").catch(() => null);
  }
  if (toRemove.length > 0) {
    await member.roles.remove(toRemove, "Level-up reward").catch(() => null);
  }
}

/** Voice eligibility for the channel the user is leaving. */
async function isVoiceEligible(guild: any, channel: any, userId: string): Promise<boolean> {
  const members = channel?.members?.cache;
  if (!members) return false;
  let nonBotCount = 0;
  let selfMuted = false;
  let selfDeafened = false;
  let found = false;
  for (const m of members.values()) {
    if (!m.user.bot) nonBotCount += 1;
    if (m.user.id === userId) {
      found = true;
      selfMuted = Boolean(m.selfMute);
      selfDeafened = Boolean(m.selfDeaf);
    }
  }
  if (!found) return false;
  const isAfk = Boolean(guild.afkChannelId) && channel.id === guild.afkChannelId;
  return shouldAwardVoiceXp(nonBotCount, selfMuted, selfDeafened, isAfk);
}

/** Apply an XP award, then handle level-up rewards if the level changed. */
async function applyXpAward(
  guildId: string,
  userId: string,
  amount: number,
  guild: any,
  member: any,
  announceChannel: any,
): Promise<void> {
  const before = await xpRepository.getMemberXp(guildId, userId);
  const after = await xpRepository.addXp(guildId, userId, amount);
  if (checkLevelUp(before.level, after.level)) {
    if (announceChannel) await announceLevelUp(announceChannel, userId, after.level);
    await grantLevelRoles(guild, member, after.level, parseXpSettings(await xpRepository.getXpSettings(guildId)));
  }
}

// ───────────────────────────── Text XP ─────────────────────────────

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;
  if (!message.guild) return;
  const guildId = message.guild.id;
  const userId = message.author.id;

  const settings = parseXpSettings(await xpRepository.getXpSettings(guildId));
  if (!settings.enabled) return;
  if (settings.noXpChannels.includes(message.channelId)) return;

  const remaining = await xpRepository.getXpCooldown(guildId, userId);
  if (remaining > 0) return;

  if (!isEligibleMessage(message.content, false, false)) return;

  const baseXp = rollTextXp();
  const member = message.guild.members.cache.get(userId);
  const roleMults: number[] = [];
  if (member) {
    for (const role of member.roles.cache.values()) {
      const m = settings.multipliers[role.id];
      if (typeof m === "number") roleMults.push(m);
    }
  }
  const channelMultRaw = settings.multipliers[message.channelId];
  const channelMult = typeof channelMultRaw === "number" ? channelMultRaw : 1;
  const finalXp = computeMultiplier(baseXp, roleMults, channelMult, settings.eventMultiplier);
  if (finalXp <= 0) return;

  await xpRepository.setXpCooldown(guildId, userId);
  await applyXpAward(guildId, userId, finalXp, message.guild, member, message.channel);
});

// ───────────────────────────── Voice XP ─────────────────────────────

client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  const userId = newState.id;
  const guild = newState.guild;
  if (!guild) return;
  const member = newState.member;
  if (!member || member.user.bot) return;
  const guildId = guild.id;

  const settings = parseXpSettings(await xpRepository.getXpSettings(guildId));
  if (!settings.voiceEnabled) return;

  // Left or moved channels: award XP for the ended session.
  if (oldState.channelId && (!newState.channelId || oldState.channelId !== newState.channelId)) {
    const startedAt = await xpRepository.getVoiceSessionStart(guildId, userId);
    if (startedAt !== null) {
      await xpRepository.deleteVoiceSessionStart(guildId, userId);
      const minutes = Math.floor((Date.now() - startedAt) / 60000);
      if (minutes > 0) {
        const eligible = await isVoiceEligible(guild, oldState.channel, userId);
        const xp = computeVoiceXp(minutes, eligible);
        if (xp > 0) {
          const before = await xpRepository.getMemberXp(guildId, userId);
          const after = await xpRepository.addXp(guildId, userId, xp);
          if (checkLevelUp(before.level, after.level)) {
            await grantLevelRoles(guild, member, after.level, settings);
          }
        }
      }
    }
  }

  // Joined or moved channels: start a new session.
  if (newState.channelId && (!oldState.channelId || oldState.channelId !== newState.channelId)) {
    await xpRepository.setVoiceSessionStart(guildId, userId, Date.now());
  }
});

export { xpRepository };
