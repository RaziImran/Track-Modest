import { describe, it, expect } from "vitest";
import {
  buildRoomName,
  computeNextOwner,
  shouldDeleteEmptyRoom,
  validateRename,
  validateLimit,
  authorizeControl,
  validateTarget,
  describePanel,
  EMPTY_CHANNEL_GRACE_MS,
  MAX_ROOM_LIMIT,
  type RoomMemberPresence,
} from "./service.js";

describe("tempvoice service", () => {
  describe("buildRoomName", () => {
    it("appends 's room to a clean username", () => {
      expect(buildRoomName("Alice")).toBe("Alice's room");
    });
    it("strips unsafe characters", () => {
      expect(buildRoomName("A@#$b!")).toBe("Ab's room");
    });
    it("falls back to Guest for empty result", () => {
      expect(buildRoomName("@@@")).toBe("Guest's room");
    });
    it("truncates very long names", () => {
      const long = "x".repeat(200);
      expect(buildRoomName(long).length).toBeLessThanOrEqual(90);
    });
  });

  describe("computeNextOwner", () => {
    const members: RoomMemberPresence[] = [
      { userId: "owner", joinedAt: 1000 },
      { userId: "a", joinedAt: 3000 },
      { userId: "b", joinedAt: 2000 },
    ];
    it("picks the longest-present remaining member", () => {
      expect(computeNextOwner(members, "owner")).toBe("b");
    });
    it("returns null when nobody remains", () => {
      expect(computeNextOwner([{ userId: "owner", joinedAt: 1000 }], "owner")).toBeNull();
    });
    it("ignores the departed member in the list", () => {
      expect(computeNextOwner(members, "a")).toBe("owner");
    });
  });

  describe("shouldDeleteEmptyRoom", () => {
    it("does not delete while occupied", () => {
      expect(shouldDeleteEmptyRoom(2, null, 100000)).toBe(false);
    });
    it("does not delete before grace elapses", () => {
      expect(shouldDeleteEmptyRoom(0, 1000, 1000 + EMPTY_CHANNEL_GRACE_MS - 1)).toBe(false);
    });
    it("deletes after grace elapses", () => {
      expect(shouldDeleteEmptyRoom(0, 1000, 1000 + EMPTY_CHANNEL_GRACE_MS)).toBe(true);
    });
    it("does not delete when emptySince is null", () => {
      expect(shouldDeleteEmptyRoom(0, null, 100000)).toBe(false);
    });
  });

  describe("validateRename", () => {
    it("accepts a valid name", () => {
      expect(validateRename("My Room").ok).toBe(true);
    });
    it("rejects empty", () => {
      expect(validateRename("   ").reason).toBe("invalidName");
    });
    it("rejects too long", () => {
      expect(validateRename("x".repeat(101)).reason).toBe("invalidName");
    });
  });

  describe("validateLimit", () => {
    it("accepts zero (unlimited)", () => {
      expect(validateLimit(0).ok).toBe(true);
    });
    it("accepts max", () => {
      expect(validateLimit(MAX_ROOM_LIMIT).ok).toBe(true);
    });
    it("rejects negative", () => {
      expect(validateLimit(-1).reason).toBe("invalidLimit");
    });
    it("rejects over max", () => {
      expect(validateLimit(MAX_ROOM_LIMIT + 1).reason).toBe("invalidLimit");
    });
    it("rejects non-integer", () => {
      expect(validateLimit(1.5).reason).toBe("invalidLimit");
    });
  });

  describe("authorizeControl", () => {
    it("allows the owner", () => {
      expect(authorizeControl("u1", "u1").ok).toBe(true);
    });
    it("rejects non-owner", () => {
      expect(authorizeControl("u1", "u2").reason).toBe("notOwner");
    });
  });

  describe("validateTarget", () => {
    it("accepts a present, non-owner target", () => {
      expect(validateTarget("owner", "a", ["owner", "a"]).ok).toBe(true);
    });
    it("rejects missing target", () => {
      expect(validateTarget("owner", "", ["owner"]).reason).toBe("noTarget");
    });
    it("rejects self target", () => {
      expect(validateTarget("owner", "owner", ["owner"]).reason).toBe("selfTarget");
    });
    it("rejects absent target", () => {
      expect(validateTarget("owner", "ghost", ["owner"]).reason).toBe("noTarget");
    });
  });

  describe("describePanel", () => {
    it("describes unlimited vs limited", () => {
      const fields = describePanel({
        name: "A's room",
        ownerId: "u1",
        limit: 0,
        locked: false,
        hidden: true,
        memberCount: 3,
      });
      expect(fields.find((f) => f.name === "Limit")?.value).toBe("Unlimited");
      expect(fields.find((f) => f.name === "Hidden")?.value).toBe("Yes");
      expect(fields.find((f) => f.name === "Owner")?.value).toBe("<@u1>");
    });
    it("shows numeric limit", () => {
      const fields = describePanel({
        name: "A's room",
        ownerId: "u1",
        limit: 5,
        locked: true,
        hidden: false,
        memberCount: 1,
      });
      expect(fields.find((f) => f.name === "Limit")?.value).toBe("5");
      expect(fields.find((f) => f.name === "Locked")?.value).toBe("Yes");
    });
  });
});