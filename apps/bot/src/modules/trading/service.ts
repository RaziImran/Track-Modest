// §27.7 Trading — pure service layer (NO discord.js imports).
// All trade decision logic lives here so it is unit-testable in isolation.
// Discord glue (ephemeral buttons, synced messages, expiry timers) lives in
// index.ts and commands/trading.ts.
import {
  type TradeGame,
  type TradeOffer,
  type TradeItem,
  type TradeLogEntry,
  type UpdateOfferResult,
  type LockResult,
  type ConfirmResult,
  type ExecuteResult,
  type LockState,
  TRADE_TIMEOUT_MS,
} from "./schemas.js";

// ───────────────────────────── helpers ─────────────────────────────

/** Check if a user is a participant in this trade. */
export function isParticipant(game: TradeGame, userId: string): boolean {
  return game.initiatorId === userId || game.targetId === userId;
}

/** Get the other participant's ID. */
export function getPartnerId(game: TradeGame, userId: string): string | null {
  if (game.initiatorId === userId) return game.targetId;
  if (game.targetId === userId) return game.initiatorId;
  return null;
}

/** Get the offer for a participant. */
export function getOffer(game: TradeGame, userId: string): TradeOffer {
  if (game.initiatorId === userId) return game.initiatorOffer;
  return game.targetOffer;
}

/** Get the lock state for a participant. */
export function getLockState(game: TradeGame, userId: string): LockState {
  if (game.initiatorId === userId) return game.initiatorLock;
  return game.targetLock;
}

/** Set the offer for a participant (returns new game state). */
function setOffer(game: TradeGame, userId: string, offer: TradeOffer): TradeGame {
  if (game.initiatorId === userId) {
    return { ...game, initiatorOffer: offer };
  }
  return { ...game, targetOffer: offer };
}

/** Set the lock state for a participant (returns new game state). */
function setLockState(game: TradeGame, userId: string, lock: LockState): TradeGame {
  if (game.initiatorId === userId) {
    return { ...game, initiatorLock: lock };
  }
  return { ...game, targetLock: lock };
}

/** Check if trade has expired. */
export function isExpired(game: TradeGame, now: number): boolean {
  return now >= game.expiresAt;
}

/** Check if trade is executed or cancelled. */
export function isTerminal(game: TradeGame): boolean {
  return game.executed || game.cancelled;
}

/** Validate a trade item against user's inventory. */
export function validateTradeItem(
  item: TradeItem,
  inventory: Array<{ itemKey: string; quantity: number }>,
): { valid: boolean; reason?: "insufficient_items" | "invalid_item" } {
  const invItem = inventory.find((i) => i.itemKey === item.itemKey);
  if (!invItem) return { valid: false, reason: "invalid_item" };
  if (invItem.quantity < item.quantity) return { valid: false, reason: "insufficient_items" };
  return { valid: true };
}

/** Validate trade coins against user's wallet. */
export function validateTradeCoins(coins: bigint, userCoins: bigint): { valid: boolean; reason?: "insufficient_coins" } {
  if (userCoins < coins) return { valid: false, reason: "insufficient_coins" };
  return { valid: true };
}

/** Merge items array: combine quantities for same itemKey. */
export function mergeItems(items: TradeItem[]): TradeItem[] {
  const map = new Map<string, number>();
  for (const item of items) {
    map.set(item.itemKey, (map.get(item.itemKey) ?? 0) + item.quantity);
  }
  return Array.from(map.entries()).map(([itemKey, quantity]) => ({ itemKey, quantity }));
}

// ───────────────────────────── trade lifecycle ─────────────────────────────

export interface CreateTradeInput {
  id: string;
  guildId: string;
  channelId: string;
  initiatorId: string;
  targetId: string;
  now: number;
  timeoutMs?: number;
}

/** Create a fresh in-memory trade. */
export function createTrade(input: CreateTradeInput): TradeGame {
  const timeoutMs = input.timeoutMs ?? TRADE_TIMEOUT_MS;
  return {
    id: input.id,
    guildId: input.guildId,
    channelId: input.channelId,
    initiatorId: input.initiatorId,
    targetId: input.targetId,
    initiatorOffer: { coins: 0n, items: [] },
    targetOffer: { coins: 0n, items: [] },
    initiatorLock: "unlocked",
    targetLock: "unlocked",
    createdAt: input.now,
    expiresAt: input.now + timeoutMs,
    executed: false,
    cancelled: false,
  };
}

