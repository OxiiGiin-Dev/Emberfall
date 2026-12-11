import type { ItemStack } from "./basics";

/**
 * Plain JSON snapshot of the game. Field names match the Unity version's emberfall_save.json, so a Unity save
 * can be imported as-is.
 *
 * Versions:
 * 2: gold, skill points, talents, prestige, containers, workers.
 * 3: ten abilities, worn stacks (ammo), toolbelt.
 * 4: combat (hit points, mana, target, spell, auto-eat, kill counts).
 * 5: passive tree replaces talents, active skills, quests.
 * 6: Melee becomes Attack + Strength, new Vitality skill, training stances.
 * 7 (web only): feats replace the passive tree and prestige; regions and travel.
 * 8 (web only): no backpack; storage boxes have 10 tiers (the old 4 are mapped onto them).
 * 9 (web only): eight new skills (ids 13-20), farm patches, potions, prayer, elites.
 * 10 (web only): bank slots and stack limits, regional workers, farm patches by type, gathering pools, guilds, challenges.
 */
export const CurrentSaveVersion = 12;

export interface ContainerSave {
  skill: number;
  tier: number;
  items: ItemStack[];
}

export interface WorkerSave {
  skill: number;
  /** Version 10+: the region they work in (older saves: Ashfield). */
  region?: string;
  hired: boolean;
  toolTier: number;
  activityId: string | null;
  progress: number;
  paused: boolean;
}

export interface QuestSave {
  id: string;
  /** 2 = active, 3 = complete. */
  status: number;
  /** Kill counts when the quest was accepted, one per objective (0 for other objectives). */
  baselines: number[];
}

export interface KillCount {
  monster: string;
  count: number;
}

export interface SaveData {
  version: number;
  /** Unity save time: .NET ticks (100 ns since 0001-01-01 UTC). */
  savedUtcTicks?: number;
  /** Web save time: Unix milliseconds. */
  savedAtMs?: number;

  characterName?: string;
  baseScores?: number[];
  creationComplete?: boolean;
  characterXp?: number;
  unspentPoints?: number;

  skillXp?: number[];

  backpack?: ItemStack[];
  bank?: ItemStack[];
  /** Bank slots bought (version 10+). */
  bankSlots?: number;
  /** Version 1-2 worn items (ids only). Read for migration, no longer written. */
  equipment?: string[];
  worn?: ItemStack[];
  toolbelt?: (string | null)[];

  /** Version 7 and earlier: read for migration only. */
  bankLink?: boolean;
  activityId?: string | null;
  activityProgress?: number;

  gold?: number;
  prestigeLevel?: number;
  skillPoints?: number;
  /** Version 2-4 talent ranks. Read once to refund their points into the passive tree. */
  talentRanks?: number[];
  passiveNodes?: string[];
  manualSkills?: string[];
  quests?: QuestSave[];
  unarmedStance?: number;
  meleeStance?: number;
  rangedStance?: number;
  magicStance?: number;
  containers?: ContainerSave[];
  workers?: WorkerSave[];

  playerHp?: number;
  mana?: number;
  combatMonsterId?: string | null;
  selectedSpellId?: string | null;
  autoEatThreshold?: number;
  kills?: KillCount[];

  feats?: string[];
  potionBuffs?: { id: string; left: number }[];
  autoPotions?: string[];
  prayerPoints?: number;
  blessings?: string[];
  autoOffer?: boolean;
  mastery?: { id: string; xp: number }[];
  pets?: string[];
  tutorial?: { done: string[]; dismissed: boolean };
  dungeons?: { clears: { id: string; n: number }[]; auto: boolean; run: { id: string; room: number } | null };
  slayer?: { task: { masterId: string; monsterId: string; left: number; total: number } | null; points: number; tokens?: number; streak: number; done: number;
    blocks: string[]; unlocks: string[]; auto: boolean };
  tabletop?: {
    attuned: string[]; inspiration: number; inspireOn: string[]; identifyCooldown: number;
    companions?: { id: string; level: number; xp: number; pack?: Record<string, number> }[]; reputation: { id: string; v: number }[];
    familiar?: { id: string; left: number; hp: number; timer: number; down: boolean } | null; autoResummon?: boolean;
    lootBag?: { id: string; n: number }[]; lootBagGold?: number; killStreak?: number; bankEvery?: number; lootLost?: number; retreatNoFood?: boolean;
    classId?: string; ancestryId?: string; supportSpells?: string[]; maneuvers?: string[]; reactionId?: string;
    counters?: { defeats: number; lootBanks: number; summons: number; marketDeals: number; encounters: number };
    collected?: string[]; autoSupply?: boolean; autoRevive?: boolean; market?: { k: string; v: number }[];
  };
  house?: { tier: number; rooms: { room: string; builds: Record<string, number> }[]; graceLeft: number; graceTier: number; autoAltar: boolean };
  bonfireLeft?: number;
  patches?: { seedId: string | null; growLeft: number; auto: boolean }[];
  region?: string;
  guild?: string | null;
  actionCounts?: number[];
  harvests?: number;
  challenges?: string[];
  pools?: { key: string; left: number }[];
  travelTo?: string | null;
  travelLeft?: number;
}

export function newSave(): SaveData {
  return {
    version: CurrentSaveVersion,
    bank: [],
    feats: [],
    manualSkills: [],
    quests: [],
    containers: [],
    workers: [],
    kills: [],
    autoEatThreshold: 0.5,
  };
}

/** .NET ticks at the Unix epoch. */
const TicksAtUnixEpoch = 621355968000000000;

/** When a save was written, in Unix ms (from either the web or the Unity format). 0 if unknown. */
export function savedAt(save: SaveData): number {
  if (save.savedAtMs) return save.savedAtMs;
  if (save.savedUtcTicks) return (save.savedUtcTicks - TicksAtUnixEpoch) / 10000;
  return 0;
}
