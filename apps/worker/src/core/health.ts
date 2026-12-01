import { prisma } from "@modest/db";
import { createRedis } from "@modest/shared";

export type HealthStatus = "ok" | "degraded";

export interface HealthReport {
  status: HealthStatus;
  db: boolean;
  redis: boolean;
  queues: boolean;
  timestamp: string;
}

export function buildHealthReport(
  db: boolean,
  redis: boolean,
  queues: boolean,
  now: Date = new Date(),
): HealthReport {
  const ok = db && redis && queues;
  return {
    status: ok ? "ok" : "degraded",
    db,
    redis,
    queues,
    timestamp: now.toISOString(),
  };
}

let redis: ReturnType<typeof createRedis> | null = null;
let queuesHealthy = false;

export function setHealthClients(
  redisClient: ReturnType<typeof createRedis>,
  queues: boolean,
): void {
  redis = redisClient;
  queuesHealthy = queues;
}

export async function checkHealth(): Promise<HealthReport> {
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

  return buildHealthReport(dbOk, redisOk, queuesHealthy);
}