// PLAT-04 Privacy (§34.2) — nightly retention cleanup jobs.
//
// Implements the §34.2 retention table as a single nightly sweep:
//   • Case evidence (message snippets) cleared after 180 days
//   • AutomodHit rows deleted after 90 days
//   • AIUsage rows deleted after 90 days
//   • RepEvent / LedgerEntry rows deleted after 365 days (aggregates kept)
//   • CompanionMemory cleared after 180 days of inactivity
//   • Backups trimmed to the last 4 weekly per guild
//   • Guild data purged 30 days after the bot was removed (leftAt)
//
// The plan builder is pure (no Prisma) so the cutoffs are unit-testable; the
// runner performs the deletes. Audio is never stored (hard rule §1.2) so the
// 7-day voice-transcript rule is a no-op and intentionally omitted.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Retention windows in days (§34.2). */
export const RETENTION_DAYS = {
  caseEvidence: 180,
  automodHit: 90,
  aiUsage: 90,
  repEvent: 365,
  ledgerEntry: 365,
  companionMemory: 180,
  guildAfterRemoval: 30,
} as const;

/** Number of weekly backups to keep per guild (§34.2). */
export const BACKUPS_TO_KEEP = 4;

export interface RetentionCutoffs {
  now: Date;
  caseEvidence: Date;
  automodHit: Date;
  aiUsage: Date;
  repEvent: Date;
  ledgerEntry: Date;
  companionMemory: Date;
  guildAfterRemoval: Date;
}

/** Subtract `days` from `now`. Pure. */
export function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

/** Compute every retention cutoff for a sweep at `now`. Pure. */
export function buildCutoffs(now: Date = new Date()): RetentionCutoffs {
  return {
    now,
    caseEvidence: daysBefore(now, RETENTION_DAYS.caseEvidence),
    automodHit: daysBefore(now, RETENTION_DAYS.automodHit),
    aiUsage: daysBefore(now, RETENTION_DAYS.aiUsage),
    repEvent: daysBefore(now, RETENTION_DAYS.repEvent),
    ledgerEntry: daysBefore(now, RETENTION_DAYS.ledgerEntry),
    companionMemory: daysBefore(now, RETENTION_DAYS.companionMemory),
    guildAfterRemoval: daysBefore(now, RETENTION_DAYS.guildAfterRemoval),
  };
}

export interface RetentionResult {
  caseEvidenceCleared: number;
  automodHitsDeleted: number;
  aiUsageDeleted: number;
  repEventsDeleted: number;
  ledgerEntriesDeleted: number;
  companionMemoryDeleted: number;
  backupsDeleted: number;
  guildsPurged: number;
}

export interface RetentionLogger {
  info: (_obj: Record<string, unknown>, _msg: string) => void;
}

/** Models purged (deleteMany by guildId) when a guild is removed + 30 days. */
const GUILD_SCOPED_MODELS: readonly (keyof PrismaLike)[] = [
  "guildConfig",
  "member",
  "case",
  "caseCounter",
  "modNote",
  "report",
  "appeal",
  "automodRule",
  "automodHit",
  "verificationState",
  "repEvent",
  "memberBadge",
  "levelRole",
  "roleMenu",
  "ticket",
  "modmailThread",
  "giveaway",
  "poll",
  "suggestion",
  "starboardEntry",
  "customCommand",
  "scheduledMessage",
  "stickyMessage",
  "tempVoiceChannel",
  "feed",
  "backup",
  "companionConfig",
  "companionMemory",
  "companionBond",
  "quest",
  "wallet",
  "ledgerEntry",
  "inventoryItem",
  "shopkeeperSave",
  "gameStat",
  "sandboxWorld",
  "dailyGuildStat",
  "reviewItem",
  "onboardingTour",
  "outgoingWebhook",
  "seasonProgress",
  "reminder",
  "streak",
  "guardrailSettings",
  "friend",
  "gift",
  "temporaryBoost",
  "configHistory",
  "setupWizardState",
];

/** Minimal structural type for the Prisma delegate surface we touch. */
interface PrismaLike {
  guild: {
    findMany: (_args: unknown) => Promise<{ id: string }[]>;
    delete: (_args: unknown) => Promise<unknown>;
  };
  case: {
    findMany: (_args: unknown) => Promise<{ id: number; evidence: unknown }[]>;
    updateMany: (_args: unknown) => Promise<{ count: number }>;
  };
  automodHit: { deleteMany: (_args: unknown) => Promise<{ count: number }> };
  aiUsage: { deleteMany: (_args: unknown) => Promise<{ count: number }> };
  repEvent: { deleteMany: (_args: unknown) => Promise<{ count: number }> };
  ledgerEntry: { deleteMany: (_args: unknown) => Promise<{ count: number }> };
  companionMemory: { deleteMany: (_args: unknown) => Promise<{ count: number }> };
  backup: {
    findMany: (_args: unknown) => Promise<{ id: number }[]>;
    deleteMany: (_args: unknown) => Promise<{ count: number }>;
  };
  [model: string]: unknown;
}

