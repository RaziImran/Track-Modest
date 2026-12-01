/* global fetch, URL */
import { getToken } from "next-auth/jwt";
import { NextRequest } from "next/dist/server/web/spec-extension/request.js";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import { prisma } from "@modest/db";
import { z } from "@modest/shared";
import { loadEnv } from "@modest/shared";
import { rateLimit } from "../../../lib/security.js";

loadEnv("dashboard");

/** Zod schema for POST /api/appeals request body (§33 input validation). */
const AppealCreateBody = z.object({
  guildId: z.string().min(1),
  caseId: z.number(),
  answers: z.record(z.string(), z.string()),
});

/**
 * GET /api/appeals?guildId=...
 * List appeals for a guild. Staff only — server-side permission re-check.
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

  if (!guildId) {
    return NextResponse.json(
      { error: "guildId is required" },
      { status: 400 },
    );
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

  const appeals = await prisma.appeal.findMany({
    where: { guildId },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ appeals });
}

/**
 * POST /api/appeals
 * Create an appeal. Authenticated user — enforces appeal rules.
 */
export async function POST(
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
  const body = await req.json();

  const parsed = AppealCreateBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 },
    );
  }

  const { guildId, caseId, answers } = parsed.data;

  // Verify the case exists and is a ban-related case for this user
  const caseRecord = await prisma.case.findUnique({
    where: { id: caseId },
  });

  if (!caseRecord || caseRecord.guildId !== guildId) {
    return NextResponse.json({ error: "Case not found" }, { status: 404 });
  }

  if (caseRecord.targetId !== userId) {
    return NextResponse.json(
      { error: "You can only appeal your own bans" },
      { status: 403 },
    );
  }

  if (
    caseRecord.type !== "BAN" &&
    caseRecord.type !== "TEMPBAN" &&
    caseRecord.type !== "SOFTBAN"
  ) {
    return NextResponse.json(
      { error: "Only ban cases can be appealed" },
      { status: 400 },
    );
  }

  // Check existing appeals for this case (one per case)
  const existingAppeals = await prisma.appeal.findMany({
    where: { guildId, userId },
  });

  // Import pure logic inline to avoid circular dependency issues with route files
  const appealsLib = await import("../../../lib/appeals.js");
  const canAppeal = appealsLib.canAppeal;
  const DEFAULT_APPEAL_CONFIG = appealsLib.DEFAULT_APPEAL_CONFIG;

  const appealCheck = canAppeal(
    existingAppeals as unknown as {
      id: number;
      guildId: string;
      userId: string;
      caseId: number;
      answers: Record<string, string>;
      status: "PENDING" | "APPROVED" | "DENIED";
      reviewerId: string | null;
      reviewNote: string | null;
      createdAt: Date;
      reviewedAt: Date | null;
    }[],
    caseId,
    null, // banDate — we don't store ban date separately; case.createdAt serves as ban date
    DEFAULT_APPEAL_CONFIG,
    new Date(),
  );

  if (!appealCheck.allowed) {
    return NextResponse.json(
      { error: appealCheck.reason },
      { status: 403 },
    );
  }

  // One appeal per case: check if a non-denied appeal already exists for this case
  const existingForCase = existingAppeals.filter(
    (a) => a.caseId === caseId && a.status !== "DENIED",
  );
  if (existingForCase.length > 0) {
    return NextResponse.json(
      { error: "An appeal already exists for this case." },
      { status: 403 },
    );
  }

  const appeal = await prisma.appeal.create({
    data: {
      guildId,
      userId,
      caseId,
      answers,
      status: "PENDING",
    },
  });

  return NextResponse.json({ appeal }, { status: 201 });
}
