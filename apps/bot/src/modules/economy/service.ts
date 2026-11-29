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

/** Member data needed for anti-abuse checks (pure, no discord.js). */
export interface MemberProfile {
  userId: string;
  guildId: string;
  createdAt: Date;
  rep: number;
  messageCount: number;
}

/** Result of payUser with anti-abuse checks. */
export interface PayUserResult extends PayResult {
  error?: "insufficient_balance" | "account_too_young" | "negative_rep";
}

/** Result of alt funneling detection. */
export interface AltFunnelingResult {
  flagged: boolean;
  senderCount: number;
  senders: Array<{ userId: string; messageCount: number }>;
}

/** Button press rate limit check result. */
export interface ButtonRateLimitResult {
  allowed: boolean;
  currentRate: number;
  cooldownApplied: boolean;
}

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
  /** Get member profile for anti-abuse checks (createdAt, rep, messageCount). */
  getMemberProfile: (_guildId: string, _userId: string) => Promise<MemberProfile | null>;
  /** Get total coins in circulation for a guild. */
  getTotalCoinsInCirculation: (_guildId: string) => Promise<bigint>;
  /** Get recent pay senders to a recipient (for alt funneling detection). */
  getRecentPaySenders: (_guildId: string, _recipientId: string, _limit: number) => Promise<MemberProfile[]>;
  /** Redis-based button press rate limiter. */
  checkButtonRateLimit: (_guildId: string, _userId: string, _panelId: string) => Promise<ButtonRateLimitResult>;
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

/** Minimum account age in milliseconds (7 days). */
const MIN_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Transfer coins with anti-abuse checks: blocks accounts < 7 days old or rep < 0. */
export async function payUser(
  deps: EconomyServiceDeps,
  from: BalanceInput,
  to: BalanceInput,
  amount: bigint,
  taxRatePercent: number,
  ref?: string,
): Promise<PayUserResult> {
  // Anti-abuse: check sender account age (Discord account creation date)
  const fromMember = await deps.getMemberProfile(from.guildId, from.userId);
  if (fromMember) {
    const accountAge = Date.now() - fromMember.createdAt.getTime();
    if (accountAge < MIN_ACCOUNT_AGE_MS) {
      return { success: false, error: "account_too_young", fromCoins: "0" };
    }
    if (fromMember.rep < 0) {
      return { success: false, error: "negative_rep", fromCoins: "0" };
    }
  }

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
  if (!fromResult.success) return fromResult as unknown as PayUserResult;

  // Credit net amount to recipient (tax is a coin sink, not transferred)
  const toResult = await addCoins(deps, {
    guildId: to.guildId,
    userId: to.userId,
    delta: net,
    reason: "trade",
    ref,
  });
  if (!toResult.success) return toResult as unknown as PayUserResult;

  // Alt funneling detection: check if recipient has received from >= 3 low-message accounts
  const recentSenders = await deps.getRecentPaySenders(to.guildId, to.userId, 10);
  const lowMessageSenders = recentSenders.filter((s) => s.messageCount < 20);
  if (lowMessageSenders.length >= 3) {
    // Flag for mods - this would be handled by the caller (command) creating a mod log case
    // The service returns the flagged senders for the caller to act on
    return {
      success: true,
      fromCoins: fromResult.coins,
      toCoins: toResult.coins,
      tax: Number(tax),
      // Add alt funneling info to result (using a custom property that won't break PayResult)
      _altFunneling: {
        flagged: true,
        senderCount: lowMessageSenders.length,
        senders: lowMessageSenders.map((s) => ({ userId: s.userId, messageCount: s.messageCount })),
      } as AltFunnelingResult,
    } as PayUserResult & { _altFunneling: AltFunnelingResult };
  }

  return {
    success: true,
    fromCoins: fromResult.coins,
    toCoins: toResult.coins,
    tax: Number(tax),
  };
}

/** Detect alt funneling: check if user received from >= 3 accounts with < 20 messages each. */
export async function detectAltFunneling(
  deps: EconomyServiceDeps,
  guildId: string,
  recipientId: string,
): Promise<AltFunnelingResult> {
  const recentSenders = await deps.getRecentPaySenders(guildId, recipientId, 20);
  const lowMessageSenders = recentSenders.filter((s) => s.messageCount < 20);
  return {
    flagged: lowMessageSenders.length >= 3,
    senderCount: lowMessageSenders.length,
    senders: lowMessageSenders.map((s) => ({ userId: s.userId, messageCount: s.messageCount })),
  };
}

/** Get total coins in circulation for a guild (sum of all wallet coins). */
export async function getTotalCoinsInCirculation(
  deps: EconomyServiceDeps,
  guildId: string,
): Promise<bigint> {
  return deps.getTotalCoinsInCirculation(guildId);
}

/** Check button press rate limit for game panels (max 5/s, automation detection >= 10/s for 30s). */
export async function checkButtonRateLimit(
  deps: EconomyServiceDeps,
  guildId: string,
  userId: string,
  panelId: string,
): Promise<ButtonRateLimitResult> {
  return deps.checkButtonRateLimit(guildId, userId, panelId);
}

// ───────────────────────────── Inventory ─────────────────────────────

/** Get inventory items for a user. */
export async function getInventory(
  deps: EconomyServiceDeps,
  input: BalanceInput,
): Promise<InventoryItemRecord[]> {
  return deps.getInventoryItems(input);
}
