// §27.6 AI story adventure repository — Redis (state) + Prisma (badges via profile system).
import { createRedis, type Redis } from "@modest/shared";
import { prisma } from "@modest/db";
import { AdventureState, AdventureStateSchema } from "./schemas.js";

const REDIS_URL = process.env["REDIS_URL"] ?? "redis://localhost:6379";
const STATE_TTL_SEC = 24 * 60 * 60; // 24 hours

function stateKey(guildId: string, channelId: string): string {
  return `storyadventure:${guildId}:${channelId}`;
}

export class StoryAdventureRepository {
  private redis: Redis;

  constructor(redisUrl: string = REDIS_URL) {
    this.redis = createRedis(redisUrl);
  }

  /** Get the current adventure state for a channel. */
  async getState(guildId: string, channelId: string): Promise<AdventureState | null> {
    const key = stateKey(guildId, channelId);
    const data = await this.redis.get(key);
    if (!data) return null;
    try {
      const parsed = JSON.parse(data);
      const result = AdventureStateSchema.safeParse(parsed);
      return result.success ? result.data : null;
    } catch {
      return null;
    }
  }

  /** Save adventure state to Redis. */
  async saveState(state: AdventureState): Promise<void> {
    const key = stateKey(state.guildId, state.channelId);
    await this.redis.set(key, JSON.stringify(state), "EX", STATE_TTL_SEC);
  }

  /** Delete adventure state (on end/expiry). */
  async deleteState(guildId: string, channelId: string): Promise<void> {
    const key = stateKey(guildId, channelId);
    await this.redis.del(key);
  }

  /** Check if an adventure is active in a channel. */
  async hasActiveAdventure(guildId: string, channelId: string): Promise<boolean> {
    const state = await this.getState(guildId, channelId);
    return state !== null && !state.ended;
  }

  /** Grant a badge to a user via the profile system (MemberBadgeRecord). */
  async grantBadge(guildId: string, userId: string, badgeKey: string): Promise<{ granted: boolean; alreadyHad: boolean }> {
    // Check if badge exists
    const badge = await prisma.badge.findUnique({ where: { key: badgeKey } });
    if (!badge) {
      return { granted: false, alreadyHad: false };
    }

    // Check if user already has it
    const existing = await prisma.memberBadge.findUnique({
      where: { guildId_userId_badgeKey: { guildId, userId, badgeKey } },
    });
    if (existing) {
      return { granted: false, alreadyHad: true };
    }

    // Grant badge
    await prisma.memberBadge.create({
      data: { guildId, userId, badgeKey },
    });
    return { granted: true, alreadyHad: false };
  }

  /** Check if badge exists. */
  async badgeExists(badgeKey: string): Promise<boolean> {
    const badge = await prisma.badge.findUnique({ where: { key: badgeKey } });
    return !!badge;
  }

  /** Create adventure badge entries if they don't exist (for seeding). */
  async ensureBadgesExist(): Promise<void> {
    const badges = [
      { key: "adventure_fantasy", name: "Fantasy Explorer", description: "Completed a Fantasy story adventure", icon: "⚔️", hidden: false },
      { key: "adventure_sci_fi", name: "Star Voyager", description: "Completed a Sci-Fi story adventure", icon: "🚀", hidden: false },
      { key: "adventure_mystery", name: "Mystery Solver", description: "Completed a Mystery story adventure", icon: "🔍", hidden: false },
      { key: "adventure_horror", name: "Nightmare Survivor", description: "Completed a Horror story adventure", icon: "👻", hidden: false },
      { key: "adventure_post_apocalyptic", name: "Wasteland Wanderer", description: "Completed a Post-Apocalyptic story adventure", icon: "☢️", hidden: false },
      { key: "adventure_steampunk", name: "Gearhead", description: "Completed a Steampunk story adventure", icon: "⚙️", hidden: false },
    ];

    for (const badge of badges) {
      await prisma.badge.upsert({
        where: { key: badge.key },
        create: badge,
        update: {},
      });
    }
  }

  async close(): Promise<void> {
    await this.redis.quit();
  }
}

export const storyAdventureRepository = new StoryAdventureRepository();