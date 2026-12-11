// Tabletop rules layered on combat and travel: damage types, conditions, death saves, attunement,
// unidentified and cursed items, legendary bosses, road encounters, factions and inspiration.
import { Ability } from "./basics";
import type { MonsterDef } from "./combat";

// ------------------------------------------------------------------ damage types

/**
 * Every hit has one of nine D&D damage types (Force is the tenth: pure magic that nothing resists). A creature can be
 * vulnerable to a type (takes 50% more), resistant (half) or immune (none). Weapons deal slashing, piercing or
 * bludgeoning; spells, elemental gear and lingering effects deal the rest.
 */
export enum DamageType { Slashing, Piercing, Bludgeoning, Fire, Cold, Lightning, Poison, Necrotic, Radiant, Force }
export const DamageTypeNames = ["Slashing", "Piercing", "Bludgeoning", "Fire", "Cold", "Lightning", "Poison", "Necrotic", "Radiant", "Force"];
export const PhysicalTypes = [DamageType.Slashing, DamageType.Piercing, DamageType.Bludgeoning];
/** The nine types creatures can be vulnerable, resistant or immune to (Force never is). */
export const AffinityTypes = [0, 1, 2, 3, 4, 5, 6, 7, 8] as DamageType[];
export const VulnerableMultiplier = 1.5;
export const ResistantMultiplier = 0.5;

/** Weapons and arrows that add elemental dice on a hit: [type, dice count, dice sides]. */
export const ElementalGear: Record<string, [DamageType, number, number]> = {
  moonsilver_sword: [DamageType.Radiant, 1, 4], moonsilver_greatsword: [DamageType.Radiant, 1, 6], moonsilver_arrows: [DamageType.Radiant, 1, 4],
  starmetal_sword: [DamageType.Lightning, 1, 6], starmetal_greatsword: [DamageType.Lightning, 1, 8], starmetal_arrows: [DamageType.Lightning, 1, 4],
  emberheart_sword: [DamageType.Fire, 1, 8], emberheart_greatsword: [DamageType.Fire, 2, 6], emberheart_arrows: [DamageType.Fire, 1, 6],
  wyrmfang: [DamageType.Fire, 2, 6], ashen_scepter: [DamageType.Necrotic, 1, 8], gloamwood_staff: [DamageType.Necrotic, 1, 6],
  thornweave_longbow: [DamageType.Poison, 1, 6], grimtooth_cleaver: [DamageType.Poison, 1, 4], skarnhammer: [DamageType.Lightning, 1, 6],
};


export type AffinityKind = "vulnerable" | "resistant" | "immune" | "normal";

/** How a creature takes a damage type. */
export function affinityFor(m: MonsterDef, t: DamageType): AffinityKind {
  if (t === DamageType.Force) return "normal";
  if (m.immune.includes(t)) return "immune";
  if (m.vulnerable.includes(t)) return "vulnerable";
  if (m.resistant.includes(t)) return "resistant";
  return "normal";
}

/** How much of a damage type a creature takes: 1.5 vulnerable, 0.5 resistant, 0 immune, 1 otherwise. */
export function typeMultiplier(m: MonsterDef, t: DamageType): number {
  switch (affinityFor(m, t)) {
    case "immune": return 0;
    case "vulnerable": return VulnerableMultiplier;
    case "resistant": return ResistantMultiplier;
  }
  return 1;
}

const typeList = (ts: DamageType[]) => ts.map(t => DamageTypeNames[t].toLowerCase()).join(", ");

/** "Vulnerable to fire, bludgeoning. Resists slashing. Immune to poison." */
export function describeAffinity(m: MonsterDef): string {
  const parts: string[] = [];
  if (m.vulnerable.length) parts.push("Vulnerable to " + typeList(m.vulnerable));
  if (m.resistant.length) parts.push("Resists " + typeList(m.resistant));
  if (m.immune.length) parts.push("Immune to " + typeList(m.immune));
  return parts.length ? parts.join(". ") + "." : "No vulnerabilities or resistances.";
}

/** A short tag for a multiplier in the battle log ("vulnerable", "resisted", "immune"). */
export function affinityTag(m: MonsterDef, t: DamageType): string {
  const a = affinityFor(m, t);
  return a === "vulnerable" ? " (vulnerable)" : a === "resistant" ? " (resisted)" : a === "immune" ? " (immune)" : "";
}

