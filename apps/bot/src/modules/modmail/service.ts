// §18.2 Modmail — pure service layer (NO discord.js imports).
// All decision logic lives here so it is unit-testable in isolation.
import type { ModmailReplyMode, ModmailThreadData } from "./schemas.js";

export const MODMAIL_PREFIX = "!r";

export interface ModmailServiceDeps {
  getSharedGuildsWithModmail: (userId: string) => Promise<string[]>;
  getMemberCasesCount: (guildId: string, userId: string) => Promise<number>;
  getMemberJoinedAt: (guildId: string, userId: string) => Promise<Date | null>;
}

/**
 * Returns guild IDs where modmail is enabled and the user is a member.
 * Implemented by the repository/index layer via Discord API.
 */
export async function getSharedGuilds(
  userId: string,
  deps: ModmailServiceDeps,
): Promise<string[]> {
  return deps.getSharedGuildsWithModmail(userId);
}

/**
 * Determines if a staff message should be relayed to the user based on reply mode.
 * - "all": relay all messages from staff in the thread
 * - "prefix": only relay messages starting with the prefix (default: "!r")
 */
export function shouldRelayMessage(
  content: string,
  replyMode: ModmailReplyMode,
  prefix: string = MODMAIL_PREFIX,
): boolean {
  if (replyMode === "all") return true;
  if (replyMode === "prefix") {
    const trimmed = content.trimStart();
    return trimmed.startsWith(prefix);
  }
  return false;
}

/**
 * Strips @everyone, @here, and role/user mentions from content.
 * Replaces them with plain text equivalents to prevent pings.
 */
export function stripMentions(content: string): string {
  // Replace @everyone and @here
  let result = content
    .replace(/@everyone/g, "@\u200beveryone")
    .replace(/@here/g, "@\u200bhere");

  // Replace role mentions <@&123456789> -> @rolename (we can't resolve name here, so neutralize)
  result = result.replace(/<@&(\d{15,20})>/g, "@role-$1");

  // Replace user mentions <@123456789> or <@!123456789> -> @username
  result = result.replace(/<@!?(\d{15,20})>/g, "@user-$1");

  return result;
}

/**
 * Parses modmail content, stripping the reply prefix if present.
 * Returns { clean: content without prefix, isCommand: whether prefix was present }
 */
export function parseModmailContent(
  content: string,
  prefix: string = MODMAIL_PREFIX,
): { clean: string; isCommand: boolean } {
  const trimmed = content.trimStart();
  if (trimmed.startsWith(prefix)) {
    return {
      clean: trimmed.slice(prefix.length).trimStart(),
      isCommand: true,
    };
  }
  return { clean: content, isCommand: false };
}

/**
 * Formats user info for the modmail thread embed.
 * Includes account age, server join date, and case count.
 */
export function formatUserInfo(
  user: { id: string; createdAt: Date; username: string },
  member: { joinedAt: Date | null } | null,
  cases: number,
): string {
  const accountAgeMs = Date.now() - user.createdAt.getTime();
  const accountAgeDays = Math.floor(accountAgeMs / 86400000);

  let joinLine = "";
  if (member?.joinedAt) {
    const joinAgeMs = Date.now() - member.joinedAt.getTime();
    const joinAgeDays = Math.floor(joinAgeMs / 86400000);
    joinLine = `\n**Joined Server:** ${joinAgeDays} day${joinAgeDays !== 1 ? "s" : ""} ago`;
  }

  return (
    `**User:** ${user.username} (${user.id})\n` +
    `**Account Age:** ${accountAgeDays} day${accountAgeDays !== 1 ? "s" : ""} ago` +
    `${joinLine}\n` +
    `**Cases:** ${cases}`
  );
}

/**
 * Validates modmail settings.
 */
export function validateModmailSettings(settings: {
  enabled?: boolean;
  channelId?: string;
  replyMode?: ModmailReplyMode;
  anonymousReplies?: boolean;
}): string[] {
  const errors: string[] = [];
  if (settings.enabled && !settings.channelId) {
    errors.push("modmail:error:noChannel");
  }
  if (settings.channelId && settings.channelId.length < 15) {
    errors.push("modmail:error:invalidChannel");
  }
  return errors;
}

/**
 * Determines if a thread should be created (not blocked, not already open).
 */
export function canCreateThread(
  existingThread: ModmailThreadData | null,
  isBlocked: boolean,
): boolean {
  if (isBlocked) return false;
  if (existingThread && existingThread.status === "open") return false;
  return true;
}