/* global fetch */
import { getToken } from "next-auth/jwt";
import { createRedis } from "@modest/shared";
import { loadEnv, getEnv } from "@modest/shared";
import { NextRequest } from "next/dist/server/web/spec-extension/request.js";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import { prisma } from "@modest/db";
import type { GuildConfig } from "@prisma/client";
import {
  filterAccessibleGuilds,
  addBotGuilds,
  type DiscordGuild,
} from "../../../lib/guilds.js";
import { rateLimit } from "../../../lib/security.js";

loadEnv("dashboard");

const redis = createRedis(getEnv()["REDIS_URL"]);

const GUILD_PERMISSION_CACHE_TTL = 60; // seconds

export async function GET(req: NextRequest) {
  const token = await getToken({
    req,
    secret: process.env["NEXTAUTH_SECRET"]!,
  });

  if (!token?.["discordId"]) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = token["discordId"] as string;
  const accessToken = token["accessToken"] as string;

  // §33 Rate limiting: 60 requests per minute per user
  const rl = await rateLimit(userId, 60, 60000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests", retryAfter: rl.reset },
      { status: 429 },
    );
  }

  // Check cache first
  const cacheKey = `dashboard:guilds:${userId}`;
  const cached = await redis.get(cacheKey);
  if (cached) {
    return NextResponse.json(JSON.parse(cached));
  }

  // Fetch user's Discord guilds
  const discordRes = await fetch("https://discord.com/api/users/@me/guilds", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!discordRes.ok) {
    return NextResponse.json(
      { error: "Failed to fetch Discord guilds" },
      { status: 502 },
    );
  }

  const guilds: DiscordGuild[] = (await discordRes.json()) as DiscordGuild[];

  // Fetch guild configs from DB (for staff role checks)
  const guildIds = guilds.map((g) => g.id);
  const configs = await prisma.guildConfig.findMany({
    where: { guildId: { in: guildIds } },
  });
  const guildConfigs = new Map(configs.map((c) => [c.guildId, c]));

  // Fetch guilds where the bot is present
  const botGuilds = await prisma.guild.findMany({
    where: { id: { in: guildIds } },
    select: { id: true },
  });
  const botGuildIds = new Set(botGuilds.map((g) => g.id));

  // For staff checks, fetch the user's roles in each guild from Discord
  const userRoleIdsByGuild = new Map<string, string[]>();
  for (const g of guilds) {
    const canManage =
      g.owner || (BigInt(g.permissions) & BigInt(0x20)) !== 0n;
    if (canManage || g.owner) {
      userRoleIdsByGuild.set(g.id, []);
      continue;
    }
    try {
      const memberRes = await fetch(
        `https://discord.com/api/guilds/${g.id}/members/${userId}`,
        {
          headers: { Authorization: `Bot ${process.env["DISCORD_TOKEN"]}` },
        },
      );
      if (memberRes.ok) {
        const member = (await memberRes.json()) as { roles?: string[] };
        userRoleIdsByGuild.set(g.id, member.roles ?? []);
      } else {
        userRoleIdsByGuild.set(g.id, []);
      }
    } catch {
      userRoleIdsByGuild.set(g.id, []);
    }
  }

  const accessible = filterAccessibleGuilds(
    guilds,
    userRoleIdsByGuild,
    guildConfigs as Map<string, GuildConfig>,
    botGuildIds,
  );

  const addBot = addBotGuilds(
    guilds,
    userRoleIdsByGuild,
    guildConfigs as Map<string, GuildConfig>,
    botGuildIds,
  );

  const result = { accessible, addBot };

  // Cache for 60 seconds per §32.1
  await redis.setex(cacheKey, GUILD_PERMISSION_CACHE_TTL, JSON.stringify(result));

  return NextResponse.json(result);
}
