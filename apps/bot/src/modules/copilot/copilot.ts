// §24.2 Mod copilot — pure service. No discord.js imports.
// Builds AI prompts for channel summaries, user moderation history,
// warning drafts, and case explanations. Formats AI responses for Discord output.

export interface CopilotMessage {
  authorId: string;
  authorName: string;
  content: string;
  ts: number;
}

export interface CopilotCase {
  number: number;
  type: string;
  reason: string;
  points: number;
  undone: boolean;
  createdAt: Date;
}

export interface CopilotNote {
  content: string;
  authorId: string;
  createdAt: Date;
}

export interface CopilotReport {
  id: number;
  status: string;
  reason: string;
  createdAt: Date;
}

export interface CopilotAutomodHit {
  ruleKey: string;
  action: string;
  createdAt: Date;
}

export interface CopilotCaseData {
  number: number;
  type: string;
  targetId: string;
  moderatorId: string;
  reason: string;
  durationSec: number | null;
  points: number;
  undone: boolean;
  createdAt: Date;
}

export interface CopilotPrompt {
  system: string;
  contents: { type: "text"; text: string }[];
}

// Max messages to fetch for a channel summary (spec §24.2: max 300).
export const MAX_SUMMARY_MESSAGES = 300;

// 24 hours in ms.
export const SUMMARY_WINDOW_MS = 24 * 60 * 60 * 1000;

// ── Prompt builders ──────────────────────────────────────────────────────────

export function buildChannelSummaryPrompt(
  messages: CopilotMessage[],
  period: string,
): CopilotPrompt {
  const messageList = messages
    .map(
      (m) =>
        `[${new Date(m.ts).toISOString()}] ${m.authorName} (${m.authorId}): ${m.content}`,
    )
    .join("\n");

  const system = `You are a moderation assistant summarizing recent channel activity.

Task: Summarize the last ${messageList.length > 0 ? messages.length : 0} messages from a Discord channel over the period "${period}".

Guidelines:
- Identify the main topics discussed.
- Note any conflict, tension, or rule concerns.
- Do not quote message content verbatim; paraphrase instead.
- Keep the summary neutral and concise.
- Output only the summary, no preamble.`;

  return {
    system,
    contents: [{ type: "text", text: messageList }],
  };
}

export function buildUserSummaryPrompt(
  cases: CopilotCase[],
  notes: CopilotNote[],
  reports: CopilotReport[],
  automodHits: CopilotAutomodHit[],
): CopilotPrompt {
  const caseLines = cases
    .map(
      (c) =>
        `#${c.number} ${c.type} — ${c.reason} (${c.points} pts)${c.undone ? " [undone]" : ""} — ${c.createdAt.toISOString()}`,
    )
    .join("\n") || "(none)";

  const noteLines = notes
    .map((n) => `- ${n.content} — by <@${n.authorId}> — ${n.createdAt.toISOString()}`)
    .join("\n") || "(none)";

  const reportLines = reports
    .map((r) => `- ${r.status}: ${r.reason} — ${r.createdAt.toISOString()}`)
    .join("\n") || "(none)";

  const hitLines = automodHits
    .map((h) => `- ${h.ruleKey} → ${h.action} — ${h.createdAt.toISOString()}`)
    .join("\n") || "(none)";

  const system = `You are a moderation assistant summarizing a user's moderation history.

Task: Provide a concise, neutral summary of the user's moderation record based on the data below.

Guidelines:
- Focus on patterns and trends, not individual minor incidents.
- Note escalation or improvement over time.
- Do not invent details not present in the data.
- Output only the summary, no preamble.`;

  const contents = `Cases:\n${caseLines}

Mod notes:\n${noteLines}

Reports:\n${reportLines}

Automod hits:\n${hitLines}`;

  return { system, contents: [{ type: "text", text: contents }] };
}

export function buildWarningDraftPrompt(targetUser: string, reason: string): CopilotPrompt {
  const system = `You are a moderation assistant drafting a warning DM.

Task: Write a polite, professional warning direct message to user ${targetUser} for the following reason: ${reason}.

Guidelines:
- Be polite and neutral, never accusatory or hostile.
- Clearly state the reason for the warning.
- Explain what behavior needs to change.
- Mention that further action may be taken if the behavior continues.
- Keep it concise (under 500 words).
- Output only the DM text, no preamble.`;

  return {
    system,
    contents: [{ type: "text", text: "" }],
  };
}

export function buildCaseExplainPrompt(caseData: CopilotCaseData): CopilotPrompt {
  const durationText =
    caseData.durationSec !== null
      ? ` (${Math.round(caseData.durationSec / 60)} minutes)`
      : "";

  const system = `You are a moderation assistant explaining a moderation case in plain language.

Task: Explain the following moderation case in simple, neutral language suitable for an appeal context.

Case details:
- Case #${caseData.number}: ${caseData.type}${durationText}
- Target user: <@${caseData.targetId}>
- Moderator: <@${caseData.moderatorId}>
- Reason: ${caseData.reason}
- Warning points: ${caseData.points}
- Undone: ${caseData.undone ? "yes" : "no"}
- Created: ${caseData.createdAt.toISOString()}

Guidelines:
- Use plain language, avoid jargon.
- Be neutral and factual.
- Explain what the action means for the user.
- Do not editorialize or take sides.
- Output only the explanation, no preamble.`;

  return {
    system,
    contents: [{ type: "text", text: "" }],
  };
}

// ── Response formatters ──────────────────────────────────────────────────────

export function formatChannelSummary(text: string): string {
  return `**Channel summary**\n\n${text}`;
}

export function formatUserSummary(text: string): string {
  return `**Moderation history summary**\n\n${text}`;
}

export function formatWarningDraft(text: string): string {
  return `**Draft warning DM** (copy and edit before sending)\n\n${text}`;
}

export function formatCaseExplanation(text: string): string {
  return `**Case explanation**\n\n${text}`;
}
