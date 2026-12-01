/* global fetch, URL */
import { getToken } from "next-auth/jwt";
import { NextRequest } from "next/dist/server/web/spec-extension/request.js";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import { prisma } from "@modest/db";
import { loadEnv } from "@modest/shared";
import { rateLimit } from "../../../lib/security.js";

loadEnv("dashboard");

/**
 * GET /api/cases?guildId=...&targetId=...&type=...
 * List moderation cases for a guild. Staff only — server-side permission re-check.
 * Used by the appeal page to find a user's ban cases.
 */
export async function GET(
  req: NextRequest,
): Promise<NextResponse> {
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

  const { searchParams } = new URL(req.url);
  const guildId = searchParams.get("guildId");
  const targetId = searchParams.get("targetId");
  const type = searchParams.get("type");

  if (!guildId) {
    return NextResponse.json({ error: "guildId is required" }, { status: 400 });
  }

  // Server-side permission re-check (§32.1)
  const permRes = await fetch(
    `https://discord.com/api/users/@me/guilds`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  let canManage = false;
  let isAdmin = false;
  let botPresent = false;

  if (permRes.ok) {
    const userGuilds = (await permRes.json()) as { id: string; permissions: string; owner: boolean }[];
    const userGuild = userGuilds.find((g) => g.id === guildId);
    if (userGuild) {
      canManage =
        userGuild.owner ||
        (BigInt(userGuild.permissions) & BigInt(0x20)) !== 0n;
    }
  }

  if (!canManage) {
    const config = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { staffRoles: true },
    });
    try {
      const memberRes = await fetch(
        `https://discord.com/api/guilds/${guildId}/members/${userId}`,
        { headers: { Authorization: `Bot ${process.env["DISCORD_TOKEN"]}` } },
      );
      if (memberRes.ok) {
        const member = (await memberRes.json()) as { roles?: string[] };
        const userRoles: string[] = member.roles ?? [];
        const staffRoles = (config?.staffRoles as
          | { admin?: string[]; moderator?: string[]; helper?: string[] }
          | undefined) ?? {};
        isAdmin = userRoles.some((r) => (staffRoles.admin ?? []).includes(r));
      }
    } catch {
      isAdmin = false;
    }
  }

  const guild = await prisma.guild.findUnique({
    where: { id: guildId },
    select: { id: true },
  });
  botPresent = !!guild;

  if (!((canManage || isAdmin) && botPresent)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const where: Record<string, unknown> = { guildId };
  if (targetId) where["targetId"] = targetId;
  if (type) where["type"] = type;

  const cases = await prisma.case.findMany({
    where,
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ cases });
}
