import { getServerSession } from "next-auth";
import { authOptions } from "../lib/auth.js";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import { createRedis } from "@modest/shared";
import { loadEnv, getEnv } from "@modest/shared";

loadEnv("dashboard");

const redis = createRedis(getEnv()["REDIS_URL"]);

export async function GET() {
  const session = await getServerSession(authOptions);
  const user = session?.user as { id?: string } | null;

  if (!user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = user.id;
  const cacheKey = `dashboard:guilds:${userId}`;
  const cached = await redis.get(cacheKey);
  if (cached) {
    return NextResponse.json(JSON.parse(cached));
  }

  return NextResponse.json(
    { error: "No cached guild data. Please refresh." },
    { status: 404 },
  );
}
