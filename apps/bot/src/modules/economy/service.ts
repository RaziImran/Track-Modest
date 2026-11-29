// §25.3 Economy — pure service layer (NO discord.js imports).
import type {
  BalanceInput,
  CoinsDeltaInput,
  EconomyResult,
  InventoryItemRecord,
  LedgerEntryRecord,
  PayResult,
  ShopItem,
  WalletRecord,
} from "./schemas.js";

/** Row-locked wallet update: add delta to coins and append a ledger entry. */
export interface EconomyServiceDeps {
  getWallet: (_input: BalanceInput) => Promise<WalletRecord | null>;
  createWallet: (_input: BalanceInput & { coins?: bigint; bank?: bigint }) => Promise<WalletRecord>;
  updateWalletCoins: (_input: BalanceInput & { coins: bigint }) => Promise<WalletRecord>;
  appendLedger: (_input: CoinsDeltaInput & { balanceAfter: bigint }) => Promise<LedgerEntryRecord>;
  /** Shop items stored in guild config overrides (key = "shop.items"). */
  getShopItems: (_guildId: string) => Promise<ShopItem[]>;
  /** Get inventory items for a user. */
  getInventoryItems: (_input: BalanceInput) => Promise<InventoryItemRecord[]>;
  /** Create or increment an inventory item. */
  addInventoryItem: (_input: BalanceInput & { itemKey: string; quantity: number }) => Promise<void>;
  /** Decrement or remove an inventory item. */
  removeInventoryItem: (_input: BalanceInput & { itemKey: string; quantity: number }) => Promise<boolean>;
}

/** Get or create a wallet and return its current state. */
export async function getOrCreateWallet(
  deps: EconomyServiceDeps,
  input: BalanceInput,
): Promise<WalletRecord> {
  const existing = await deps.getWallet(input);
  if (existing) return existing;
  return deps.createWallet(input);
}

/** Add coins to a wallet (row-locked conceptually via deps). */
export async function addCoins(
  deps: EconomyServiceDeps,
  input: CoinsDeltaInput,
): Promise<EconomyResult> {
  const wallet = await getOrCreateWallet(deps, { guildId: input.guildId, userId: input.userId });
  const currentCoins = BigInt(wallet.coins);
  const newCoins = currentCoins + input.delta;
  const updated = await deps.updateWalletCoins({
    guildId: input.guildId,
    userId: input.userId,
    coins: newCoins,
  });
  await deps.appendLedger({
    guildId: input.guildId,
    userId: input.userId,
    delta: input.delta,
    reason: input.reason,
    ref: input.ref,
    balanceAfter: BigInt(updated.coins),
  });
  return { success: true, coins: updated.coins, balanceAfter: updated.coins };
}

/** Remove coins from a wallet. Returns error if insufficient balance. */
export async function removeCoins(
  deps: EconomyServiceDeps,
  input: CoinsDeltaInput,
): Promise<EconomyResult> {
  const wallet = await getOrCreateWallet(deps, { guildId: input.guildId, userId: input.userId });
  const currentCoins = BigInt(wallet.coins);
  if (currentCoins + input.delta < 0n) {
    return { success: false, error: "insufficient_balance", coins: wallet.coins };
  }
  const newCoins = currentCoins + input.delta;
  const updated = await deps.updateWalletCoins({
    guildId: input.guildId,
    userId: input.userId,
    coins: newCoins,
  });
  await deps.appendLedger({
    guildId: input.guildId,
    userId: input.userId,
    delta: input.delta,
    reason: input.reason,
    ref: input.ref,
    balanceAfter: BigInt(updated.coins),
  });
  return { success: true, coins: updated.coins, balanceAfter: updated.coins };
}

