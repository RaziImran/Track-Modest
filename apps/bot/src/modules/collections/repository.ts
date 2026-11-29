// §40.3 Collections — Prisma repository layer.
import { prisma } from "@modest/db";
import type {
  BadgeRecord,
  CollectionsServiceDeps,
  MemberBadgeRecord,
} from "./schemas.js";

export class CollectionsRepository {
  /** All badge definitions from the Badge table. */
  async getBadges(): Promise<BadgeRecord[]> {
    const rows = await prisma.badge.findMany({ orderBy: { key: "asc" } });
    return rows.map((row) => ({
      key: row.key,
      name: row.name,
      description: row.description,
      icon: row.icon,
      hidden: row.hidden,
    }));
  }

  /** Badges earned by a member in a guild. */
  async getMemberBadges(guildId: string, userId: string): Promise<MemberBadgeRecord[]> {
    const rows = await prisma.memberBadge.findMany({
      where: { guildId, userId },
      orderBy: { earnedAt: "asc" },
    });
    return rows.map((row) => ({
      guildId: row.guildId,
      userId: row.userId,
      badgeKey: row.badgeKey,
      earnedAt: row.earnedAt,
    }));
  }

  /** Idempotently grant a badge to a member (upsert on the composite id). */
  async grantMemberBadge(guildId: string, userId: string, badgeKey: string): Promise<void> {
    await prisma.memberBadge.upsert({
      where: { guildId_userId_badgeKey: { guildId, userId, badgeKey } },
      create: { guildId, userId, badgeKey },
      update: {},
    });
  }

  /** Check whether a member already owns a badge. */
  async hasMemberBadge(guildId: string, userId: string, badgeKey: string): Promise<boolean> {
    const row = await prisma.memberBadge.findUnique({
      where: { guildId_userId_badgeKey: { guildId, userId, badgeKey } },
      select: { badgeKey: true },
    });
    return row !== null;
  }

  /** Inventory items owned by a member (reused for item collections). */
  async getInventoryItems(input: {
    guildId: string;
    userId: string;
  }): Promise<Array<{ itemKey: string; quantity: number }>> {
    const rows = await prisma.inventoryItem.findMany({
      where: { guildId: input.guildId, userId: input.userId },
      orderBy: { itemKey: "asc" },
    });
    return rows.map((row) => ({ itemKey: row.itemKey, quantity: row.quantity }));
  }

  /** Build service deps from this repository instance. */
  static createServiceDeps(repo: CollectionsRepository): CollectionsServiceDeps {
    return {
      getBadges: () => repo.getBadges(),
      getMemberBadges: (guildId: string, userId: string) => repo.getMemberBadges(guildId, userId),
      grantMemberBadge: (guildId: string, userId: string, badgeKey: string) =>
        repo.grantMemberBadge(guildId, userId, badgeKey),
      hasMemberBadge: (guildId: string, userId: string, badgeKey: string) =>
        repo.hasMemberBadge(guildId, userId, badgeKey),
      getInventoryItems: (input: { guildId: string; userId: string }) =>
        repo.getInventoryItems(input),
    };
  }
}

export const collectionsRepository = new CollectionsRepository();
