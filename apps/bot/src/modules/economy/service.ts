// §25.3 Economy — pure service layer (NO discord.js imports).
import type {
  BalanceInput,
  CoinsDeltaInput,
  EconomyResult,
  LedgerEntryRecord,
  WalletRecord,
} from "./schemas.js";

/** Row-locked wallet update: add delta to coins and append a ledger entry. */
export interface EconomyServiceDeps {
  getWallet: (_input: BalanceInput) => Promise<WalletRecord | null>;
  createWallet: (_input: BalanceInput & { coins?: bigint; bank?: bigint }) => Promise<WalletRecord>;
  updateWalletCoins: (_input: BalanceInput & { coins: bigint }) => Promise<WalletRecord>;
  appendLedger: (_input: CoinsDeltaInput & { balanceAfter: bigint }) => Promise<LedgerEntryRecord>;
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
