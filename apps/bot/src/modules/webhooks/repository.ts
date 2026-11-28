// §19.2 Outgoing webhooks — Prisma repository layer.
import { prisma } from "@modest/db";
import type { AddWebhookInput, WebhookRecord } from "./schemas.js";

export class OutgoingWebhookRepository {
  /** Create a new outgoing webhook. */
  async create(input: AddWebhookInput & { guildId: string; secret: string }): Promise<WebhookRecord> {
    const row = await prisma.outgoingWebhook.create({
      data: {
        guildId: input.guildId,
        name: input.name ?? null,
        url: input.url,
        secret: input.secret,
        events: input.events.join(","),
        channelId: input.channelId ?? null,
        active: true,
      },
    });
    return this.mapRow(row);
  }

  /** List active webhooks for a guild. */
  async listByGuild(guildId: string): Promise<WebhookRecord[]> {
    const rows = await prisma.outgoingWebhook.findMany({
      where: { guildId, active: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => this.mapRow(row));
  }

  /** Get a single webhook by ID. */
  async get(webhookId: string): Promise<WebhookRecord | null> {
    const row = await prisma.outgoingWebhook.findUnique({
      where: { id: BigInt(webhookId) },
    });
    return row ? this.mapRow(row) : null;
  }

  /** Deactivate a webhook (soft delete). */
  async remove(webhookId: string, guildId: string): Promise<boolean> {
    const result = await prisma.outgoingWebhook.updateMany({
      where: { id: BigInt(webhookId), guildId, active: true },
      data: { active: false },
    });
    return result.count > 0;
  }

  /** Count active webhooks for a guild (for the 5-feed-style limit, shared pattern). */
  async countActive(guildId: string): Promise<number> {
    return prisma.outgoingWebhook.count({ where: { guildId, active: true } });
  }

  private mapRow(row: { id: bigint; guildId: string; name: string | null; url: string; secret: string; events: string; channelId: string | null; active: boolean; createdAt: Date; updatedAt: Date }): WebhookRecord {
    return {
      id: row.id.toString(),
      guildId: row.guildId,
      name: row.name,
      url: row.url,
      secret: row.secret,
      events: row.events,
      channelId: row.channelId,
      active: row.active,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}

export const outgoingWebhookRepository = new OutgoingWebhookRepository();