/** Cancel a trade (mark as cancelled). */
export function cancelTrade(game: TradeGame): TradeGame {
  return { ...game, cancelled: true };
}

// ───────────────────────────── offer management ─────────────────────────────

/** Add coins to a participant's offer. Any change unlocks both parties. */
export function addCoins(
  game: TradeGame,
  userId: string,
  amount: bigint,
  userCoins: bigint,
): UpdateOfferResult {
  if (!isParticipant(game, userId)) return { ok: false, reason: "not-participant" };
  if (isExpired(game, Date.now())) return { ok: false, reason: "expired" };
  if (isTerminal(game)) return { ok: false, reason: game.executed ? "executed" : "cancelled" };

  const lockState = getLockState(game, userId);
  if (lockState !== "unlocked") return { ok: false, reason: "locked" };

  const validation = validateTradeCoins(amount, userCoins);
  if (!validation.valid) return { ok: false, reason: validation.reason! };

  const currentOffer = getOffer(game, userId);
  const newOffer: TradeOffer = {
    coins: currentOffer.coins + amount,
    items: currentOffer.items,
  };

  // Any change unlocks both
  let newGame = setOffer(game, userId, newOffer);
  newGame = setLockState(newGame, game.initiatorId, "unlocked");
  newGame = setLockState(newGame, game.targetId, "unlocked");

  return { ok: true, game: newGame };
}

/** Remove coins from a participant's offer. Any change unlocks both parties. */
export function removeCoins(
  game: TradeGame,
  userId: string,
  amount: bigint,
): UpdateOfferResult {
  if (!isParticipant(game, userId)) return { ok: false, reason: "not-participant" };
  if (isExpired(game, Date.now())) return { ok: false, reason: "expired" };
  if (isTerminal(game)) return { ok: false, reason: game.executed ? "executed" : "cancelled" };

  const lockState = getLockState(game, userId);
  if (lockState !== "unlocked") return { ok: false, reason: "locked" };

  const currentOffer = getOffer(game, userId);
  if (currentOffer.coins < amount) return { ok: false, reason: "insufficient_coins" };

  const newOffer: TradeOffer = {
    coins: currentOffer.coins - amount,
    items: currentOffer.items,
  };

  // Any change unlocks both
  let newGame = setOffer(game, userId, newOffer);
  newGame = setLockState(newGame, game.initiatorId, "unlocked");
  newGame = setLockState(newGame, game.targetId, "unlocked");

  return { ok: true, game: newGame };
}

/** Add an item to a participant's offer. Any change unlocks both parties. */
export function addItem(
  game: TradeGame,
  userId: string,
  item: TradeItem,
  inventory: Array<{ itemKey: string; quantity: number }>,
): UpdateOfferResult {
  if (!isParticipant(game, userId)) return { ok: false, reason: "not-participant" };
  if (isExpired(game, Date.now())) return { ok: false, reason: "expired" };
  if (isTerminal(game)) return { ok: false, reason: game.executed ? "executed" : "cancelled" };

  const lockState = getLockState(game, userId);
  if (lockState !== "unlocked") return { ok: false, reason: "locked" };

  const validation = validateTradeItem(item, inventory);
  if (!validation.valid) return { ok: false, reason: validation.reason! };

  const currentOffer = getOffer(game, userId);
  const newItems = mergeItems([...currentOffer.items, item]);
  const newOffer: TradeOffer = {
    coins: currentOffer.coins,
    items: newItems,
  };

  // Any change unlocks both
  let newGame = setOffer(game, userId, newOffer);
  newGame = setLockState(newGame, game.initiatorId, "unlocked");
  newGame = setLockState(newGame, game.targetId, "unlocked");

  return { ok: true, game: newGame };
}

