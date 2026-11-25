// §17.3 Polls repository — Prisma (Poll model) + GuildConfig overrides.
// Poll rows are stored in the `Poll` model; settings live in
// `GuildConfig.overrides` under "polls.*" keys.
import { prisma } from "@modest/db";
import { setOverride } from "../settings/repository.js";
import {
  DEFAULT_POLL_SETTINGS,
  PollSettingsSchema,
  type PollData,
  type PollRow,
  type PollSettings,
} from "./schemas.js";

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

export class PollsRepository {
  // ───────────────────────────── Prisma: Poll ─────────────────────────────

  async createPoll(data: {
    guildId: string;
    channelId: string;
    messageId: string;
    question: string;
    options: { label: string; emoji?: string }[];
    anonymous: boolean;
    multi: boolean;
    endsAt: Date | null;
    createdBy: string;
  }): Promise<PollData> {
    const row = await prisma.poll.create({
      data: {
        guildId: data.guildId,
        channelId: data.channelId,
        messageId: data.messageId,
        question: data.question,
        options: data.options as unknown as object,
        votes: {},
        anonymous: data.anonymous,
        multi: data.multi,
        endsAt: data.endsAt,
        createdBy: data.createdBy,
      },
    });
    return this.mapRow(row);
  }

  async getPoll(pollId: string): Promise<PollData | null> {
    const id = Number(pollId);
    if (!Number.isFinite(id)) return null;
    const row = await prisma.poll.findUnique({ where: { id } });
    return row ? this.mapRow(row) : null;
  }

  async getPollByMessageId(
    guildId: string,
    messageId: string,
  ): Promise<PollData | null> {
    const row = await prisma.poll.findFirst({ where: { guildId, messageId } });
    return row ? this.mapRow(row) : null;
  }

  async updatePollVotes(pollId: string, votes: Record<string, number[]>): Promise<void> {
    const id = Number(pollId);
    if (!Number.isFinite(id)) return;
    await prisma.poll.update({ where: { id }, data: { votes } });
  }

  async endPoll(pollId: string): Promise<void> {
    const id = Number(pollId);
    if (!Number.isFinite(id)) return;
    await prisma.poll.update({ where: { id }, data: { ended: true } });
  }

  async getActivePolls(guildId: string): Promise<PollData[]> {
    const rows = await prisma.poll.findMany({ where: { guildId, ended: false } });
    return rows.map((r) => this.mapRow(r));
  }

  // ───────────────────────────── Settings (overrides) ─────────────────────────────

  async getPollSettings(guildId: string): Promise<PollSettings> {
    const row = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { overrides: true },
    });
    const overrides = (row?.overrides as Record<string, unknown> | undefined) ?? {};
    const parsed = PollSettingsSchema.safeParse({
      enabled: asBool(overrides["polls.enabled"], DEFAULT_POLL_SETTINGS.enabled),
    });
    return parsed.success ? parsed.data : DEFAULT_POLL_SETTINGS;
  }

  async setPollSettings(guildId: string, settings: Partial<PollSettings>): Promise<void> {
    if (settings.enabled !== undefined) {
      await setOverride(guildId, "polls.enabled", settings.enabled);
    }
  }

  // ───────────────────────────── helpers ─────────────────────────────

  private mapRow(row: PollRow): PollData {
    return {
      id: String(row.id),
      guildId: row.guildId,
      channelId: row.channelId,
      messageId: row.messageId ?? "",
      question: row.question,
      options: (row.options as { label: string; emoji?: string }[] | undefined) ?? [],
      votes: (row.votes as Record<string, number[]> | undefined) ?? {},
      anonymous: row.anonymous,
      multi: row.multi,
      endsAt: row.endsAt,
      ended: row.ended,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
    };
  }
}

export const pollsRepository = new PollsRepository();

export type { PollData, PollSettings, PollOption } from "./schemas.js";
