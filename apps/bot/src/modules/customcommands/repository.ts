// §18.3 Custom commands repository — Prisma CustomCommand rows + Redis cooldown.
// Module settings live in GuildConfig.overrides under "customcommands.*".
import { prisma } from "@modest/db";
import { createRedis, type Redis } from "@modest/shared";
import { setOverride } from "../settings/repository.js";
import {
  coerceCooldown,
  coerceMatchMode,
  DEFAULT_COOLDOWN_SEC,
  normalizeCommandName,
} from "./service.js";
import {
  defaultCustomCommandsSettings,
  type CreateCustomCommandInput,
  type CustomCommandDef,
  type CustomCommandsSettings,
  type CustomResponse,
} from "./schemas.js";

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true) return true;
  if (value === false) return false;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
}

function parseResponse(raw: unknown): CustomResponse {
  if (raw && typeof raw === "object") return raw as CustomResponse;
  return {};
}

function mapRow(row: {
  id: number;
  guildId: string;
  trigger: string;
  kind: string;
  matchMode: string;
  response: unknown;
  allowedRoles: string[];
  cooldownSec: number;
  uses: number;
  createdBy: string;
  createdAt: Date;
}): CustomCommandDef {
  return {
    id: row.id,
    guildId: row.guildId,
    trigger: row.trigger,
    kind: row.kind === "autoresponder" ? "autoresponder" : "command",
    matchMode: coerceMatchMode(row.matchMode),
    response: parseResponse(row.response),
    allowedRoles: Array.isArray(row.allowedRoles) ? row.allowedRoles : [],
    cooldownSec: coerceCooldown(row.cooldownSec),
    uses: row.uses,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

export interface CustomCommandsRepositoryDeps {
  redisUrl: string;
}

export class CustomCommandsRepository {
  private redis: Redis;

  constructor(deps: CustomCommandsRepositoryDeps) {
    this.redis = createRedis(deps.redisUrl);
  }

  // ───────────────────────────── Prisma: definitions ─────────────────────────────

  async listByGuild(guildId: string): Promise<CustomCommandDef[]> {
    const rows = await prisma.customCommand.findMany({
      where: { guildId },
      orderBy: { id: "asc" },
    });
    return rows.map((r) => mapRow(r));
  }

  async listCommands(guildId: string): Promise<CustomCommandDef[]> {
    const rows = await prisma.customCommand.findMany({
      where: { guildId, kind: "command" },
      orderBy: { trigger: "asc" },
    });
    return rows.map((r) => mapRow(r));
  }

  async listAutoresponders(guildId: string): Promise<CustomCommandDef[]> {
    const rows = await prisma.customCommand.findMany({
      where: { guildId, kind: "autoresponder" },
      orderBy: { id: "asc" },
    });
    return rows.map((r) => mapRow(r));
  }

  async getById(guildId: string, id: number): Promise<CustomCommandDef | null> {
    const row = await prisma.customCommand.findFirst({ where: { id, guildId } });
    return row ? mapRow(row) : null;
  }

  async findByName(guildId: string, name: string): Promise<CustomCommandDef | null> {
    const row = await prisma.customCommand.findFirst({
      where: { guildId, kind: "command", trigger: normalizeCommandName(name) },
    });
    return row ? mapRow(row) : null;
  }

  async create(input: CreateCustomCommandInput): Promise<CustomCommandDef> {
    const cooldown = input.cooldownSec ?? DEFAULT_COOLDOWN_SEC;
    const row = await prisma.customCommand.create({
      data: {
        guildId: input.guildId,
        trigger: normalizeCommandName(input.trigger),
        kind: input.kind,
        matchMode: input.matchMode ?? "exact",
        response: input.response as unknown as object,
        allowedRoles: input.allowedRoles ?? [],
        cooldownSec: cooldown,
        createdBy: input.createdBy,
      },
    });
    return mapRow(row);
  }

  async updateResponse(
    guildId: string,
    id: number,
    response: CustomResponse,
  ): Promise<CustomCommandDef | null> {
    const row = await prisma.customCommand.updateMany({
      where: { id, guildId },
      data: { response: response as unknown as object },
    });
    if (row.count === 0) return null;
    return this.getById(guildId, id);
  }

  async delete(guildId: string, id: number): Promise<boolean> {
    const result = await prisma.customCommand.deleteMany({ where: { id, guildId } });
    return result.count > 0;
  }

  async incrementUses(guildId: string, id: number): Promise<void> {
    await prisma.customCommand.updateMany({
      where: { id, guildId },
      data: { uses: { increment: 1 } },
    });
  }

  // ───────────────────────────── Prisma: module settings (overrides) ─────────────

  async getSettings(guildId: string): Promise<CustomCommandsSettings> {
    const row = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { overrides: true },
    });
    const overrides = (row?.overrides as Record<string, unknown> | undefined) ?? {};
    return {
      enabled: asBool(
        overrides["customcommands.enabled"],
        defaultCustomCommandsSettings.enabled,
      ),
      defaultCooldownSec: coerceCooldown(overrides["customcommands.defaultCooldownSec"]),
    };
  }

  async setSetting(
    guildId: string,
    path: keyof CustomCommandsSettings,
    value: unknown,
  ): Promise<void> {
    await setOverride(guildId, `customcommands.${path}`, value);
  }

  // ───────────────────────────── Redis: per-responder per-channel cooldown ───────

  private cooldownKey(responderId: number, channelId: string): string {
    return `cc:cd:${responderId}:${channelId}`;
  }

  /**
   * Try to claim the cooldown slot for a responder in a channel.
   * Returns true when allowed (slot set), false when still cooling down.
   */
  async tryAcquireCooldown(
    responderId: number,
    channelId: string,
    cooldownSec: number,
  ): Promise<boolean> {
    if (cooldownSec <= 0) return true;
    try {
      const set = await this.redis.set(
        this.cooldownKey(responderId, channelId),
        "1",
        "EX",
        cooldownSec,
        "NX",
      );
      return set === "OK";
    } catch {
      // Redis unavailable → fail open (do not silently drop responses).
      return true;
    }
  }

  async disconnect(): Promise<void> {
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }
}