// §27.7 Trading — pure service layer tests.
import { describe, it, expect } from "vitest";
import {
  createTrade,
  addCoins,
  removeCoins,
  addItem,
  removeItem,
  lockOffer,
  unlockOffer,
  confirmOffer,
  executeTrade,
  cancelTrade,
  isExpired,
  isParticipant,
  getOffer,
  getLockState,
  validateTradeItem,
  validateTradeCoins,
  buildTradeCustomId,
  parseTradeCustomId,
  mergeItems,
  type TradeGame,
  type TradeItem,
  type TradeOffer,
} from "./service.js";

// ───────────────────────────── test helpers ─────────────────────────────

function createTestGame(overrides: Partial<TradeGame> = {}): TradeGame {
  const now = Date.now();
  const base = createTrade({
    id: "test-trade-1",
    guildId: "guild-1",
    channelId: "channel-1",
    initiatorId: "user-1",
    targetId: "user-2",
    now,
  });
  return { ...base, ...overrides };
}

const testInventory = [
  { itemKey: "iron_sword", quantity: 2 },
  { itemKey: "health_potion", quantity: 5 },
];

const testOffer: TradeOffer = { coins: 100n, items: [{ itemKey: "iron_sword", quantity: 1 }] };

// ───────────────────────────── createTrade ─────────────────────────────

describe("createTrade", () => {
  it("creates a trade with correct initial state", () => {
    const game = createTestGame();
    expect(game.id).toBe("test-trade-1");
    expect(game.guildId).toBe("guild-1");
    expect(game.initiatorId).toBe("user-1");
    expect(game.targetId).toBe("user-2");
    expect(game.initiatorOffer).toEqual({ coins: 0n, items: [] });
    expect(game.targetOffer).toEqual({ coins: 0n, items: [] });
    expect(game.initiatorLock).toBe("unlocked");
    expect(game.targetLock).toBe("unlocked");
    expect(game.executed).toBe(false);
    expect(game.cancelled).toBe(false);
    expect(game.expiresAt).toBeGreaterThan(Date.now());
  });

  it("uses custom timeout when provided", () => {
    const customTimeout = 10_000;
    const now = Date.now();
    const game = createTrade({
      id: "test-trade-1",
      guildId: "guild-1",
      channelId: "channel-1",
      initiatorId: "user-1",
      targetId: "user-2",
      now,
      timeoutMs: customTimeout,
    });
    expect(game.expiresAt).toBe(now + customTimeout);
  });
});

// ───────────────────────────── isExpired ─────────────────────────────

describe("isExpired", () => {
  it("returns false for active trade", () => {
    const game = createTestGame();
    expect(isExpired(game, Date.now())).toBe(false);
  });

  it("returns true for expired trade", () => {
    const game = createTestGame({ expiresAt: Date.now() - 1000 });
    expect(isExpired(game, Date.now())).toBe(true);
  });
});

// ───────────────────────────── isParticipant / getPartnerId ─────────────────────────────

describe("isParticipant", () => {
  it("returns true for initiator", () => {
    const game = createTestGame();
    expect(isParticipant(game, "user-1")).toBe(true);
  });

  it("returns true for target", () => {
    const game = createTestGame();
    expect(isParticipant(game, "user-2")).toBe(true);
  });

  it("returns false for non-participant", () => {
    const game = createTestGame();
    expect(isParticipant(game, "user-3")).toBe(false);
  });
});

// ───────────────────────────── getOffer / getLockState ─────────────────────────────

describe("getOffer", () => {
  it("returns initiator offer for initiator", () => {
    const game = createTestGame({ initiatorOffer: testOffer });
    expect(getOffer(game, "user-1")).toEqual(testOffer);
  });

  it("returns target offer for target", () => {
    const game = createTestGame({ targetOffer: testOffer });
    expect(getOffer(game, "user-2")).toEqual(testOffer);
  });
});