/** Remove an item from a participant's offer. Any change unlocks both parties. */
export function removeItem(
  game: TradeGame,
  userId: string,
  itemKey: string,
  quantity: number,
): UpdateOfferResult {
  if (!isParticipant(game, userId)) return { ok: false, reason: "not-participant" };
  if (isExpired(game, Date.now())) return { ok: false, reason: "expired" };
  if (isTerminal(game)) return { ok: false, reason: game.executed ? "executed" : "cancelled" };

  const lockState = getLockState(game, userId);
  if (lockState !== "unlocked") return { ok: false, reason: "locked" };

  const currentOffer = getOffer(game, userId);
  const existingItem = currentOffer.items.find((i) => i.itemKey === itemKey);
  if (!existingItem || existingItem.quantity < quantity) {
    return { ok: false, reason: "insufficient_items" };
  }

  const newItems = currentOffer.items
    .map((i) => (i.itemKey === itemKey ? { ...i, quantity: i.quantity - quantity } : i))
    .filter((i) => i.quantity > 0);
  const newOffer: TradeOffer = {
    coins: currentOffer.coins,
    items: newItems,
  };

  // Any change unlocks both
  let newGame = setOffer(game, userId, newOffer);
  newGame = setLockState(newGame, game.initiatorId, "unlocked");
  newGame = setLockState(newGame, game.targetId, "unlocked");

  return { ok: true, game: newGame };
}

// ───────────────────────────── lock / confirm ─────────────────────────────

/** Lock a participant's offer. Both must lock before either can confirm. */
export function lockOffer(game: TradeGame, userId: string): LockResult {
  if (!isParticipant(game, userId)) return { ok: false, reason: "not-participant" };
  if (isExpired(game, Date.now())) return { ok: false, reason: "expired" };
  if (isTerminal(game)) return { ok: false, reason: game.executed ? "executed" : "cancelled" };

  const currentLock = getLockState(game, userId);
  if (currentLock === "locked") return { ok: false, reason: "already_locked" };
  if (currentLock === "confirmed") return { ok: false, reason: "already_locked" }; // confirmed implies locked

  const newGame = setLockState(game, userId, "locked");
  return { ok: true, game: newGame };
}

/** Unlock a participant's offer (only if not confirmed). */
export function unlockOffer(game: TradeGame, userId: string): LockResult {
  if (!isParticipant(game, userId)) return { ok: false, reason: "not-participant" };
  if (isExpired(game, Date.now())) return { ok: false, reason: "expired" };
  if (isTerminal(game)) return { ok: false, reason: game.executed ? "executed" : "cancelled" };

  const currentLock = getLockState(game, userId);
  if (currentLock === "unlocked") return { ok: false, reason: "not_locked" };
  if (currentLock === "confirmed") return { ok: false, reason: "not_locked" }; // cannot unlock after confirm

  const newGame = setLockState(game, userId, "unlocked");
  // Unlocking also unlocks the partner (spec: any change unlocks both)
  const partnerId = getPartnerId(game, userId);
  if (partnerId) {
    return { ok: true, game: setLockState(newGame, partnerId, "unlocked") };
  }
  return { ok: true, game: newGame };
}

/** Confirm a participant's locked offer. Both must be locked first. */
export function confirmOffer(game: TradeGame, userId: string): ConfirmResult {
  if (!isParticipant(game, userId)) return { ok: false, reason: "not-participant" };
  if (isExpired(game, Date.now())) return { ok: false, reason: "expired" };
  if (isTerminal(game)) return { ok: false, reason: game.executed ? "executed" : "cancelled" };

  const currentLock = getLockState(game, userId);
  if (currentLock === "unlocked") return { ok: false, reason: "not_locked" };
  if (currentLock === "confirmed") return { ok: false, reason: "already_confirmed" };

  const partnerId = getPartnerId(game, userId);
  if (!partnerId) return { ok: false, reason: "not-participant" };
  const partnerLock = getLockState(game, partnerId);
  if (partnerLock !== "locked" && partnerLock !== "confirmed") {
    return { ok: false, reason: "other_not_locked" };
  }

  const newGame = setLockState(game, userId, "confirmed");

  // Check if both confirmed
  const initiatorConfirmed = newGame.initiatorLock === "confirmed";
  const targetConfirmed = newGame.targetLock === "confirmed";
  const completed = initiatorConfirmed && targetConfirmed;

  return { ok: true, game: newGame, completed };
}

// ───────────────────────────── trade execution ─────────────────────────────

