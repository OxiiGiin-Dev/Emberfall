// Slayer: monster tasks from slayer masters, Slayer XP on every kill on task, points for finished tasks, and a rewards shop.
import type { MonsterDef } from "./combat";
import { Ability, EquipSlot } from "./basics";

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
  /** Slayer tokens per finished task scale with this, the task's size and the creature's level. */
  tokenRate: number;
  description: string;
}

export const SlayerMasters: readonly SlayerMaster[] = [
  { id: "hale", name: "Warden Hale", regionId: "ashfield", combatLevel: 1, slayerLevel: 1, minLevel: 1, maxLevel: 22, amount: [15, 35], points: 2, tokenRate: 1,
    description: "The old watch captain keeps a list of every pest on the Ashfield road." },
  { id: "brannoc", name: "Ser Brannoc", regionId: "cinderwood", combatLevel: 20, slayerLevel: 1, minLevel: 12, maxLevel: 42, amount: [25, 60], points: 6, tokenRate: 1.5,
    description: "A knight-errant who pays well for culling the Cinderwood." },
  { id: "vey", name: "Huntress Vey", regionId: "duskmire", combatLevel: 40, slayerLevel: 20, minLevel: 30, maxLevel: 65, amount: [35, 80], points: 12, tokenRate: 2,
    description: "She hunts what hunts the marsh folk, and she's always short of help." },
  { id: "ashen_ranger", name: "The Ashen Ranger", regionId: "ashen_wastes", combatLevel: 65, slayerLevel: 45, minLevel: 50, maxLevel: 99, amount: [50, 110], points: 20, tokenRate: 3,
    description: "Nobody knows her name. She only takes on hunters who've proven themselves." },
];

/** Slayer level a monster needs before a master will assign it: 20 below its level (bosses at least 50), and never below its Slayer lock. */
export function slayerRequirement(m: MonsterDef): number {
  const base = m.isBoss ? Math.max(50, m.level - 20) : Math.max(1, m.level - 20);
  return Math.max(base, slayerLock(m));
}

// ------------------------------------------------------------------ creature kinds

export const CreatureFamilies = ["Vermin", "Beast", "Goblinoid", "Humanoid", "Giant", "Undead", "Construct", "Plant", "Elemental", "Dragon"] as const;
export type CreatureFamily = typeof CreatureFamilies[number];

const FamilyOf: Record<string, CreatureFamily> = {
  field_rat: "Vermin", mudcrab: "Vermin", hedge_spider: "Vermin", mire_leech: "Vermin", mother_webweaver: "Vermin",
  ash_wolf: "Beast", briar_stalker: "Beast", thornback_boar: "Beast", cinder_bear: "Beast", frost_wolf: "Beast", mountain_yeti: "Beast",
  highland_griffon: "Beast", swamp_hydra: "Beast", sand_basilisk: "Beast", ash_serpent: "Beast", molten_hound: "Beast", mossjaw: "Beast", vyrnax: "Beast",
  goblin_skulker: "Goblinoid", goblin_shaman: "Goblinoid", grimtooth: "Goblinoid", gnasher: "Goblinoid",
  bandit_cutthroat: "Humanoid", bandit_archer: "Humanoid", duskmire_witch: "Humanoid", wyrm_cultist: "Humanoid", flamebound_archmage: "Humanoid",
  redcap: "Humanoid", old_mother_gloam: "Humanoid", ember_matron: "Humanoid",
  bog_troll: "Giant", hill_ogre: "Giant", stone_giant: "Giant", cinder_giant: "Giant", skarn: "Giant", thane_frostmaw: "Giant",
  barrow_skeleton: "Undead", drowned_sailor: "Undead", dust_wraith: "Undead", ash_ghoul: "Undead", bone_knight: "Undead", ashen_revenant: "Undead",
  malgrith: "Undead", drowned_abbot: "Undead",
  scarecrow_husk: "Construct", ironhide_golem: "Construct", obsidian_sentinel: "Construct", glass_colossus: "Construct",
  charred_treant: "Plant", thornmother: "Plant",
  ember_sprite: "Elemental", will_o_wisp: "Elemental", sand_djinn: "Elemental", lava_imp: "Elemental",
  magma_drake: "Dragon", elder_magma_drake: "Dragon", cinder_wyrm: "Dragon", ignaros: "Dragon",
  ember_wraith: "Undead", wyrmspawn: "Dragon", obsidian_titan: "Giant", flame_seraph: "Elemental", ashbound_champion: "Humanoid", first_flame: "Dragon",
};

/** What kind of creature a monster is (elites share their base monster's kind). */
export function familyOf(m: MonsterDef): CreatureFamily | null {
  return FamilyOf[m.eliteOf ?? m.id] ?? null;
}

/** How many task kills a boss of the task's kind counts for (the task's own monster always counts 1). */
export const BossTaskKills = 5;

/** Slayer tokens a finished task pays: more from tougher masters, bigger tasks and higher-level creatures (boss tasks pay ten times a kill). */
export function slayerTokens(master: SlayerMaster, m: MonsterDef, total: number): number {
  return Math.max(1, Math.round(total * m.level * master.tokenRate / 20 * (m.isBoss ? 10 : 1)));
}

// ------------------------------------------------------------------ Slayer locks and the trinket store

/** Creatures only a trained slayer can fight at all, on a task or not. */
const SlayerLocks: Record<string, number> = {
  ember_sprite: 10, mire_leech: 15, will_o_wisp: 22, duskmire_witch: 28, swamp_hydra: 35, ironhide_golem: 40, dust_wraith: 45,
  sand_basilisk: 50, ash_ghoul: 52, bone_knight: 55, obsidian_sentinel: 58, magma_drake: 60, ashen_revenant: 65, elder_magma_drake: 75,
};

