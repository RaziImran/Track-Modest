// §40.3 Collections — Zod validation schemas and shared types.
import { z } from "zod";

export const GrantBadgeSchema = z.object({
  guildId: z.string(),
  userId: z.string(),
  badgeKey: z.string(),
});

export type GrantBadgeInput = z.infer<typeof GrantBadgeSchema>;

export interface BadgeRecord {
  key: string;
  name: string;
  description: string;
  icon: string;
  hidden: boolean;
}

export interface MemberBadgeRecord {
  guildId: string;
  userId: string;
  badgeKey: string;
  earnedAt: Date;
}

export interface BadgeCollection {
  guildId: string;
  userId: string;
  totalBadges: number;
  ownedBadges: BadgeRecord[];
  ownedKeys: string[];
  ownedCount: number;
  completion: number;
}

export interface CollectionItem {
  itemKey: string;
  name: string;
  quantity: number;
  owned: boolean;
}

export interface ItemCollection {
  game: string;
  label: string;
  items: CollectionItem[];
  total: number;
  ownedCount: number;
  completion: number;
}

export interface CollectionMilestone {
  percent: 25 | 50 | 75 | 100;
  badgeKey: string;
  label: string;
}

export interface GrantBadgeResult {
  granted: boolean;
  alreadyHad: boolean;
  badge: BadgeRecord | null;
}

export interface CollectionsServiceDeps {
  getBadges: () => Promise<BadgeRecord[]>;
  getMemberBadges: (_guildId: string, _userId: string) => Promise<MemberBadgeRecord[]>;
  grantMemberBadge: (_guildId: string, _userId: string, _badgeKey: string) => Promise<void>;
  hasMemberBadge: (_guildId: string, _userId: string, _badgeKey: string) => Promise<boolean>;
  getInventoryItems: (
    _input: { guildId: string; userId: string },
  ) => Promise<Array<{ itemKey: string; quantity: number }>>;
}

export interface GameCollectionDefinition {
  game: string;
  label: string;
  items: Array<{ itemKey: string; name: string }>;
}

export const GAME_COLLECTIONS: GameCollectionDefinition[] = [
  {
    game: "fishing",
    label: "Fish Encyclopedia",
    items: [
      { itemKey: "fish_cod", "name": "Cod" },
      { itemKey: "fish_salmon", "name": "Salmon" },
      { itemKey: "fish_tuna", "name": "Tuna" },
      { itemKey: "fish_trout", "name": "Trout" },
      { itemKey: "fish_perch", "name": "Perch" },
      { itemKey: "fish_eel", "name": "Eel" },
      { itemKey: "fish_ray", "name": "Stingray" },
      { itemKey: "fish_shark", "name": "Shark" },
    ],
  },
  {
    game: "cards",
    label: "Card Collection",
    items: [
      { itemKey: "card_fool", "name": "The Fool" },
      { itemKey: "card_magician", "name": "The Magician" },
      { itemKey: "card_high_priestess", "name": "The High Priestess" },
      { itemKey: "card_empress", "name": "The Empress" },
      { itemKey: "card_emperor", "name": "The Emperor" },
      { itemKey: "card_lovers", "name": "The Lovers" },
      { itemKey: "card_chariot", "name": "The Chariot" },
      { itemKey: "card_strength", "name": "Strength" },
    ],
  },
  {
    game: "hollowdeep",
    label: "Hollowdeep Bestiary",
    items: [
      { itemKey: "hc_goblin", "name": "Hollowdeep Goblin" },
      { itemKey: "hc_cave_spider", "name": "Cave Spider" },
      { itemKey: "hc_stone_golem", "name": "Stone Golem" },
      { itemKey: "hc_shade", "name": "Shade" },
      { itemKey: "hc_hollow_knight", "name": "Hollow Knight" },
      { itemKey: "hc_abyssal_watcher", "name": "Abyssal Watcher" },
      { itemKey: "hc_echo_wyrm", "name": "Echo Wyrm" },
      { itemKey: "hc_void_lich", "name": "Void Lich" },
    ],
  },
];

export const COLLECTION_MILESTONES: CollectionMilestone[] = [
  { percent: 25, badgeKey: "collector_bronze", label: "Bronze Collector" },
  { percent: 50, badgeKey: "collector_silver", label: "Silver Collector" },
  { percent: 75, badgeKey: "collector_gold", label: "Gold Collector" },
  { percent: 100, badgeKey: "collector_platinum", label: "Platinum Collector" },
];