/** Execute the trade atomically. Returns log entries for both sides. */
export function executeTrade(
  game: TradeGame,
  initiatorInventory: Array<{ itemKey: string; quantity: number }>,
  targetInventory: Array<{ itemKey: string; quantity: number }>,
  initiatorCoins: bigint,
  targetCoins: bigint,
): ExecuteResult {
  if (!isParticipant(game, game.initiatorId) || !isParticipant(game, game.targetId)) {
    return { ok: false, reason: "not-participant" };
  }
  if (isExpired(game, Date.now())) return { ok: false, reason: "expired" };
  if (isTerminal(game)) return { ok: false, reason: game.executed ? "executed" : "cancelled" };

  if (game.initiatorLock !== "confirmed" || game.targetLock !== "confirmed") {
    return { ok: false, reason: "not_both_confirmed" };
  }

  // Validate both sides have sufficient items/coins
  const initiatorValidation = validateOfferItems(game.initiatorOffer.items, initiatorInventory);
  if (!initiatorValidation.valid) return { ok: false, reason: "insufficient_items" };

  const targetValidation = validateOfferItems(game.targetOffer.items, targetInventory);
  if (!targetValidation.valid) return { ok: false, reason: "partner_insufficient_items" };

  const initiatorCoinsValidation = validateTradeCoins(game.initiatorOffer.coins, initiatorCoins);
  if (!initiatorCoinsValidation.valid) return { ok: false, reason: "insufficient_coins" };

  const targetCoinsValidation = validateTradeCoins(game.targetOffer.coins, targetCoins);
  if (!targetCoinsValidation.valid) return { ok: false, reason: "partner_insufficient_coins" };

  // Build log entries
  const initiatorLog: TradeLogEntry = {
    guildId: game.guildId,
    userId: game.initiatorId,
    partnerId: game.targetId,
    givenCoins: game.initiatorOffer.coins,
    receivedCoins: game.targetOffer.coins,
    givenItems: game.initiatorOffer.items,
    receivedItems: game.targetOffer.items,
  };

  const targetLog: TradeLogEntry = {
    guildId: game.guildId,
    userId: game.targetId,
    partnerId: game.initiatorId,
    givenCoins: game.targetOffer.coins,
    receivedCoins: game.initiatorOffer.coins,
    givenItems: game.targetOffer.items,
    receivedItems: game.initiatorOffer.items,
  };

  return { ok: true, initiatorLog, targetLog };
}

/** Validate all items in an offer against inventory. */
function validateOfferItems(
  items: TradeItem[],
  inventory: Array<{ itemKey: string; quantity: number }>,
): { valid: boolean; reason?: "insufficient_items" | "partner_insufficient_items" } {
  // Group items by key to check total quantity needed
  const needed = new Map<string, number>();
  for (const item of items) {
    needed.set(item.itemKey, (needed.get(item.itemKey) ?? 0) + item.quantity);
  }

  for (const [itemKey, quantity] of needed) {
    const invItem = inventory.find((i) => i.itemKey === itemKey);
    if (!invItem) return { valid: false, reason: "partner_insufficient_items" };
    if (invItem.quantity < quantity) return { valid: false, reason: "partner_insufficient_items" };
  }
  return { valid: true };
}

// ───────────────────────────── customId encoding ─────────────────────────────

/** Build customId for trade buttons: `trade:<action>:<tradeId>:<args...>` */
export function buildTradeCustomId(
  action: string,
  tradeId: string,
  ...args: string[]
): string {
  const base = `trade:${action}:${tradeId}`;
  return args.length > 0 ? `${base}:${args.join(":")}` : base;
}

/** Parse a trade customId. */
export function parseTradeCustomId(id: string): { action: string; tradeId: string; args: string[] } | null {
  const parts = id.split(":");
  if (parts.length < 3) return null;
  if (parts[0] !== "trade") return null;
  const action = parts[1];
  const tradeId = parts[2];
  if (!action || !tradeId) return null;
  const args = parts.slice(3);
  return { action, tradeId, args };
}

// Re-export types from schemas for consumers
export type { TradeGame, TradeOffer, TradeItem, TradeLogEntry, LockState, TradingSettings } from "./schemas.js";
