// Slayer: monster tasks from slayer masters, Slayer XP on every kill on task, points for finished tasks, and a rewards shop.
import type { MonsterDef } from "./combat";

export interface SlayerMaster {
  id: string;
  name: string;
  /** Where they live (you can take tasks from anywhere). */
  regionId: string;
  combatLevel: number;
  slayerLevel: number;
  /** Monster levels they assign. */
  minLevel: number;
  maxLevel: number;
  /** Kills per task. */
  amount: [number, number];
  points: number;
  description: string;
}

export const SlayerMasters: readonly SlayerMaster[] = [
  { id: "hale", name: "Warden Hale", regionId: "ashfield", combatLevel: 1, slayerLevel: 1, minLevel: 1, maxLevel: 22, amount: [15, 35], points: 2,
    description: "The old watch captain keeps a list of every pest on the Ashfield road." },
  { id: "brannoc", name: "Ser Brannoc", regionId: "cinderwood", combatLevel: 20, slayerLevel: 1, minLevel: 12, maxLevel: 42, amount: [25, 60], points: 6,
    description: "A knight-errant who pays well for culling the Cinderwood." },
  { id: "vey", name: "Huntress Vey", regionId: "duskmire", combatLevel: 40, slayerLevel: 20, minLevel: 30, maxLevel: 65, amount: [35, 80], points: 12,
    description: "She hunts what hunts the marsh folk, and she's always short of help." },
  { id: "ashen_ranger", name: "The Ashen Ranger", regionId: "ashen_wastes", combatLevel: 65, slayerLevel: 45, minLevel: 50, maxLevel: 99, amount: [50, 110], points: 20,
    description: "Nobody knows her name. She only takes on hunters who've proven themselves." },
];

/** Slayer level a monster needs before a master will assign it: 20 below its level (bosses at least 50). */
export function slayerRequirement(m: MonsterDef): number {
  return m.isBoss ? Math.max(50, m.level - 20) : Math.max(1, m.level - 20);
}

export interface SlayerReward {
  id: string;
  name: string;
  cost: number;
  slayerLevel: number;
  description: string;
  /** Can be bought again (skips and blocks). */
  repeatable: boolean;
}

export const SlayerRewards: readonly SlayerReward[] = [
  { id: "skip", name: "Skip a task", cost: 30, slayerLevel: 1, repeatable: true, description: "Drop your current task and get a new one, keeping your streak." },
  { id: "block", name: "Block a monster", cost: 100, slayerLevel: 1, repeatable: true, description: "Your current task's monster is never assigned again (up to 6 blocks). Cancels the task." },
  { id: "coin_purse", name: "Coin purse", cost: 200, slayerLevel: 10, repeatable: false, description: "+25% gold from kills on task." },
  { id: "bigger_bounties", name: "Bigger bounties", cost: 250, slayerLevel: 20, repeatable: false, description: "Tasks are 50% longer, and pay 50% more points." },
  { id: "keen_eye", name: "Keen eye", cost: 400, slayerLevel: 30, repeatable: false, description: "+10% drop chance on kills on task." },
  { id: "slayers_mask", name: "Slayer's mask", cost: 600, slayerLevel: 35, repeatable: false, description: "A hunter's mask (head slot): +10% damage and +2 to hit against your task." },
  { id: "elite_hunter", name: "Elite hunter", cost: 800, slayerLevel: 50, repeatable: false, description: "Elites of your task monster turn up three times as often, and count as 3 kills." },
  { id: "boss_bounties", name: "Boss bounties", cost: 1000, slayerLevel: 70, repeatable: false, description: "The Ashen Ranger may assign bosses you've unlocked (3-8 kills)." },
];

/** Bonus points every 10th, 50th and 100th task in a row. */
export function streakMultiplier(streak: number): number {
  if (streak % 100 === 0) return 25;
  if (streak % 50 === 0) return 15;
  if (streak % 10 === 0) return 5;
  return 1;
}

export const MaxSlayerBlocks = 6;