describe("getLockState", () => {
  it("returns initiator lock for initiator", () => {
    const game = createTestGame({ initiatorLock: "locked" });
    expect(getLockState(game, "user-1")).toBe("locked");
  });

  it("returns target lock for target", () => {
    const game = createTestGame({ targetLock: "confirmed" });
    expect(getLockState(game, "user-2")).toBe("confirmed");
  });
});

// ───────────────────────────── validateTradeItem ─────────────────────────────

describe("validateTradeItem", () => {
  it("returns valid for sufficient items", () => {
    const result = validateTradeItem({ itemKey: "iron_sword", quantity: 1 }, testInventory);
    expect(result.valid).toBe(true);
  });

  it("returns invalid for insufficient quantity", () => {
    const result = validateTradeItem({ itemKey: "iron_sword", quantity: 5 }, testInventory);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("insufficient_items");
  });

  it("returns invalid for missing item", () => {
    const result = validateTradeItem({ itemKey: "diamond", quantity: 1 }, testInventory);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("invalid_item");
  });
});

// ───────────────────────────── validateTradeCoins ─────────────────────────────

describe("validateTradeCoins", () => {
  it("returns valid for sufficient coins", () => {
    const result = validateTradeCoins(100n, 500n);
    expect(result.valid).toBe(true);
  });

  it("returns invalid for insufficient coins", () => {
    const result = validateTradeCoins(500n, 100n);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("insufficient_coins");
  });

  it("returns valid for exact amount", () => {
    const result = validateTradeCoins(100n, 100n);
    expect(result.valid).toBe(true);
  });

  it("returns valid for zero coins", () => {
    const result = validateTradeCoins(0n, 0n);
    expect(result.valid).toBe(true);
  });
});

// ───────────────────────────── mergeItems ─────────────────────────────

describe("mergeItems", () => {
  it("merges items with same key", () => {
    const items: TradeItem[] = [
      { itemKey: "iron_sword", quantity: 1 },
      { itemKey: "iron_sword", quantity: 2 },
      { itemKey: "health_potion", quantity: 3 },
    ];
    const merged = mergeItems(items);
    expect(merged).toHaveLength(2);
    expect(merged.find((i) => i.itemKey === "iron_sword")?.quantity).toBe(3);
    expect(merged.find((i) => i.itemKey === "health_potion")?.quantity).toBe(3);
  });

  it("handles empty array", () => {
    expect(mergeItems([])).toEqual([]);
  });
});

// ───────────────────────────── addCoins ─────────────────────────────

describe("addCoins", () => {
  it("adds coins to initiator offer", () => {
    const game = createTestGame();
    const result = addCoins(game, "user-1", 100n, 500n);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorOffer.coins).toBe(100n);
      expect(result.game.targetOffer.coins).toBe(0n);
    }
  });

  it("adds coins to target offer", () => {
    const game = createTestGame();
    const result = addCoins(game, "user-2", 200n, 500n);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.targetOffer.coins).toBe(200n);
    }
  });

  it("rejects non-participant", () => {
    const game = createTestGame();
    const result = addCoins(game, "user-3", 100n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not-participant");
  });

  it("rejects expired trade", () => {
    const game = createTestGame({ expiresAt: Date.now() - 1000 });
    const result = addCoins(game, "user-1", 100n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("expired");
  });

  it("rejects executed trade", () => {
    const game = createTestGame({ executed: true });
    const result = addCoins(game, "user-1", 100n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("executed");
  });

  it("rejects cancelled trade", () => {
    const game = createTestGame({ cancelled: true });
    const result = addCoins(game, "user-1", 100n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("cancelled");
  });

  it("rejects when locked", () => {
    const game = createTestGame({ initiatorLock: "locked" });
    const result = addCoins(game, "user-1", 100n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("locked");
  });

  it("rejects when confirmed", () => {
    const game = createTestGame({ initiatorLock: "confirmed" });
    const result = addCoins(game, "user-1", 100n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("locked");
  });

  it("rejects insufficient coins", () => {
    const game = createTestGame();
    const result = addCoins(game, "user-1", 1000n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("insufficient_coins");
  });

  it("unlocks both parties when coins added", () => {
    const game = createTestGame({ targetLock: "locked" });
    const result = addCoins(game, "user-1", 100n, 500n);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorLock).toBe("unlocked");
      expect(result.game.targetLock).toBe("unlocked");
    }
  });
});

// ───────────────────────────── removeCoins ─────────────────────────────

describe("removeCoins", () => {
  it("removes coins from offer", () => {
    const game = createTestGame({ initiatorOffer: { coins: 500n, items: [] } });
    const result = removeCoins(game, "user-1", 200n);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorOffer.coins).toBe(300n);
    }
  });

  it("rejects insufficient coins in offer", () => {
    const game = createTestGame({ initiatorOffer: { coins: 100n, items: [] } });
    const result = removeCoins(game, "user-1", 200n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("insufficient_coins");
  });

  it("unlocks both parties when coins removed", () => {
    const game = createTestGame({ initiatorOffer: { coins: 500n, items: [] }, targetLock: "locked" });
    const result = removeCoins(game, "user-1", 200n);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorLock).toBe("unlocked");
      expect(result.game.targetLock).toBe("unlocked");
    }
  });
});