// ------------------------------------------------------------------ conditions

export enum Condition { Frightened, Poisoned, Blinded, Prone, Restrained, Charmed }
export const ConditionNames = ["Frightened", "Poisoned", "Blinded", "Prone", "Restrained", "Charmed"];
export const ConditionRules: string[] = [
  "Frightened: attacks roll with disadvantage.",
  "Poisoned: attacks roll with disadvantage.",
  "Blinded: attacks roll with disadvantage, and attacks against you have advantage.",
  "Prone: attacks against you have advantage (melee against a prone monster too), and a prone monster's attacks have disadvantage.",
  "Restrained: attacks roll with disadvantage, attacks against you have advantage, and you can't dodge.",
  "Charmed: you can't attack the one who charmed you.",
];

export interface ConditionAttack { name: string; condition: Condition; chance: number; save: Ability; dc: number; seconds: number }
const C = Condition, A = Ability;
const ca = (name: string, condition: Condition, chance: number, save: Ability, dc: number, seconds: number): ConditionAttack => ({ name, condition, chance, save, dc, seconds });

/** Monsters whose hits can inflict a condition on you (elites share their base monster's). */
export const MonsterConditions: Record<string, ConditionAttack> = {
  hedge_spider: ca("Web", C.Restrained, 0.15, A.Strength, 11, 4),
  goblin_shaman: ca("Hex of dread", C.Frightened, 0.15, A.Wisdom, 11, 6),
  mother_webweaver: ca("Web shot", C.Restrained, 0.25, A.Strength, 13, 5),
  briar_stalker: ca("Pounce", C.Prone, 0.15, A.Strength, 13, 3),
  thornback_boar: ca("Charge", C.Prone, 0.15, A.Strength, 13, 3),
  redcap: ca("Hamstring", C.Prone, 0.15, A.Dexterity, 14, 3),
  charred_treant: ca("Grasping roots", C.Restrained, 0.2, A.Strength, 14, 4),
  thornmother: ca("Bramble snare", C.Restrained, 0.25, A.Strength, 15, 5),
  drowned_sailor: ca("Drowned wail", C.Frightened, 0.12, A.Wisdom, 13, 6),
  will_o_wisp: ca("Luring light", C.Charmed, 0.12, A.Wisdom, 14, 3),
  duskmire_witch: ca("Beguile", C.Charmed, 0.15, A.Wisdom, 15, 3),
  old_mother_gloam: ca("Hag's gaze", C.Charmed, 0.2, A.Wisdom, 17, 4),
  mossjaw: ca("Death roll", C.Restrained, 0.2, A.Strength, 17, 4),
  hill_ogre: ca("Club sweep", C.Prone, 0.15, A.Strength, 15, 3),
  stone_giant: ca("Earthshaker", C.Prone, 0.15, A.Strength, 17, 3),
  skarn: ca("Mountain's fall", C.Prone, 0.2, A.Strength, 18, 3),
  mountain_yeti: ca("Roar", C.Frightened, 0.15, A.Wisdom, 16, 6),
  vyrnax: ca("Thunderclap", C.Blinded, 0.15, A.Constitution, 18, 3),
  dust_wraith: ca("Ash cloud", C.Blinded, 0.15, A.Constitution, 16, 4),
  sand_basilisk: ca("Petrifying gaze", C.Restrained, 0.15, A.Constitution, 17, 4),
  ash_ghoul: ca("Grave rot", C.Poisoned, 0.2, A.Constitution, 17, 8),
  bone_knight: ca("Dread presence", C.Frightened, 0.12, A.Wisdom, 17, 6),
  sand_djinn: ca("Sandstorm", C.Blinded, 0.15, A.Constitution, 18, 4),
  ashen_revenant: ca("Burning glare", C.Frightened, 0.15, A.Wisdom, 19, 6),
  malgrith: ca("Tyrant's presence", C.Frightened, 0.2, A.Wisdom, 19, 6),
  glass_colossus: ca("Prism flare", C.Blinded, 0.2, A.Constitution, 19, 4),
  lava_imp: ca("Sulphur sting", C.Poisoned, 0.2, A.Constitution, 18, 6),
  wyrm_cultist: ca("Word of the wyrm", C.Frightened, 0.15, A.Wisdom, 19, 6),
  ignaros: ca("Herald's command", C.Charmed, 0.15, A.Wisdom, 20, 3),
  cinder_wyrm: ca("Frightful presence", C.Frightened, 0.25, A.Wisdom, 21, 6),
  ember_wraith: ca("Wail of cinders", C.Frightened, 0.15, A.Wisdom, 20, 6),
  obsidian_titan: ca("Ground slam", C.Prone, 0.2, A.Strength, 21, 3),
  flame_seraph: ca("Blinding radiance", C.Blinded, 0.2, A.Constitution, 21, 4),
  ashbound_champion: ca("Chain of ash", C.Restrained, 0.15, A.Strength, 21, 4),
  first_flame: ca("Dread of the First Flame", C.Frightened, 0.25, A.Wisdom, 22, 6),
};

