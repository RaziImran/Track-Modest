/* global fetch */
import { getToken } from "next-auth/jwt";
import { NextRequest } from "next/dist/server/web/spec-extension/request.js";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import { prisma } from "@modest/db";
import type { AppealStatus } from "@prisma/client";
import { z } from "@modest/shared";
import { loadEnv } from "@modest/shared";
import { rateLimit } from "../../../../../lib/security.js";

loadEnv("dashboard");

/** Zod schema for POST /api/appeals/[appealId]/decision request body (§33). */
const AppealDecisionBody = z.object({
  decision: z
    .string()
    .min(1)
    .transform((val) => val.trim().toLowerCase())
    .refine(
      (val) => val === "approve" || val === "deny" || val === "discuss",
      { message: "Decision must be approve, deny, or discuss" },
    ),
  note: z.string().optional(),
});

/**
 * POST /api/appeals/[appealId]/decision
 * Staff decision on an appeal: approve (unban), deny, or discuss (create thread).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { appealId: string } },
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
  const appealId = Number(params.appealId);

  if (!appealId) {
    return NextResponse.json({ error: "Invalid appeal ID" }, { status: 400 });
  }

  // §33 Rate limiting: 60 requests per minute per user
  const rl = await rateLimit(userId, 60, 60000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests", retryAfter: rl.reset },
      { status: 429 },
    );
  }

  const body = await req.json();

  const parsed = AppealDecisionBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { decision, note } = parsed.data;

  // Fetch the appeal
  const appeal = await prisma.appeal.findUnique({
    where: { id: appealId },
  });

  if (!appeal) {
    return NextResponse.json({ error: "Appeal not found" }, { status: 404 });
  }

  if (appeal.status !== "PENDING") {
    return NextResponse.json(
      { error: "Appeal already decided" },
      { status: 400 },
    );
  }

  // Server-side permission re-check for the guild (§32.1)
  const permRes = await fetch(
    `https://discord.com/api/users/@me/guilds`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  let canManage = false;
  let isAdmin = false;
  let botPresent = false;

  if (permRes.ok) {
    const userGuilds = (await permRes.json()) as { id: string; permissions: string; owner: boolean }[];
    const userGuild = userGuilds.find((g) => g.id === appeal.guildId);
    if (userGuild) {
      canManage =
        userGuild.owner ||
        (BigInt(userGuild.permissions) & BigInt(0x20)) !== 0n;
    }
  }

  if (!canManage) {
    const config = await prisma.guildConfig.findUnique({
      where: { guildId: appeal.guildId },
      select: { staffRoles: true },
    });
    try {
      const memberRes = await fetch(
        `https://discord.com/api/guilds/${appeal.guildId}/members/${userId}`,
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
    where: { id: appeal.guildId },
    select: { id: true },
  });
  botPresent = !!guild;

  if (!((canManage || isAdmin) && botPresent)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Decision was validated and normalized by the Zod schema above.
  const d = decision;
  const status = d.toUpperCase() as AppealStatus;

  const updated = await prisma.appeal.update({
    where: { id: appealId },
    data: {
      status,
      reviewerId: userId,
      reviewNote: note ?? null,
      reviewedAt: new Date(),
    },
  });

  // If approved, unban the user via Discord REST
  if (d === "approve") {
    try {
      const caseRecord = await prisma.case.findUnique({
        where: { id: appeal.caseId },
      });
      if (caseRecord) {
        await fetch(
          `https://discord.com/api/guilds/${appeal.guildId}/bans/${caseRecord.targetId}`,
          {
            method: "DELETE",
            headers: {
              Authorization: `Bot ${process.env["DISCORD_TOKEN"]}`,
            },
          },
        );
      }
    } catch {
      // Unban failure doesn't roll back the appeal decision; staff can retry
    }
  }

  return NextResponse.json({ appeal: updated });
}