// ───────────────────────────── addItem ─────────────────────────────

describe("addItem", () => {
  it("adds item to offer", () => {
    const game = createTestGame();
    const result = addItem(game, "user-1", { itemKey: "iron_sword", quantity: 1 }, testInventory);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorOffer.items).toHaveLength(1);
      expect(result.game.initiatorOffer.items[0]).toEqual({ itemKey: "iron_sword", quantity: 1 });
    }
  });

  it("merges with existing item", () => {
    const game = createTestGame({ initiatorOffer: { coins: 0n, items: [{ itemKey: "iron_sword", quantity: 1 }] } });
    const result = addItem(game, "user-1", { itemKey: "iron_sword", quantity: 2 }, testInventory);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const items = result.game.initiatorOffer.items;
      expect(items).toHaveLength(1);
      expect(items[0]?.quantity).toBe(3);
    }
  });

  it("rejects invalid item", () => {
    const game = createTestGame();
    const result = addItem(game, "user-1", { itemKey: "diamond", quantity: 1 }, testInventory);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("invalid_item");
  });

  it("rejects insufficient items", () => {
    const game = createTestGame();
    const result = addItem(game, "user-1", { itemKey: "iron_sword", quantity: 10 }, testInventory);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("insufficient_items");
  });

  it("unlocks both parties when item added", () => {
    const game = createTestGame({ targetLock: "locked" });
    const result = addItem(game, "user-1", { itemKey: "iron_sword", quantity: 1 }, testInventory);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorLock).toBe("unlocked");
      expect(result.game.targetLock).toBe("unlocked");
    }
  });
});

// ───────────────────────────── removeItem ─────────────────────────────

describe("removeItem", () => {
  it("removes item from offer", () => {
    const game = createTestGame({ initiatorOffer: { coins: 0n, items: [{ itemKey: "iron_sword", quantity: 3 }] } });
    const result = removeItem(game, "user-1", "iron_sword", 2);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const items = result.game.initiatorOffer.items;
      expect(items[0]?.quantity).toBe(1);
    }
  });

  it("removes item completely when quantity matches", () => {
    const game = createTestGame({ initiatorOffer: { coins: 0n, items: [{ itemKey: "iron_sword", quantity: 2 }] } });
    const result = removeItem(game, "user-1", "iron_sword", 2);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorOffer.items).toHaveLength(0);
    }
  });

  it("rejects insufficient items in offer", () => {
    const game = createTestGame({ initiatorOffer: { coins: 0n, items: [{ itemKey: "iron_sword", quantity: 1 }] } });
    const result = removeItem(game, "user-1", "iron_sword", 2);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("insufficient_items");
  });

  it("rejects missing item in offer", () => {
    const game = createTestGame({ initiatorOffer: { coins: 0n, items: [] } });
    const result = removeItem(game, "user-1", "diamond", 1);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("insufficient_items");
  });

  it("unlocks both parties when item removed", () => {
    const game = createTestGame({ initiatorOffer: { coins: 0n, items: [{ itemKey: "iron_sword", quantity: 1 }] }, targetLock: "locked" });
    const result = removeItem(game, "user-1", "iron_sword", 1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorLock).toBe("unlocked");
      expect(result.game.targetLock).toBe("unlocked");
    }
  });
});

