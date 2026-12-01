/* global fetch */
import { getToken } from "next-auth/jwt";
import { NextRequest } from "next/dist/server/web/spec-extension/request.js";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import { prisma } from "@modest/db";
import { rateLimit } from "../../../../../lib/security.js";

/**
 * Re-checks permission server-side for the guildId in the request (§32.1).
 * Never trusts the client. Returns whether the session user can administer
 * this guild in the dashboard.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { guildId: string } },
) {
  const token = await getToken({
    req,
    secret: process.env["NEXTAUTH_SECRET"]!,
  });

  if (!token?.["discordId"]) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = token["discordId"] as string;
  const guildId = params.guildId;
  const accessToken = token["accessToken"] as string;

  // §33 Rate limiting: 60 requests per minute per user
  const rl = await rateLimit(userId, 60, 60000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests", retryAfter: rl.reset },
      { status: 429 },
    );
  }

  // Check guild config for staff roles
  const config = await prisma.guildConfig.findUnique({
    where: { guildId },
    select: { staffRoles: true, guildId: true },
  });

  // Check bot presence
  const guild = await prisma.guild.findUnique({
    where: { id: guildId },
    select: { id: true },
  });
  const botPresent = !!guild;

  // Check Discord permissions via guilds API
  const discordRes = await fetch(
    "https://discord.com/api/users/@me/guilds",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  let canManage = false;
  let isAdmin = false;

  if (discordRes.ok) {
    const userGuilds: {
      id: string;
      permissions: string;
      owner: boolean;
    }[] = (await discordRes.json()) as {
      id: string;
      permissions: string;
      owner: boolean;
    }[];
    const userGuild = userGuilds.find((g) => g.id === guildId);
    if (userGuild) {
      canManage =
        userGuild.owner ||
        (BigInt(userGuild.permissions) & BigInt(0x20)) !== 0n;
    }
  }

  // Staff check: fetch user's roles in this guild
  if (!canManage && config) {
    try {
      const memberRes = await fetch(
        `https://discord.com/api/guilds/${guildId}/members/${userId}`,
        {
          headers: { Authorization: `Bot ${process.env["DISCORD_TOKEN"]}` },
        },
      );
      if (memberRes.ok) {
        const member = (await memberRes.json()) as { roles?: string[] };
        const userRoles: string[] = member.roles ?? [];
        const staffRoles = (config.staffRoles as
          | { admin?: string[]; moderator?: string[]; helper?: string[] }
          | undefined) ?? {};
        const adminRoles = staffRoles.admin ?? [];
        isAdmin = userRoles.some((r) => adminRoles.includes(r));
      }
    } catch {
      isAdmin = false;
    }
  }

  const permitted = (canManage || isAdmin) && botPresent;

  return NextResponse.json({
    guildId,
    userId,
    permitted,
    canManage,
    isAdmin,
    botPresent,
  });
}