export function conditionAttackOf(m: MonsterDef): ConditionAttack | null {
  return MonsterConditions[m.eliteOf ?? m.id] ?? null;
}

// ------------------------------------------------------------------ death saves

export const DeathSaveDC = 10;
/** HP you get back on your feet with after three successes (share of max HP). */
export const StabiliseShare = 0.1;

// ------------------------------------------------------------------ legendary bosses

/** Legendary resistances (and actions per round) a boss has: 1 below level 40, 2 below 70, 3 above. */
export function legendaryCount(m: MonsterDef): number {
  if (!m.isBoss) return 0;
  return m.level < 40 ? 1 : m.level < 70 ? 2 : 3;
}

/** Chance after each of your attacks that a boss spends a legendary action. */
export const LegendaryActionChance = 0.4;

// ------------------------------------------------------------------ attunement and magic items

export const AttunementSlots = 3;
/** One more attunement slot at this character level. */
export const ExtraAttunementLevel = 50;

export function isUniqueText(description: string): boolean {
  return description.startsWith("Boss unique") || description.startsWith("Dungeon unique");
}

export const UnidentifiedPrefix = "unid_";
export const CursedPrefix = "cursed_";
export const CurseChance = 0.15;
/** Identify by study: d20 + INT modifier + Magic proficiency vs this + the item's tier. */
export const IdentifyBaseDC = 10;
export const IdentifyCooldownSeconds = 60;
/** A sage identifies for certain, for this share of the item's value in gold. */
export const SageFeeShare = 0.1;
export const RemoveCursePrayer = 40;

// ------------------------------------------------------------------ road encounters

export interface EncounterDef {
  id: string;
  name: string;
  ability: Ability;
  intro: string;
  success: string;
  failure: string;
}

export const Encounters: readonly EncounterDef[] = [
  { id: "ambush", name: "Bandit ambush", ability: Ability.Perception, intro: "Bandits lie in wait by the road.",
    success: "You spot them first and raid their stash", failure: "They catch you off guard and lift some coin" },
  { id: "bridge", name: "Washed-out bridge", ability: Ability.Agility, intro: "The bridge ahead has half collapsed.",
    success: "You leap across and save time", failure: "You have to go the long way round" },
  { id: "merchant", name: "Travelling merchant", ability: Ability.Charisma, intro: "A merchant's cart blocks the road.",
    success: "You talk them into a generous deal", failure: "They aren't interested in haggling" },
  { id: "pilgrim", name: "Wounded pilgrim", ability: Ability.Wisdom, intro: "A pilgrim lies hurt by the roadside.",
    success: "You patch them up; their thanks inspires you", failure: "You do what you can, but it isn't much" },
  { id: "shrine", name: "Forgotten shrine", ability: Ability.Intelligence, intro: "Old runes cover a roadside shrine.",
    success: "You read the runes and the shrine restores your faith", failure: "The runes stay a mystery" },
  { id: "satchel", name: "Lost satchel", ability: Ability.Luck, intro: "Something glints in the ditch.",
    success: "A lost satchel, still full of coin", failure: "Just an old tin cup" },
  { id: "wolves", name: "Wolf pack", ability: Ability.Strength, intro: "A pack of wolves circles you.",
    success: "You drive them off with a roar", failure: "They take a few bites before they scatter" },
  { id: "storm", name: "Sudden storm", ability: Ability.Endurance, intro: "Black clouds roll in fast.",
    success: "You march on through it", failure: "You shelter until it passes" },
];

