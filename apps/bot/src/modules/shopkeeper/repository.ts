// §26 Shopkeeper idle tycoon — Prisma repository layer.
// Persists the ShopkeeperSave row and coin movements. Goods are Float; coins are
// BigInt via the Wallet + LedgerEntry tables (reason "shop_sale" / "shop_buy").
// The composite JSON in ShopkeeperSave.buildings holds { counts, clicks, orders,
// orderDay } because the existing schema has no dedicated columns for those.
import { prisma } from "@modest/db";
import type { Order, ShopkeeperSave, Theme } from "./schemas.js";
import { DEFAULT_THEME } from "./schemas.js";

/** Interactive-transaction client type (Prisma tx). */
type Tx = {
  shopkeeperSave: {
    findUnique: (_args: unknown) => Promise<ShopRow | null>;
    upsert: (_args: unknown) => Promise<ShopRow>;
  };
  wallet: {
    findUnique: (_args: unknown) => Promise<WalletRow | null>;
    create: (_args: unknown) => Promise<WalletRow>;
    update: (_args: unknown) => Promise<WalletRow>;
  };
  ledgerEntry: { create: (_args: unknown) => Promise<unknown> };
};

interface ShopRow {
  guildId: string;
  userId: string;
  theme: string;
  goods: number;
  buildings: unknown;
  upgrades: string[];
  lifetimeEarned: number;
  prestigeStars: number;
  lastTickAt: Date;
}

interface WalletRow {
  coins: bigint;
  bank: bigint;
}

interface BuildingsJson {
  counts: Record<string, number>;
  clicks: number;
  orders: Order[];
  orderDay: string;
}

export class ShopkeeperRepository {
  // ───────────────────────────── load / persist ─────────────────────────────

  async getSave(guildId: string, userId: string): Promise<ShopkeeperSave | null> {
    const row = await prisma.shopkeeperSave.findUnique({
      where: { guildId_userId: { guildId, userId } },
    });
    return row ? this.mapRow(row) : null;
  }

  async getSaveTx(tx: Tx, guildId: string, userId: string): Promise<ShopkeeperSave | null> {
    const row = await tx.shopkeeperSave.findUnique({
      where: { guildId_userId: { guildId, userId } },
    });
    return row ? this.mapRow(row) : null;
  }

  /** Insert or overwrite the full save state. */
  async upsertSaveTx(tx: Tx, save: ShopkeeperSave): Promise<ShopkeeperSave> {
    const data = this.toRowData(save);
    const row = await tx.shopkeeperSave.upsert({
      where: { guildId_userId: { guildId: save.guildId, userId: save.userId } },
      create: { guildId: save.guildId, userId: save.userId, ...data },
      update: data,
    });
    return this.mapRow(row);
  }

  // ───────────────────────────── coins (BigInt) ─────────────────────────────

  /** Credit coins (sale / order payout) and append a ledger entry. */
  async creditCoinsTx(
    tx: Tx,
    guildId: string,
    userId: string,
    amount: bigint,
    reason: string,
    ref?: string,
  ): Promise<bigint> {
    if (amount <= 0n) throw new Error("credit amount must be positive");
    const wallet = await tx.wallet.findUnique({ where: { guildId_userId: { guildId, userId } } });
    let balanceAfter: bigint;
    if (!wallet) {
      const created = (await tx.wallet.create({
        data: { guildId, userId, coins: amount, bank: 0n },
      })) as WalletRow;
      balanceAfter = created.coins;
    } else {
      balanceAfter = wallet.coins + amount;
      await tx.wallet.update({
        where: { guildId_userId: { guildId, userId } },
        data: { coins: balanceAfter },
      });
    }
    await tx.ledgerEntry.create({
      data: { guildId, userId, delta: amount, balanceAfter, reason, ref: ref ?? null },
    });
    return balanceAfter;
  }

  /** Debit coins (buying producers/upgrades). Returns false if insufficient. */
  async debitCoinsTx(
    tx: Tx,
    guildId: string,
    userId: string,
    amount: bigint,
    reason: string,
    ref?: string,
  ): Promise<boolean> {
    if (amount <= 0n) return true;
    const wallet = await tx.wallet.findUnique({ where: { guildId_userId: { guildId, userId } } });
    const current = wallet?.coins ?? 0n;
    if (current < amount) return false;
    const balanceAfter = current - amount;
    if (wallet) {
      await tx.wallet.update({
        where: { guildId_userId: { guildId, userId } },
        data: { coins: balanceAfter },
      });
    } else {
      await tx.wallet.create({
        data: { guildId, userId, coins: balanceAfter, bank: 0n },
      });
    }
    await tx.ledgerEntry.create({
      data: { guildId, userId, delta: -amount, balanceAfter, reason, ref: ref ?? null },
    });
    return true;
  }

  /** Read a wallet's coin balance (BigInt). */
  async getCoins(guildId: string, userId: string): Promise<bigint> {
    const wallet = await prisma.wallet.findUnique({
      where: { guildId_userId: { guildId, userId } },
      select: { coins: true },
    });
    return wallet?.coins ?? 0n;
  }

  // ───────────────────────────── transaction ─────────────────────────────

  /**
   * Run `fn` inside a serializable transaction so concurrent interactions
   * (e.g. 50 parallel sells) cannot double-spend goods or coins (§26.10).
   */
  async transact<T>(fn: (_tx: Tx) => Promise<T>): Promise<T> {
    return prisma.$transaction((tx) => fn(tx as unknown as Tx), {
      isolationLevel: "Serializable",
    });
  }

  // ───────────────────────────── mapping ─────────────────────────────

  private toRowData(save: ShopkeeperSave) {
    const json: BuildingsJson = {
      counts: save.buildings,
      clicks: save.clicks,
      orders: save.orders,
      orderDay: save.orderDay,
    };
    return {
      theme: save.theme,
      goods: save.goods,
      buildings: json,
      upgrades: save.upgrades,
      lifetimeEarned: save.lifetimeEarned,
      prestigeStars: save.prestigeStars,
      lastTickAt: new Date(save.lastTickAt),
    };
  }

  private mapRow(row: ShopRow): ShopkeeperSave {
    const raw = (row.buildings ?? {}) as Partial<BuildingsJson> & Record<string, number>;
    const counts = (raw.counts ?? (raw as Record<string, number>)) as Record<string, number>;
    return {
      guildId: row.guildId,
      userId: row.userId,
      theme: (row.theme as Theme) ?? DEFAULT_THEME,
      goods: row.goods,
      buildings: counts ?? {},
      upgrades: row.upgrades ?? [],
      lifetimeEarned: row.lifetimeEarned,
      prestigeStars: row.prestigeStars,
      lastTickAt: row.lastTickAt.getTime(),
      clicks: typeof raw.clicks === "number" ? raw.clicks : 0,
      orders: Array.isArray(raw.orders) ? raw.orders : [],
      orderDay: typeof raw.orderDay === "string" ? raw.orderDay : "",
    };
  }
}

export const shopkeeperRepository = new ShopkeeperRepository();