// ───────────────────────────── lockOffer ─────────────────────────────

describe("lockOffer", () => {
  it("locks initiator offer", () => {
    const game = createTestGame();
    const result = lockOffer(game, "user-1");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorLock).toBe("locked");
      expect(result.game.targetLock).toBe("unlocked");
    }
  });

  it("locks target offer", () => {
    const game = createTestGame();
    const result = lockOffer(game, "user-2");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.targetLock).toBe("locked");
    }
  });

  it("rejects already locked", () => {
    const game = createTestGame({ initiatorLock: "locked" });
    const result = lockOffer(game, "user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("already_locked");
  });

  it("rejects already confirmed", () => {
    const game = createTestGame({ initiatorLock: "confirmed" });
    const result = lockOffer(game, "user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("already_locked");
  });

  it("rejects non-participant", () => {
    const game = createTestGame();
    const result = lockOffer(game, "user-3");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not-participant");
  });
});

// ───────────────────────────── unlockOffer ─────────────────────────────

describe("unlockOffer", () => {
  it("unlocks locked offer", () => {
    const game = createTestGame({ initiatorLock: "locked" });
    const result = unlockOffer(game, "user-1");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorLock).toBe("unlocked");
    }
  });

  it("unlocks partner when unlocking", () => {
    const game = createTestGame({ initiatorLock: "locked", targetLock: "locked" });
    const result = unlockOffer(game, "user-1");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorLock).toBe("unlocked");
      expect(result.game.targetLock).toBe("unlocked");
    }
  });

  it("rejects when not locked", () => {
    const game = createTestGame({ initiatorLock: "unlocked" });
    const result = unlockOffer(game, "user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_locked");
  });

  it("rejects when confirmed", () => {
    const game = createTestGame({ initiatorLock: "confirmed" });
    const result = unlockOffer(game, "user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_locked");
  });
});

// ───────────────────────────── confirmOffer ─────────────────────────────

describe("confirmOffer", () => {
  it("confirms when both locked", () => {
    const game = createTestGame({ initiatorLock: "locked", targetLock: "locked" });
    const result = confirmOffer(game, "user-1");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.game.initiatorLock).toBe("confirmed");
      expect(result.completed).toBe(false); // target not confirmed yet
    }
  });

  it("completes when both confirm", () => {
    const game = createTestGame({ initiatorLock: "locked", targetLock: "locked" });
    let result = confirmOffer(game, "user-1");
    expect(result.ok).toBe(true);
    if (result.ok) {
      result = confirmOffer(result.game, "user-2");
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.completed).toBe(true);
        expect(result.game.initiatorLock).toBe("confirmed");
        expect(result.game.targetLock).toBe("confirmed");
      }
    }
  });

  it("rejects when not locked", () => {
    const game = createTestGame({ initiatorLock: "unlocked" });
    const result = confirmOffer(game, "user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_locked");
  });

  it("rejects when other not locked", () => {
    const game = createTestGame({ initiatorLock: "locked", targetLock: "unlocked" });
    const result = confirmOffer(game, "user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("other_not_locked");
  });

  it("rejects already confirmed", () => {
    const game = createTestGame({ initiatorLock: "confirmed" });
    const result = confirmOffer(game, "user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("already_confirmed");
  });
});

// ───────────────────────────── executeTrade ─────────────────────────────

