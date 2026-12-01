import { prisma } from "@modest/db";
import { createRedis } from "@modest/shared";

export type HealthStatus = "ok" | "degraded";

export interface HealthReport {
  status: HealthStatus;
  gateway: boolean;
  db: boolean;
  redis: boolean;
  timestamp: string;
}

export function buildHealthReport(
  gateway: boolean,
  db: boolean,
  redis: boolean,
  now: Date = new Date(),
): HealthReport {
  const ok = gateway && db && redis;
  return {
    status: ok ? "ok" : "degraded",
    gateway,
    db,
    redis,
    timestamp: now.toISOString(),
  };
}

let redis: ReturnType<typeof createRedis> | null = null;

export function setHealthClients(redisClient: ReturnType<typeof createRedis>): void {
  redis = redisClient;
}

export async function checkHealth(gatewayReady: boolean): Promise<HealthReport> {
  let dbOk = false;
  let redisOk = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  if (redis) {
    try {
      await redis.ping();
      redisOk = true;
    } catch {
      redisOk = false;
    }
  }

  return buildHealthReport(gatewayReady, dbOk, redisOk);
}