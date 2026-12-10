import { AllSkills, ItemAmount, SkillId, SkillInfo, XpTable } from "./basics";
import type { GameContent } from "./content";

export enum ChallengeKind {
  /** Reach a level in a skill. */
  SkillLevel,
  TotalLevel,
  /** Successful actions in a skill (things gathered, made, stolen, laps run, bones buried). */
  Actions,
  /** Monsters defeated (elites count as their monster). */
  Kills,
  EliteKills,
  BossKills,
  /** Defeat one particular monster (bosses). */
  DefeatMonster,
  /** Monsters defeated in one region. */
  RegionKills,
  QuestsDone,
  Harvests,
  /** Character level. */
  CharacterLevel,
}

export interface ChallengeReward {
  gold: number;
  items: ItemAmount[];
  xp: { skill: SkillId; xp: number } | null;
  bankSlots: number;
}

export interface ChallengeDef {
  id: string;
  name: string;
  category: "Skills" | "Combat" | "Adventure";
  description: string;
  kind: ChallengeKind;
  skill: SkillId | null;
  /** Monster id or region name, for DefeatMonster and RegionKills. */
  target: string | null;
  goal: number;
  reward: ChallengeReward;
}

const reward = (gold: number, items: ItemAmount[] = [], xp: ChallengeReward["xp"] = null, bankSlots = 0): ChallengeReward => ({ gold, items, xp, bankSlots });