describe("executeTrade", () => {
  it("executes successfully when both confirmed and sufficient resources", () => {
    const game = createTestGame({
      initiatorOffer: { coins: 100n, items: [{ itemKey: "iron_sword", quantity: 1 }] },
      targetOffer: { coins: 200n, items: [{ itemKey: "health_potion", quantity: 2 }] },
      initiatorLock: "confirmed",
      targetLock: "confirmed",
    });

    const result = executeTrade(game, testInventory, testInventory, 500n, 500n);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.initiatorLog.givenCoins).toBe(100n);
      expect(result.initiatorLog.receivedCoins).toBe(200n);
      expect(result.initiatorLog.givenItems).toHaveLength(1);
      expect(result.targetLog.givenCoins).toBe(200n);
      expect(result.targetLog.receivedCoins).toBe(100n);
    }
  });

  it("rejects when not both confirmed", () => {
    const game = createTestGame({
      initiatorOffer: { coins: 100n, items: [] },
      targetOffer: { coins: 200n, items: [] },
      initiatorLock: "confirmed",
      targetLock: "locked", // not confirmed
    });

    const result = executeTrade(game, testInventory, testInventory, 500n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_both_confirmed");
  });

  it("rejects insufficient items for initiator", () => {
    const game = createTestGame({
      initiatorOffer: { coins: 0n, items: [{ itemKey: "iron_sword", quantity: 10 }] },
      targetOffer: { coins: 0n, items: [] },
      initiatorLock: "confirmed",
      targetLock: "confirmed",
    });

    const result = executeTrade(game, testInventory, testInventory, 500n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("insufficient_items");
  });

  it("rejects insufficient coins for initiator", () => {
    const game = createTestGame({
      initiatorOffer: { coins: 1000n, items: [] },
      targetOffer: { coins: 0n, items: [] },
      initiatorLock: "confirmed",
      targetLock: "confirmed",
    });

    const result = executeTrade(game, testInventory, testInventory, 500n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("insufficient_coins");
  });

  it("rejects insufficient items for target", () => {
    const game = createTestGame({
      initiatorOffer: { coins: 0n, items: [] },
      targetOffer: { coins: 0n, items: [{ itemKey: "iron_sword", quantity: 10 }] },
      initiatorLock: "confirmed",
      targetLock: "confirmed",
    });

    const result = executeTrade(game, testInventory, testInventory, 500n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("partner_insufficient_items");
  });

  it("rejects insufficient coins for target", () => {
    const game = createTestGame({
      initiatorOffer: { coins: 0n, items: [] },
      targetOffer: { coins: 1000n, items: [] },
      initiatorLock: "confirmed",
      targetLock: "confirmed",
    });

    const result = executeTrade(game, testInventory, testInventory, 500n, 500n);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("partner_insufficient_coins");
  });
});

// ───────────────────────────── cancelTrade ─────────────────────────────

describe("cancelTrade", () => {
  it("marks trade as cancelled", () => {
    const game = createTestGame();
    const cancelled = cancelTrade(game);
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.executed).toBe(false);
  });
});

// ───────────────────────────── customId encoding ─────────────────────────────

describe("buildTradeCustomId / parseTradeCustomId", () => {
  it("builds and parses customId correctly", () => {
    const id = buildTradeCustomId("lock", "trade-123");
    const parsed = parseTradeCustomId(id);
    expect(parsed).not.toBeNull();
    if (parsed) {
      expect(parsed.action).toBe("lock");
      expect(parsed.tradeId).toBe("trade-123");
      expect(parsed.args).toEqual([]);
    }
  });

  it("parses customId with args", () => {
    const id = "trade:additem:trade-123:iron_sword:1";
    const parsed = parseTradeCustomId(id);
    expect(parsed).not.toBeNull();
    if (parsed) {
      expect(parsed.action).toBe("additem");
      expect(parsed.tradeId).toBe("trade-123");
      expect(parsed.args).toEqual(["iron_sword", "1"]);
    }
  });

  it("returns null for invalid customId", () => {
    expect(parseTradeCustomId("invalid")).toBeNull();
    expect(parseTradeCustomId("trade:lock")).toBeNull();
    expect(parseTradeCustomId("other:lock:trade-123")).toBeNull();
  });
});
