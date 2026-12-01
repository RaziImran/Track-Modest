import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import { prisma } from "@modest/db";
import { createRedis } from "@modest/shared";

export async function GET(): Promise<NextResponse> {
  let dbOk = false;
  let redisOk = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  try {
    const redisUrl = process.env["REDIS_URL"] ?? "redis://localhost:6379";
    const redisClient = createRedis(redisUrl);
    await redisClient.connect();
    await redisClient.ping();
    await redisClient.quit();
    redisOk = true;
  } catch {
    redisOk = false;
  }

  const ok = dbOk && redisOk;

  return NextResponse.json(
    {
      status: ok ? "ok" : "degraded",
      db: dbOk,
      redis: redisOk,
      timestamp: new Date().toISOString(),
    },
    { status: ok ? 200 : 503 },
  );
}