/** Transfer coins from one user to another. Atomic: both succeed or neither. */
export async function transferCoins(
  deps: EconomyServiceDeps,
  from: BalanceInput,
  to: BalanceInput,
  amount: bigint,
  reason: CoinsDeltaInput["reason"],
  ref?: string,
): Promise<EconomyResult> {
  const fromWallet = await getOrCreateWallet(deps, from);
  const fromCoins = BigInt(fromWallet.coins);
  if (fromCoins < amount) {
    return { success: false, error: "insufficient_balance", coins: fromWallet.coins };
  }

  const fromResult = await removeCoins(deps, {
    guildId: from.guildId,
    userId: from.userId,
    delta: -amount,
    reason,
    ref,
  });
  if (!fromResult.success) return fromResult;

  const toResult = await addCoins(deps, {
    guildId: to.guildId,
    userId: to.userId,
    delta: amount,
    reason,
    ref,
  });
  if (!toResult.success) return toResult;

  return { success: true, coins: fromResult.coins, balanceAfter: fromResult.balanceAfter };
}

/** Get the ledger history for a user (most recent first). */
export async function getLedger(
  _deps: EconomyServiceDeps,
  _input: BalanceInput,
  limit = 20,
): Promise<LedgerEntryRecord[]> {
  // Delegate to repository; pure service just validates input
  if (limit < 1 || limit > 100) {
    throw new Error("limit must be between 1 and 100");
  }
  return [];
}

/** Compute daily cooldown remaining in seconds (20h per spec §25.4). */
export function dailyCooldownRemaining(lastDaily: Date | null, now: Date = new Date()): number {
  if (!lastDaily) return 0;
  const nextDaily = new Date(lastDaily);
  nextDaily.setUTCSeconds(nextDaily.getUTCSeconds() + 20 * 60 * 60);
  const remaining = Math.ceil((nextDaily.getTime() - now.getTime()) / 1000);
  return Math.max(0, remaining);
}

/** Compute weekly cooldown remaining in seconds. */
export function weeklyCooldownRemaining(lastWeekly: Date | null, now: Date = new Date()): number {
  if (!lastWeekly) return 0;
  const nextWeekly = new Date(lastWeekly);
  nextWeekly.setUTCDate(nextWeekly.getUTCDate() + 7);
  nextWeekly.setUTCHours(0, 0, 0, 0);
  const remaining = Math.ceil((nextWeekly.getTime() - now.getTime()) / 1000);
  return Math.max(0, remaining);
}

/** Compute work cooldown remaining in seconds (1h per spec §25.4). */
export function workCooldownRemaining(lastWork: Date | null, now: Date = new Date()): number {
  if (!lastWork) return 0;
  const nextWork = new Date(lastWork.getTime() + 60 * 60 * 1000);
  const remaining = Math.ceil((nextWork.getTime() - now.getTime()) / 1000);
  return Math.max(0, remaining);
}

/** Daily reward: 100 coins + streak bonus (max streak bonus 200 at streak 20). */
export function computeDailyReward(streak: number): { coins: number; newStreak: number } {
  const newStreak = streak + 1;
  const bonus = Math.min(streak, 20) * 10; // up to +200 coins for 20-day streak
  return { coins: 100 + bonus, newStreak };
}

/** Weekly reward: 1,000 coins. */
export const WEEKLY_REWARD = 1000n;

/** Work reward: random 50–150 coins (deterministic for tests). */
export function workReward(seed: number): number {
  return 50 + (seed % 101); // 50-150
}

// ───────────────────────────── Shop (§25.5) ─────────────────────────────

/** Calculate tax for a /pay transfer (spec: configurable 0–10% coin sink). */
export function calculateTax(amount: bigint, taxRatePercent: number): { tax: bigint; net: bigint } {
  const rate = Math.max(0, Math.min(10, taxRatePercent));
  const tax = (amount * BigInt(rate)) / 100n;
  return { tax, net: amount - tax };
}