/** The Slayer level needed to fight a monster at all (0 if none). */
export function slayerLock(m: MonsterDef): number {
  return SlayerLocks[m.eliteOf ?? m.id] ?? 0;
}

export interface SlayerTrinket {
  id: string;
  name: string;
  icon: string;
  /** Slayer tokens per purchase (one, or a pack of `pack` for consumables). */
  price: number;
  slayerLevel: number;
  /** Where it's worn or wielded (None for consumables, which just need to be in your bank). */
  slot: EquipSlot;
  /** Used up (one per kill) rather than worn. */
  consumed: boolean;
  pack: number;
  /** Monsters (and bosses) you can't fight without it. */
  monsters: string[];
  description: string;
  /** Stats as gear: armour defence, or a melee weapon's dice. */
  defense?: number;
  attack?: number;
  dice?: [number, number];
  ability?: [Ability, number];
}

const S = EquipSlot;
export const SlayerTrinkets: readonly SlayerTrinket[] = [
  { id: "cold_iron_dagger", name: "Cold iron dagger", icon: "CID", price: 150, slayerLevel: 10, slot: S.MainHand, consumed: false, pack: 1, monsters: ["ember_sprite"],
    attack: 14, dice: [1, 6], description: "Fire spirits can only be hurt by cold iron. Wield it to fight ember sprites." },
  { id: "salt_pouch", name: "Pouch of salt", icon: "Slt", price: 40, slayerLevel: 15, slot: S.None, consumed: true, pack: 50, monsters: ["mire_leech"],
    description: "A pinch makes a mire leech let go for good. One is used up on every leech you kill." },
  { id: "spirit_lantern", name: "Spirit lantern", icon: "SpL", price: 300, slayerLevel: 22, slot: S.OffHand, consumed: false, pack: 1, monsters: ["will_o_wisp"],
    defense: 3, ability: [Ability.Perception, 2], description: "Hold it up to see where a wisp really is, not where it wants you to think it is." },
  { id: "wax_earmuffs", name: "Wax earmuffs", icon: "Ear", price: 400, slayerLevel: 28, slot: S.Head, consumed: false, pack: 1, monsters: ["duskmire_witch", "old_mother_gloam"],
    defense: 3, description: "Worn over the ears, they keep out the hexes of the mire witches. Old Mother Gloam's shrieks too." },
  { id: "cauterising_torch", name: "Cauterising torch", icon: "Tch", price: 600, slayerLevel: 35, slot: S.OffHand, consumed: false, pack: 1, monsters: ["swamp_hydra"],
    defense: 4, description: "Held in the off hand to burn the stumps, or the heads grow back." },
  { id: "runebreaker_gauntlets", name: "Runebreaker gauntlets", icon: "RbG", price: 800, slayerLevel: 40, slot: S.Hands, consumed: false, pack: 1,
    monsters: ["ironhide_golem", "obsidian_sentinel", "glass_colossus"], defense: 5, ability: [Ability.Strength, 1],
    description: "Their knuckles tear out the rune that holds a construct together. Without them, constructs keep getting up." },
  { id: "ash_respirator", name: "Ash respirator", icon: "Rsp", price: 1000, slayerLevel: 45, slot: S.Head, consumed: false, pack: 1, monsters: ["dust_wraith", "ash_ghoul"],
    defense: 6, ability: [Ability.Constitution, 1], description: "A mask for the Wastes. Wraiths and ghouls choke the unmasked with grave ash." },
  { id: "holy_water", name: "Holy water", icon: "HW", price: 150, slayerLevel: 50, slot: S.None, consumed: true, pack: 50, monsters: ["bone_knight", "ashen_revenant", "malgrith"],
    description: "Lays the restless dead to rest for good. One flask is used on every kill." },
  { id: "polished_buckler", name: "Polished buckler", icon: "Mir", price: 1500, slayerLevel: 50, slot: S.OffHand, consumed: false, pack: 1, monsters: ["sand_basilisk"],
    defense: 12, description: "A mirror-bright shield: fight the basilisk in its reflection, never meeting its eyes." },
  { id: "grounding_boots", name: "Grounding boots", icon: "GBt", price: 2000, slayerLevel: 55, slot: S.Feet, consumed: false, pack: 1, monsters: ["vyrnax"],
    defense: 6, description: "Copper-soled boots that send Vyrnax's lightning into the earth instead of you." },
  { id: "dragonfire_ward", name: "Dragonfire ward", icon: "DFW", price: 3000, slayerLevel: 60, slot: S.OffHand, consumed: false, pack: 1,
    monsters: ["magma_drake", "elder_magma_drake", "cinder_wyrm", "ignaros", "wyrmspawn", "first_flame"], defense: 16, ability: [Ability.Constitution, 1],
    description: "A shield of drake scale and frost-iron. Without it, dragonfire burns straight through any armour." },
];


/** The trinket a monster needs to be fought, if any. */
/** What goes into a Slayer helm; wearing the helm counts as wearing each of them. */
export const SlayerHelmParts: readonly string[] = ["slayers_mask", "wax_earmuffs", "ash_respirator"];

export function trinketFor(m: MonsterDef): SlayerTrinket | null {
  const id = m.eliteOf ?? m.id;
  return SlayerTrinkets.find(t => t.monsters.includes(id)) ?? null;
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
  { id: "slayer_helm", name: "Slayer helm", cost: 400, slayerLevel: 55, repeatable: false,
    description: "Learn to join the Slayer's mask, wax earmuffs and ash respirator into one Slayer helm (head slot) that does the job of all three. Assemble it in the slayer store." },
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