/** Every challenge, generated from the game's content. */
export function buildChallenges(c: GameContent): ChallengeDef[] {
  const list: ChallengeDef[] = [];
  const add = (def: Omit<ChallengeDef, "skill" | "target"> & Partial<Pick<ChallengeDef, "skill" | "target">>) =>
    list.push({ skill: null, target: null, ...def });

  // Skill milestones: levels 10, 25, 50, 75 and 99 in every skill.
  const tiers: [number, number, number][] = [[10, 200, 0], [25, 1000, 0], [50, 5000, 2], [75, 20000, 3], [99, 100000, 5]];
  for (const skill of AllSkills) {
    for (const [level, gold, slots] of tiers) {
      const bonusXp = Math.round(XpTable.xpForLevel(level) * 0.03);
      add({
        id: `level_${SkillId[skill].toLowerCase()}_${level}`, name: `${SkillInfo.name(skill)} ${level}`, category: "Skills",
        description: `Reach level ${level} in ${SkillInfo.name(skill)}.`, kind: ChallengeKind.SkillLevel, skill, goal: level,
        reward: reward(gold, [], { skill, xp: bonusXp }, slots),
      });
    }
  }

  // Actions: things gathered, made and done.
  const verbs: Partial<Record<SkillId, string>> = {
    [SkillId.Mining]: "Mine", [SkillId.Woodcutting]: "Chop", [SkillId.Fishing]: "Catch", [SkillId.Hunter]: "Catch",
    [SkillId.Smithing]: "Smelt or forge", [SkillId.Fletching]: "Fletch", [SkillId.Cooking]: "Cook", [SkillId.Crafting]: "Craft",
    [SkillId.Herblore]: "Brew", [SkillId.Firemaking]: "Burn", [SkillId.Sigilcraft]: "Inscribe", [SkillId.Thieving]: "Steal",
    [SkillId.Agility]: "Complete", [SkillId.Prayer]: "Bury or offer",
  };
  const nouns: Partial<Record<SkillId, string>> = {
    [SkillId.Mining]: "ore and stones", [SkillId.Woodcutting]: "logs", [SkillId.Fishing]: "fish", [SkillId.Hunter]: "creatures",
    [SkillId.Smithing]: "items", [SkillId.Fletching]: "items", [SkillId.Cooking]: "dishes", [SkillId.Crafting]: "items",
    [SkillId.Herblore]: "potions", [SkillId.Firemaking]: "logs", [SkillId.Sigilcraft]: "batches of sigils", [SkillId.Thieving]: "times successfully",
    [SkillId.Agility]: "laps", [SkillId.Prayer]: "bones",
  };
  for (const skill of AllSkills) {
    const verb = verbs[skill];
    if (!verb) continue;
    const counts = skill === SkillId.Agility ? [50, 500, 2500] : [250, 2500, 15000];
    counts.forEach((goal, i) => add({
      id: `actions_${SkillId[skill].toLowerCase()}_${goal}`, name: `${["Apprentice", "Journeyman", "Master"][i]} of ${SkillInfo.name(skill)}`,
      category: "Skills", description: `${verb} ${goal.toLocaleString("en-US")} ${nouns[skill]}.`, kind: ChallengeKind.Actions, skill, goal,
      reward: reward([500, 5000, 30000][i], [], null, i === 2 ? 3 : 0),
    }));
  }
  [25, 250, 1000].forEach((goal, i) => add({
    id: `harvests_${goal}`, name: ["Seedling", "Smallholder", "Master farmer"][i], category: "Skills",
    description: `Harvest ${goal.toLocaleString("en-US")} patches.`, kind: ChallengeKind.Harvests, goal,
    reward: reward([500, 5000, 30000][i], i === 0 ? [{ itemId: "tomato_seed", count: 10 }] : i === 1 ? [{ itemId: "duskwood_sapling", count: 1 }] : [{ itemId: "emberbark_sapling", count: 2 }]),
  }));
  for (const [goal, gold, slots] of [[100, 1000, 0], [250, 3000, 0], [500, 10000, 5], [750, 25000, 5], [1000, 50000, 10], [1500, 150000, 10], [AllSkills.length * 99, 500000, 20]] as [number, number, number][])
    add({
      id: `total_${goal}`, name: `Total level ${goal}`, category: "Skills", description: `Reach a total level of ${goal}.`,
      kind: ChallengeKind.TotalLevel, goal, reward: reward(gold, [], null, slots),
    });

  // Combat.
  [100, 1000, 5000, 25000].forEach((goal, i) => add({
    id: `kills_${goal}`, name: ["Blooded", "Veteran", "Champion", "Legend"][i], category: "Combat",
    description: `Defeat ${goal.toLocaleString("en-US")} monsters.`, kind: ChallengeKind.Kills, goal,
    reward: reward([500, 5000, 25000, 100000][i], [{ itemId: ["tonic_accuracy", "tonic_might", "giants_strength", "elixir_of_emberfall"][i], count: 5 }]),
  }));
  [1, 25, 100, 500].forEach((goal, i) => add({
    id: `elites_${goal}`, name: ["Elite encounter", "Elite slayer", "Elite hunter", "Bane of the elite"][i], category: "Combat",
    description: `Defeat ${goal} elite monster${goal > 1 ? "s" : ""}.`, kind: ChallengeKind.EliteKills, goal,
    reward: reward([500, 4000, 20000, 80000][i], [{ itemId: ["uncut_lapis", "uncut_jade", "uncut_garnet", "uncut_sunstone"][i], count: 2 }]),
  }));
  [10, 50, 250].forEach((goal, i) => add({
    id: `bosses_${goal}`, name: ["Boss hunter", "Boss breaker", "Kingslayer"][i], category: "Combat",
    description: `Defeat ${goal} bosses.`, kind: ChallengeKind.BossKills, goal,
    reward: reward([5000, 30000, 150000][i], [], null, [0, 5, 10][i]),
  }));
  for (const m of c.monsters.all.filter(x => x.isBoss)) add({
    id: `defeat_${m.id}`, name: `Defeat ${m.name}`, category: "Combat", description: `Defeat ${m.name} in ${m.area}.`,
    kind: ChallengeKind.DefeatMonster, target: m.id, goal: 1, reward: reward(m.level * 100, [{ itemId: m.level >= 60 ? "uncut_opal" : "uncut_jade", count: 1 }]),
  });
  for (const r of c.regions.all) add({
    id: `region_${r.id}`, name: `Warden of ${r.name}`, category: "Combat", description: `Defeat 250 monsters in ${r.name}.`,
    kind: ChallengeKind.RegionKills, target: r.name, goal: 250, reward: reward(1000 * (r.index + 1) * (r.index + 1), [], null, 2),
  });

  // Adventure.
  [5, 15, 30].forEach((goal, i) => add({
    id: `quests_${goal}`, name: ["Helping hand", "Hero of the realm", "Living legend"][i], category: "Adventure",
    description: `Complete ${goal} quests.`, kind: ChallengeKind.QuestsDone, goal, reward: reward([1000, 10000, 50000][i], [], null, [2, 5, 10][i]),
  }));
  [10, 25, 50, 75, 99].forEach((goal, i) => add({
    id: `character_${goal}`, name: `Character level ${goal}`, category: "Adventure", description: `Reach character level ${goal}.`,
    kind: ChallengeKind.CharacterLevel, goal, reward: reward([500, 3000, 15000, 50000, 200000][i], [], null, [0, 2, 3, 5, 10][i]),
  }));

  for (const ch of list) for (const it of ch.reward.items) if (!c.items.contains(it.itemId)) throw new Error(`Challenge ${ch.id} rewards unknown item ${it.itemId}`);
  return list;
}

export function describeReward(c: GameContent, r: ChallengeReward): string {
  const parts: string[] = [];
  if (r.gold > 0) parts.push(`${r.gold.toLocaleString("en-US")} gold`);
  if (r.xp) parts.push(`${r.xp.xp.toLocaleString("en-US")} ${SkillInfo.name(r.xp.skill)} XP`);
  for (const it of r.items) parts.push(`${it.count} x ${c.items.get(it.itemId)?.name ?? it.itemId}`);
  if (r.bankSlots > 0) parts.push(`+${r.bankSlots} bank slots`);
  return parts.join(", ");
}