/**
 * Run the nightly retention sweep. Returns per-category counts. `prisma` is
 * typed structurally (PrismaLike) to keep this module decoupled from the
 * generated client, mirroring the worker's recovery module.
 */
export async function runRetentionCleanup(
  prisma: PrismaLike,
  logger?: RetentionLogger,
  now: Date = new Date(),
): Promise<RetentionResult> {
  const c = buildCutoffs(now);
  const result: RetentionResult = {
    caseEvidenceCleared: 0,
    automodHitsDeleted: 0,
    aiUsageDeleted: 0,
    repEventsDeleted: 0,
    ledgerEntriesDeleted: 0,
    companionMemoryDeleted: 0,
    backupsDeleted: 0,
    guildsPurged: 0,
  };

  // 1. Case evidence (message snippets) older than 180 days → clear evidence.
  //    Cases themselves are kept until the guild is removed (§34.2). We set the
  //    JSON evidence to an empty object (valid JSON) to avoid needing the
  //    generated Prisma.JsonNull sentinel in the worker.
  const staleCases = await prisma.case.findMany({
    where: { createdAt: { lt: c.caseEvidence } },
    select: { id: true, evidence: true },
  });
  const withEvidence = staleCases.filter((r) => hasEvidence(r.evidence));
  if (withEvidence.length > 0) {
    const cleared = await prisma.case.updateMany({
      where: { id: { in: withEvidence.map((r) => r.id) } },
      data: { evidence: {} },
    });
    result.caseEvidenceCleared = cleared.count;
  }

  // 2. AutomodHit older than 90 days.
  result.automodHitsDeleted = (
    await prisma.automodHit.deleteMany({ where: { createdAt: { lt: c.automodHit } } })
  ).count;

  // 3. AIUsage older than 90 days.
  result.aiUsageDeleted = (
    await prisma.aiUsage.deleteMany({ where: { createdAt: { lt: c.aiUsage } } })
  ).count;

  // 4. RepEvent / LedgerEntry older than 365 days (aggregates kept).
  result.repEventsDeleted = (
    await prisma.repEvent.deleteMany({ where: { createdAt: { lt: c.repEvent } } })
  ).count;
  result.ledgerEntriesDeleted = (
    await prisma.ledgerEntry.deleteMany({ where: { createdAt: { lt: c.ledgerEntry } } })
  ).count;

  // 5. CompanionMemory inactive (created) more than 180 days.
  result.companionMemoryDeleted = (
    await prisma.companionMemory.deleteMany({ where: { createdAt: { lt: c.companionMemory } } })
  ).count;

  // 6. Backups: keep the last BACKUPS_TO_KEEP per guild.
  result.backupsDeleted = await trimBackups(prisma);

  // 7. Guild data purged 30 days after the bot was removed.
  result.guildsPurged = await purgeRemovedGuilds(prisma, c.guildAfterRemoval);

  logger?.info(
    { service: "worker", event: "retention-sweep", ...result },
    `Retention sweep complete: ${result.guildsPurged} guild(s) purged, ${result.caseEvidenceCleared} case evidence cleared`,
  );

  return result;
}

/** True when a JSON evidence value holds real content (not null/empty). */
function hasEvidence(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "object") return Object.keys(value as object).length > 0;
  return true;
}

/** Trim each guild's backups to the most recent BACKUPS_TO_KEEP. */
async function trimBackups(prisma: PrismaLike): Promise<number> {
  const all = await prisma.backup.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, guildId: true },
  });
  const seen = new Map<string, number>();
  const toDelete: number[] = [];
  for (const b of all as { id: number; guildId: string }[]) {
    const count = seen.get(b.guildId) ?? 0;
    if (count < BACKUPS_TO_KEEP) {
      seen.set(b.guildId, count + 1);
    } else {
      toDelete.push(b.id);
    }
  }
  if (toDelete.length === 0) return 0;
  const r = await prisma.backup.deleteMany({ where: { id: { in: toDelete } } });
  return r.count;
}

/** Delete guild-scoped data for guilds whose bot leftAt is older than cutoff. */
async function purgeRemovedGuilds(prisma: PrismaLike, cutoff: Date): Promise<number> {
  const stale = await prisma.guild.findMany({
    where: { leftAt: { lt: cutoff } },
    select: { id: true },
  });
  let purged = 0;
  for (const g of stale) {
    for (const model of GUILD_SCOPED_MODELS) {
      const delegate = prisma[model] as { deleteMany?: (_args: unknown) => Promise<unknown> } | undefined;
      if (delegate?.deleteMany) {
        await delegate.deleteMany({ where: { guildId: g.id } });
      }
    }
    await prisma.guild.delete({ where: { id: g.id } });
    purged += 1;
  }
  return purged;
}