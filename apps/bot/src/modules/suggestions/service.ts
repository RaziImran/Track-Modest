// §17.5 Suggestions — pure service layer (NO discord.js imports).
// All decision logic lives here so it is unit-testable in isolation. Discord
// glue (channel/thread creation, message capture, embed building) lives in
// index.ts and commands/.
import type { SuggestionEmbedData, SuggestionStatus } from "./schemas.js";

/** Sequential suggestion number: max(existing)+1, or 1 when none exist. */
export function getNextSuggestionNumber(existingNumbers: number[]): number {
  let max = 0;
  for (const n of existingNumbers) {
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}

/** Status color mapping for embeds. */
export function getStatusColor(status: SuggestionStatus): number {
  switch (status) {
    case "pending":
      return 0x5865f2; // Discord blurple
    case "accepted":
      return 0x3ba55c; // Green
    case "denied":
      return 0xed4245; // Red
    case "implemented":
      return 0xfaa61a; // Yellow/Gold
    default:
      return 0x5865f2;
  }
}

/** Status label for embed footer. */
export function getStatusLabel(status: SuggestionStatus): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "accepted":
      return "Accepted";
    case "denied":
      return "Denied";
    case "implemented":
      return "Implemented";
    default:
      return "Unknown";
  }
}

/**
 * Build the suggestion embed data structure.
 * The actual EmbedBuilder construction happens in index.ts (Discord layer).
 */
export function buildSuggestionEmbedData(
  suggestion: SuggestionEmbedData,
  guildIconUrl: string | null,
): {
  title: string;
  description: string;
  color: number;
  fields: Array<{ name: string; value: string; inline?: boolean }>;
  footer: { text: string; iconURL?: string };
  timestamp: Date;
} {
  const statusLabel = getStatusLabel(suggestion.status);
  const color = getStatusColor(suggestion.status);

  const fields = [
    {
      name: "Content",
      value: suggestion.content,
      inline: false,
    },
    {
      name: "Votes",
      value: `👍 ${suggestion.upCount} | 👎 ${suggestion.downCount}`,
      inline: true,
    },
    {
      name: "Status",
      value: statusLabel,
      inline: true,
    },
  ];

  if (suggestion.staffNote) {
    fields.push({
      name: "Staff Note",
      value: suggestion.staffNote,
      inline: false,
    });
  }

  return {
    title: `Suggestion #${suggestion.number}`,
    description: `Submitted by <@${suggestion.authorId}>`,
    color,
    fields,
    footer: {
      text: `Suggestion #${suggestion.number}`,
      iconURL: guildIconUrl ?? undefined,
    },
    timestamp: suggestion.createdAt,
  };
}

/**
 * Toggle a user's vote on a suggestion.
 * Returns the updated (up, down) arrays.
 */
export function toggleVote(
  currentUp: string[],
  currentDown: string[],
  userId: string,
  voteType: "up" | "down",
): { up: string[]; down: string[] } {
  const up = [...currentUp];
  const down = [...currentDown];

  if (voteType === "up") {
    // Remove from down if present
    const downIndex = down.indexOf(userId);
    if (downIndex !== -1) {
      down.splice(downIndex, 1);
    }
    // Toggle up
    const upIndex = up.indexOf(userId);
    if (upIndex !== -1) {
      up.splice(upIndex, 1);
    } else {
      up.push(userId);
    }
  } else {
    // Remove from up if present
    const upIndex = up.indexOf(userId);
    if (upIndex !== -1) {
      up.splice(upIndex, 1);
    }
    // Toggle down
    const downIndex = down.indexOf(userId);
    if (downIndex !== -1) {
      down.splice(downIndex, 1);
    } else {
      down.push(userId);
    }
  }

  return { up, down };
}

/**
 * Validate if a status transition is allowed.
 * Only staff can change status; any transition is allowed.
 */
export function isValidStatusTransition(
  _from: SuggestionStatus,
  _to: SuggestionStatus,
): boolean {
  // All transitions are allowed for staff
  return true;
}