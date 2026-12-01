/**
 * Pure appeal logic for MOD-17 (§14.3).
 * No discord.js or Next.js imports — unit-testable.
 */

export type AppealStatus = "PENDING" | "APPROVED" | "DENIED";

export interface AppealQuestion {
  id: string;
  question: string;
  required: boolean;
  type: "text" | "textarea";
}

export interface AppealInput {
  answers: Record<string, string>;
}

export interface AppealRecord {
  id: number;
  guildId: string;
  userId: string;
  caseId: number;
  answers: Record<string, string>;
  status: AppealStatus;
  reviewerId: string | null;
  reviewNote: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
}

export interface AppealDecision {
  type: "approve" | "deny" | "discuss";
  note?: string;
}

export interface AppealConfig {
  minDaysAfterBan: number;
  maxAppealsPerUser: number;
  questions: AppealQuestion[];
}

/** Default appeal questions per §14.3. */
export const DEFAULT_APPEAL_QUESTIONS: AppealQuestion[] = [
  { id: "reason", question: "Why were you banned?", required: true, type: "text" },
  { id: "unban", question: "Why should we unban you?", required: true, type: "text" },
  { id: "else", question: "Anything else?", required: false, type: "textarea" },
];

export const DEFAULT_APPEAL_CONFIG: AppealConfig = {
  minDaysAfterBan: 0,
  maxAppealsPerUser: 3,
  questions: DEFAULT_APPEAL_QUESTIONS,
};

/** Validate appeal form answers against the configured questions. */
export function validateAppealInput(
  answers: Record<string, string>,
  questions: AppealQuestion[],
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  for (const q of questions) {
    if (q.required) {
      const value = (answers[q.id] ?? "").trim();
      if (value.length === 0) {
        errors.push(`Question "${q.question}" is required.`);
      }
    }
  }

  // No extra answers beyond configured questions
  const configuredIds = new Set(questions.map((q) => q.id));
  for (const key of Object.keys(answers)) {
    if (!configuredIds.has(key)) {
      errors.push(`Unknown answer key: ${key}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Check whether a user is allowed to appeal a ban.
 * Rules: one appeal per case, cooldown after ban, max appeals per user per guild.
 * existingAppeals should include all appeals for this user in this guild.
 */
export function canAppeal(
  existingAppeals: AppealRecord[],
  targetCaseId: number,
  banDate: Date | null,
  config: AppealConfig,
  now: Date,
): { allowed: boolean; reason?: string } {
  // One appeal per case: existing non-DENIED appeal for this caseId
  const existingForCase = existingAppeals.filter(
    (a) => a.caseId === targetCaseId && a.status !== "DENIED",
  );
  if (existingForCase.length > 0) {
    return { allowed: false, reason: "An appeal already exists for this case." };
  }

  // Max appeals per user per guild (all appeals count toward the limit)
  if (existingAppeals.length >= config.maxAppealsPerUser) {
    return {
      allowed: false,
      reason: `Maximum ${config.maxAppealsPerUser} appeals per user per guild reached.`,
    };
  }

  // Cooldown: minDaysAfterBan must have elapsed since ban
  if (config.minDaysAfterBan > 0 && banDate) {
    const msElapsed = now.getTime() - banDate.getTime();
    const daysElapsed = msElapsed / (1000 * 60 * 60 * 24);
    if (daysElapsed < config.minDaysAfterBan) {
      return {
        allowed: false,
        reason: `You must wait ${config.minDaysAfterBan} day(s) after the ban before appealing.`,
      };
    }
  }

  return { allowed: true };
}

/** Compute appeal questions with defaults merged over configured questions. */
export function computeAppealQuestions(
  configQuestions: AppealQuestion[] | undefined,
): AppealQuestion[] {
  if (!configQuestions || configQuestions.length === 0) {
    return DEFAULT_APPEAL_QUESTIONS;
  }
  // Merge: keep configured questions, fill missing defaults
  const configuredIds = new Set(configQuestions.map((q) => q.id));
  const result: AppealQuestion[] = [...configQuestions];
  for (const def of DEFAULT_APPEAL_QUESTIONS) {
    if (!configuredIds.has(def.id)) {
      result.push(def);
    }
  }
  return result;
}

/** Build a Discord embed JSON for posting an appeal to the #appeals channel. */
export function buildAppealEmbed(
  appeal: AppealRecord,
  guildName: string,
  userName: string,
): Record<string, unknown> {
  const answersText = Object.entries(appeal.answers)
    .map(([key, value]) => `**${key}:** ${value}`)
    .join("\n");

  return {
    title: `Appeal #${appeal.id} — ${guildName}`,
    description: `Submitted by ${userName} (user ID: ${appeal.userId})\nCase: ${appeal.caseId}`,
    fields: [
      { name: "Answers", value: answersText || "_No answers provided._", inline: false },
    ],
    timestamp: appeal.createdAt.toISOString(),
    color: 0xfaa61a, // warning/orange for pending appeal
    footer: { text: `Appeal ID: ${appeal.id} • Status: ${appeal.status}` },
  };
}

/** Parse a decision payload into a typed AppealDecision. */
export function parseAppealDecision(
  decision: string | undefined,
  note?: string | null,
): AppealDecision | null {
  if (!decision) return null;
  const d = decision.toLowerCase().trim();
  if (d === "approve" || d === "deny" || d === "discuss") {
    return { type: d as "approve" | "deny" | "discuss", note: note ?? undefined };
  }
  return null;
}
