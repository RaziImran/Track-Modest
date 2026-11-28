// §18.7 Temporary voice channels — pure service layer (no discord.js imports).

/** Grace period (ms) before an empty temporary channel is deleted (§18.7). */
export const EMPTY_CHANNEL_GRACE_MS = 10_000;

/** Default per-room user limit when none is set (0 = unlimited in Discord). */
export const DEFAULT_ROOM_LIMIT = 0;

/** Maximum user limit allowed for a temporary room. */
export const MAX_ROOM_LIMIT = 99;

export interface TempVoiceRecord {
  channelId: string;
  guildId: string;
  ownerId: string;
  createdAt: Date;
}

export interface RoomMemberPresence {
  userId: string;
  joinedAt: number;
}

export type RoomControlAction =
  | "rename"
  | "limit"
  | "lock"
  | "unlock"
  | "hide"
  | "unhide"
  | "kick"
  | "transfer"
  | "delete";

/** Build the default channel name for a freshly created room (§18.7). */
export function buildRoomName(username: string): string {
  const safe = username.replace(/[^\w\s-]/g, "").trim().slice(0, 80) || "Guest";
  return `${safe}'s room`;
}

/**
 * Choose the new owner when the current owner leaves: the longest-present
 * remaining member. Ties break by the most recently joined id for determinism.
 * Returns null when nobody remains.
 */
export function computeNextOwner(
  members: RoomMemberPresence[],
  departedOwnerId: string,
): string | null {
  const remaining = members.filter((m) => m.userId !== departedOwnerId);
  if (remaining.length === 0) return null;
  let best = remaining[0]!;
  for (const m of remaining) {
    if (m.joinedAt < best.joinedAt) best = m;
  }
  return best.userId;
}

/** Whether a room should be deleted now (empty past the grace period). */
export function shouldDeleteEmptyRoom(
  memberCount: number,
  emptySince: number | null,
  now: number,
): boolean {
  if (memberCount > 0) return false;
  if (emptySince === null) return false;
  return now - emptySince >= EMPTY_CHANNEL_GRACE_MS;
}

export interface RoomControlResult {
  ok: boolean;
  reason?: "notOwner" | "invalidLimit" | "invalidName" | "noTarget" | "selfTarget";
}

/** Validate a rename request. */
export function validateRename(name: string): RoomControlResult {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 100) return { ok: false, reason: "invalidName" };
  return { ok: true };
}

/** Validate a user-limit request (0 = unlimited). */
export function validateLimit(limit: number): RoomControlResult {
  if (!Number.isInteger(limit) || limit < 0 || limit > MAX_ROOM_LIMIT) {
    return { ok: false, reason: "invalidLimit" };
  }
  return { ok: true };
}

/** Authorize a control action against the room owner. */
export function authorizeControl(ownerId: string, actorId: string): RoomControlResult {
  if (ownerId !== actorId) return { ok: false, reason: "notOwner" };
  return { ok: true };
}

/** Validate a kick/transfer target. */
export function validateTarget(
  ownerId: string,
  targetId: string,
  presentMemberIds: string[],
): RoomControlResult {
  if (!targetId) return { ok: false, reason: "noTarget" };
  if (targetId === ownerId) return { ok: false, reason: "selfTarget" };
  if (!presentMemberIds.includes(targetId)) return { ok: false, reason: "noTarget" };
  return { ok: true };
}

export interface RoomPanelState {
  name: string;
  ownerId: string;
  limit: number;
  locked: boolean;
  hidden: boolean;
  memberCount: number;
}

/** i18n-ready fields describing the current control-panel state. */
export function describePanel(state: RoomPanelState): Array<{ name: string; value: string }> {
  return [
    { name: "Owner", value: `<@${state.ownerId}>` },
    { name: "Members", value: String(state.memberCount) },
    { name: "Limit", value: state.limit === 0 ? "Unlimited" : String(state.limit) },
    { name: "Locked", value: state.locked ? "Yes" : "No" },
    { name: "Hidden", value: state.hidden ? "Yes" : "No" },
  ];
}