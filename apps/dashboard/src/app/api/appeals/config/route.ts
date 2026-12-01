/* global URL */
import { getToken } from "next-auth/jwt";
import { NextRequest } from "next/dist/server/web/spec-extension/request.js";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import { loadEnv } from "@modest/shared";
import { rateLimit } from "../../../../lib/security.js";

loadEnv("dashboard");

/**
 * GET /api/appeals/config?guildId=...
 * Returns appeal configuration (questions, cooldown, max appeals) for a guild.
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

  // Return default appeal config; guild-specific overrides can be added later
  // from GuildConfig.overrides under "appeals.*" keys.
  const questions = [
    { id: "reason", question: "Why were you banned?", required: true },
    { id: "unban", question: "Why should we unban you?", required: true },
    { id: "else", question: "Anything else?", required: false },
  ];

  return NextResponse.json({
    questions,
    minDaysAfterBan: 0,
    maxAppealsPerUser: 3,
  });
}
