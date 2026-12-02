// §27.7 Trading — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

/** Trade item representation (from inventory). */
export const TradeItemSchema = z.object({
  itemKey: z.string().min(1),
  quantity: z.number().int().positive(),
});
export type TradeItem = z.infer<typeof TradeItemSchema>;

/** One side's contribution to a trade. */
export const TradeOfferSchema = z.object({
  coins: z.bigint().nonnegative().default(0n),
  items: z.array(TradeItemSchema).default([]),
});
export type TradeOffer = z.infer<typeof TradeOfferSchema>;

/** Lock state of a participant. */
export const LockStateSchema = z.enum(["unlocked", "locked", "confirmed"]);
export type LockState = z.infer<typeof LockStateSchema>;

/** Trade settings (from GuildConfig overrides). */
export const TradingSettingsSchema = z.object({
  enabled: z.boolean().default(false),
});
export type TradingSettings = z.infer<typeof TradingSettingsSchema>;

export const DEFAULT_TRADING_SETTINGS: TradingSettings = {
  enabled: false,
};

/** In-memory trade state. Mini-games are not persisted (§27.8); only trade log entries stored. */
export interface TradeGame {
  /** Unique trade id (surrogate, generated at creation). */
  id: string;
  guildId: string;
  channelId: string;
  /** User who initiated the trade. */
  initiatorId: string;
  /** Target user. */
  targetId: string;
  /** Initiator's offer. */
  initiatorOffer: TradeOffer;
  /** Target's offer. */
  targetOffer: TradeOffer;
  /** Initiator's lock state. */
  initiatorLock: LockState;
  /** Target's lock state. */
  targetLock: LockState;
  /** Trade creation timestamp (epoch ms). */
  createdAt: number;
  /** Trade expiry timestamp (epoch ms) — abandoned trade timeout. */
  expiresAt: number;
  /** Whether the trade has been executed. */
  executed: boolean;
  /** Whether the trade was cancelled/expired. */
  cancelled: boolean;
}

/** Result of adding/removing an item from an offer. */
export type UpdateOfferResult =
  | { ok: true; game: TradeGame }
  | { ok: false; reason: "not-participant" | "expired" | "executed" | "cancelled" | "locked" | "insufficient_items" | "insufficient_coins" | "invalid_item" };

/** Result of locking/unlocking. */
export type LockResult =
  | { ok: true; game: TradeGame }
  | { ok: false; reason: "not-participant" | "expired" | "executed" | "cancelled" | "already_locked" | "not_locked" | "both_must_lock_first" };

/** Result of confirming. */
export type ConfirmResult =
  | { ok: true; game: TradeGame; completed: boolean }
  | { ok: false; reason: "not-participant" | "expired" | "executed" | "cancelled" | "not_locked" | "other_not_locked" | "already_confirmed" };

/** Result of executing a trade. */
export type ExecuteResult =
  | { ok: true; initiatorLog: TradeLogEntry; targetLog: TradeLogEntry }
  | { ok: false; reason: "not-participant" | "expired" | "executed" | "cancelled" | "not_both_confirmed" | "insufficient_items" | "insufficient_coins" | "partner_insufficient_items" | "partner_insufficient_coins" };

/** Trade log entry for persistence (one per participant). */
export interface TradeLogEntry {
  guildId: string;
  userId: string;
  partnerId: string;
  givenCoins: bigint;
  receivedCoins: bigint;
  givenItems: TradeItem[];
  receivedItems: TradeItem[];
}

/** CustomId family for trade buttons. */
export const TRADE_CUSTOM_ID_FAMILY = "trade";
export const TRADE_ACTION_ADD_COINS = "addcoins";
export const TRADE_ACTION_ADD_ITEM = "additem";
export const TRADE_ACTION_REMOVE_COINS = "removecoins";
export const TRADE_ACTION_REMOVE_ITEM = "removeitem";
export const TRADE_ACTION_LOCK = "lock";
export const TRADE_ACTION_UNLOCK = "unlock";
export const TRADE_ACTION_CONFIRM = "confirm";
export const TRADE_ACTION_CANCEL = "cancel";

export const TRADE_CUSTOM_ID_PREFIX = `${TRADE_CUSTOM_ID_FAMILY}:${TRADE_ACTION_ADD_COINS}`; // base prefix, actual IDs vary by action

/** Trade expiry: 5 minutes. */
export const TRADE_TIMEOUT_MS = 5 * 60 * 1000;