/** Chance a trip of at least MinEncounterTrip seconds has a road encounter. */
export const EncounterChance = 0.4;
export const MinEncounterTrip = 10;

// ------------------------------------------------------------------ factions

export interface FactionDef { id: string; regionId: string; name: string; description: string }

export const Factions: readonly FactionDef[] = [
  { id: "ashfield_watch", regionId: "ashfield", name: "Ashfield Watch", description: "Captain Hale's watchmen, who keep the farms safe." },
  { id: "cinderwood_rangers", regionId: "cinderwood", name: "Cinderwood Rangers", description: "Woodsfolk who guard the burnt forest's roads." },
  { id: "mire_wardens", regionId: "duskmire", name: "Mire Wardens", description: "Hunters and herbalists who keep the marsh villages alive." },
  { id: "highland_clans", regionId: "greyspire", name: "Highland Clans", description: "Proud mountain clans who trust deeds, not words." },
  { id: "ash_nomads", regionId: "ashen_wastes", name: "Ash Nomads", description: "Caravaners who know every safe path across the Wastes." },
  { id: "order_of_embers", regionId: "emberdeep", name: "Order of Embers", description: "Knights sworn to keep the wyrm asleep." },
];

export const FactionRanks: readonly { name: string; at: number }[] = [
  { name: "Neutral", at: 0 }, { name: "Friendly", at: 500 }, { name: "Honored", at: 2000 }, { name: "Revered", at: 6000 }, { name: "Exalted", at: 15000 },
];

export function factionRank(rep: number): number {
  let r = 0;
  for (let i = 0; i < FactionRanks.length; i++) if (rep >= FactionRanks[i].at) r = i;
  return r;
}

/** Per rank, while in the faction's region: +5% gold from kills and actions, +2.5% XP. */
export const RepGoldPerRank = 0.05;
export const RepXpPerRank = 0.025;

export const RepPerQuest = 250;
export const RepPerSlayerTask = 50;
export const RepPerDungeon = 300;
export const RepPerEncounter = 25;
export const RepPerAction = 0.1;

// ------------------------------------------------------------------ inspiration

export const MaxInspiration = 3;
export type InspireUse = "death" | "saves" | "checks" | "identify";
export const InspireUses: readonly { id: InspireUse; name: string }[] = [
  { id: "death", name: "Failed death saves" },
  { id: "saves", name: "Failed saving throws in combat" },
  { id: "checks", name: "Failed road encounter checks" },
  { id: "identify", name: "Failed identify checks" },
];

// ------------------------------------------------------------------ groups of creatures

/** Kinds of creature that come in packs (others rarely do). */
export const PackFamilies = new Set(["Vermin", "Beast", "Goblinoid", "Humanoid", "Undead"]);
/** Chance a fight is a pack of 2 or 3 (social kinds), or of 2 (everything else). Not below level 5, never in dungeons. */
export const PackChance = { social2: 0.25, social3: 0.08, other2: 0.1 };

/** Bosses bring minions; you deal with them first. */
export const BossMinions: Record<string, string[]> = {
  grimtooth: ["goblin_skulker", "goblin_skulker"], mother_webweaver: ["hedge_spider", "hedge_spider"], redcap: ["bandit_cutthroat", "bandit_archer"],
  thornmother: ["briar_stalker"], old_mother_gloam: ["drowned_sailor", "drowned_sailor"], skarn: ["hill_ogre"], vyrnax: ["highland_griffon"],
  malgrith: ["bone_knight"], ignaros: ["wyrm_cultist", "wyrm_cultist"], cinder_wyrm: ["magma_drake"],
  first_flame: ["wyrmspawn"],
};

/** A two-handed melee weapon cleaves into the next creature for this share of the damage. */
export const CleaveShare = 0.5;

// ------------------------------------------------------------------ risk and reward

/** Each kill in your streak: more gold and drops, up to a cap. The streak ends when you bank your loot or are beaten. */
export const StreakBonusPerKill = 0.01;
export const MaxStreakBonus = 0.5;
/** Per level a monster is above your combat level: more XP, gold and drops, up to a cap. */
export const DangerBonusPerLevel = 0.04;
export const MaxDangerBonus = 0.6;