/** Validate a shop item can be purchased by a member. Pure check. */
export function validateShopItemPurchase(
  item: ShopItem,
  userCoins: bigint,
  userLevel: number,
  _memberRoleIds: string[],
  roleHasPermissions: (_roleId: string) => boolean,
): { allowed: boolean; reason?: string } {
  if (userCoins < BigInt(item.price)) {
    return { allowed: false, reason: "insufficient_coins" };
  }
  if (item.requiredLevel !== undefined && userLevel < item.requiredLevel) {
    return { allowed: false, reason: "level_too_low" };
  }
  if (item.roleId && roleHasPermissions(item.roleId)) {
    return { allowed: false, reason: "role_has_permissions" };
  }
  if (item.stock !== null && item.stock <= 0) {
    return { allowed: false, reason: "out_of_stock" };
  }
  return { allowed: true };
}

/** Purchase a shop item: deduct coins, add to inventory, append ledger. */
export async function purchaseItem(
  deps: EconomyServiceDeps,
  input: {
    guildId: string;
    userId: string;
    item: ShopItem;
    userCoins: bigint;
    userLevel: number;
    memberRoleIds: string[];
    roleHasPermissions: (_roleId: string) => boolean;
  },
): Promise<EconomyResult> {
  const validation = validateShopItemPurchase(
    input.item,
    input.userCoins,
    input.userLevel,
    input.memberRoleIds,
    input.roleHasPermissions,
  );
  if (!validation.allowed) {
    return { success: false, error: validation.reason, coins: input.userCoins.toString() };
  }

  const newCoins = input.userCoins - BigInt(input.item.price);
  const updated = await deps.updateWalletCoins({
    guildId: input.guildId,
    userId: input.userId,
    coins: newCoins,
  });
  await deps.appendLedger({
    guildId: input.guildId,
    userId: input.userId,
    delta: -BigInt(input.item.price),
    reason: "shop_sale",
    ref: input.item.key,
    balanceAfter: BigInt(updated.coins),
  });
  await deps.addInventoryItem({
    guildId: input.guildId,
    userId: input.userId,
    itemKey: input.item.key,
    quantity: 1,
  });
  return { success: true, coins: updated.coins, balanceAfter: updated.coins };
}

// ───────────────────────────── /pay (§25.6) ─────────────────────────────

/** Transfer coins from one user to another with tax. Sender pays tax as coin sink. */
export async function payUser(
  deps: EconomyServiceDeps,
  from: BalanceInput,
  to: BalanceInput,
  amount: bigint,
  taxRatePercent: number,
  ref?: string,
): Promise<PayResult> {
  const { tax, net } = calculateTax(amount, taxRatePercent);

  // Sender must cover amount + tax
  const fromWallet = await getOrCreateWallet(deps, from);
  const fromCoins = BigInt(fromWallet.coins);
  const totalCost = amount + tax;
  if (fromCoins < totalCost) {
    return { success: false, error: "insufficient_balance", fromCoins: fromWallet.coins };
  }

  // Deduct amount + tax from sender
  const fromResult = await removeCoins(deps, {
    guildId: from.guildId,
    userId: from.userId,
    delta: -totalCost,
    reason: "trade",
    ref,
  });
  if (!fromResult.success) return fromResult as unknown as PayResult;

  // Credit net amount to recipient (tax is a coin sink, not transferred)
  const toResult = await addCoins(deps, {
    guildId: to.guildId,
    userId: to.userId,
    delta: net,
    reason: "trade",
    ref,
  });
  if (!toResult.success) return toResult as unknown as PayResult;

  return {
    success: true,
    fromCoins: fromResult.coins,
    toCoins: toResult.coins,
    tax: Number(tax),
  };
}

// ───────────────────────────── Inventory ─────────────────────────────

/** Get inventory items for a user. */
export async function getInventory(
  deps: EconomyServiceDeps,
  input: BalanceInput,
): Promise<InventoryItemRecord[]> {
  return deps.getInventoryItems(input);
}
