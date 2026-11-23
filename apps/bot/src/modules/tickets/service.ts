// §18.1 Tickets — pure service layer (NO discord.js imports).
// All decision logic lives here so it is unit-testable in isolation. Discord
// glue (channel/thread creation, message capture, transcript upload) lives in
// index.ts and commands/.
import { TranscriptMessageSchema, type TranscriptMessage } from "./schemas.js";

// §18.1 Default auto-close inactivity window + warning lead time.
export const DEFAULT_AUTO_CLOSE_HOURS = 48;
export const AUTO_CLOSE_WARNING_HOURS = 12;

// ───────────────────────────── Ticket numbering ─────────────────────────────

/** Sequential ticket number: max(existing)+1, or 1 when none exist. */
export function generateTicketNumber(existing: number[]): number {
  let max = 0;
  for (const n of existing) {
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}

/** Format a ticket number as the Discord channel name `ticket-0043`. */
export function formatTicketChannelName(number: number): string {
  const padded = String(Math.max(0, Math.trunc(number))).padStart(4, "0");
  return `ticket-${padded}`;
}

// ───────────────────────────── Open / limit checks ─────────────────────────────

/** True when the user is allowed to open another ticket. */
export function canOpenTicket(openCount: number, maxOpen: number): boolean {
  return openCount < maxOpen;
}

// ───────────────────────────── Claim permission ─────────────────────────────

/**
 * Decide whether a member may claim a ticket.
 * - A configured staff role may always claim or take over (reassign) a ticket.
 * - A non-staff member may only "claim" a ticket already assigned to them
 *   (an idempotent no-op), never someone else's.
 */
export function checkClaimPermission(
  userId: string,
  claimedBy: string | null,
  staffRoleIds: string[],
  memberRoleIds: string[],
): boolean {
  const isStaff = memberRoleIds.some((id) => staffRoleIds.includes(id));
  if (isStaff) return true;
  return claimedBy === userId;
}

// ───────────────────────────── Ratings ─────────────────────────────

/** True when the rating is an integer in the inclusive range 1–5. */
export function computeRating(rating: number): boolean {
  return Number.isInteger(rating) && rating >= 1 && rating <= 5;
}

// ───────────────────────────── Auto-close & warning ─────────────────────────────

/** True when a ticket has been inactive long enough to auto-close. */
export function shouldAutoClose(hoursSinceLastActivity: number, autoCloseHours: number): boolean {
  return hoursSinceLastActivity >= autoCloseHours;
}

/** True when the ticket is within the warning window (12h) of auto-closing. */
export function shouldWarn(hoursSinceActivity: number, autoCloseHours: number): boolean {
  const remaining = autoCloseHours - hoursSinceActivity;
  return remaining > 0 && remaining <= AUTO_CLOSE_WARNING_HOURS;
}

// ───────────────────────────── Transcript generation ─────────────────────────────

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return escapeHtml(iso);
  return escapeHtml(date.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC"));
}

/**
 * Build a self-contained HTML transcript (embedded dark-theme CSS, message
 * bubbles, authors, timestamps, and attachments as links). Invalid messages are
 * skipped via the Zod schema so the output is always well-formed.
 */
export function generateTranscriptHtml(messages: TranscriptMessage[]): string {
  const rows: string[] = [];
  for (const raw of messages) {
    const parsed = TranscriptMessageSchema.safeParse(raw);
    if (!parsed.success) continue;
    const m = parsed.data;
    const attachments =
      m.attachments.length > 0
        ? `<div class="attachments">${m.attachments
            .map(
              (url) =>
                `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>`,
            )
            .join("<br>")}</div>`
        : "";
    rows.push(
      `<div class="msg">` +
        `<div class="meta"><span class="author">${escapeHtml(m.authorName)}</span>` +
        `<span class="time">${formatTimestamp(m.timestamp)}</span></div>` +
        `<div class="content">${escapeHtml(m.content)}</div>` +
        attachments +
        `</div>`,
    );
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Track Modest — Ticket Transcript</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #1e1f22; color: #dbdee1;
    font-family: "gg sans", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  .wrap { max-width: 860px; margin: 0 auto; padding: 24px 16px; }
  h1 { font-size: 20px; text-align: center; color: #f2f3f5; }
  .msg { background: #2b2d31; border-radius: 8px; padding: 10px 14px; margin: 10px 0; }
  .meta { display: flex; gap: 8px; align-items: baseline; margin-bottom: 4px; }
  .author { font-weight: 600; color: #7289da; }
  .time { font-size: 12px; color: #949ba4; }
  .content { white-space: pre-wrap; word-wrap: break-word; }
  .attachments { margin-top: 6px; font-size: 13px; }
  .attachments a { color: #00a8fc; word-break: break-all; }
  .empty { text-align: center; color: #949ba4; font-style: italic; }
</style>
</head>
<body>
  <div class="wrap">
    <h1>Ticket Transcript</h1>
    ${rows.length > 0 ? rows.join("\n") : '<p class="empty">No messages were captured.</p>'}
  </div>
</body>
</html>`;
}