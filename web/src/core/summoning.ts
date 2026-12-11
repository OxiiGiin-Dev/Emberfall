// Summoning: infuse pouches from charms, spirit shards and an ingredient, then summon a familiar that fights beside you
// or helps with a skill. One familiar at a time; each pouch lasts a while, and you can have it re-summoned automatically.
import { SkillId } from "./basics";

export type FamiliarRole = "attacker" | "tank" | "healer" | "skill";

export interface FamiliarDef {
  id: string;
  name: string;
  level: number;
  role: FamiliarRole;
  /** Pouch recipe: a charm, spirit shards and one secondary ingredient. */
  charm: string;
  shards: number;
  secondary: string;
  /** Summoning XP for infusing one pouch (summoning it gives a tenth of this). */
  xp: number;
  /** Minutes one pouch lasts. */
  minutes: number;
  description: string;
  /** Combat: damage dice and flat bonus per hit, seconds between actions, and fire damage or not. */
  dice?: [number, number];
  every?: number;
  fire?: boolean;
  /** Tanks: share of attacks aimed at you that they take instead. */
  guard?: number;
  /** Healers: dice healed when you're under 75% HP; the phoenix also gets you up when you go down. */
  heal?: [number, number];
  revives?: boolean;
  /** Skilling: which skills it helps, how much faster, and the chance of one extra item per action. */
  skills?: SkillId[];
  speed?: number;
  extra?: number;
}

const f = (x: FamiliarDef) => x;
export const Familiars: readonly FamiliarDef[] = [
  f({ id: "spark_sprite", name: "Spark sprite", level: 1, role: "skill", charm: "ember_charm", shards: 4, secondary: "ashes", xp: 6, minutes: 10,
    skills: [SkillId.Firemaking, SkillId.Cooking], speed: 0.08, extra: 0, description: "A crackling mote that keeps fires hot: faster Firemaking and Cooking." }),
  f({ id: "burrow_rat", name: "Burrow rat", level: 4, role: "attacker", charm: "ember_charm", shards: 7, secondary: "bones", xp: 10, minutes: 12,
    dice: [1, 4], every: 3, description: "Small, angry and all teeth. Nibbles at whatever you're fighting." }),
  f({ id: "moss_hound", name: "Moss hound", level: 10, role: "tank", charm: "moss_charm", shards: 12, secondary: "wolf_fang", xp: 18, minutes: 15,
    dice: [1, 4], every: 4, guard: 0.25, description: "A shaggy guard dog of moss and bark. Throws itself in front of a quarter of the blows aimed at you." }),
  f({ id: "rockburrow_mole", name: "Rockburrow mole", level: 16, role: "skill", charm: "ember_charm", shards: 15, secondary: "iron_ore", xp: 25, minutes: 15,
    skills: [SkillId.Mining], speed: 0.1, extra: 0.1, description: "Digs alongside you: faster Mining and a 10% chance of an extra ore." }),
  f({ id: "glimmer_wisp", name: "Glimmer wisp", level: 23, role: "healer", charm: "moss_charm", shards: 20, secondary: "glowmoth_wings", xp: 35, minutes: 20,
    heal: [1, 8], every: 6, description: "A soft light that knits wounds: heals you every 6s when you're hurt." }),
  f({ id: "barkback_beetle", name: "Barkback beetle", level: 28, role: "skill", charm: "moss_charm", shards: 25, secondary: "ash_logs", xp: 45, minutes: 20,
    skills: [SkillId.Woodcutting], speed: 0.12, extra: 0.1, description: "Chews through trunks: faster Woodcutting and a 10% chance of an extra log." }),
  f({ id: "river_otter", name: "River otter spirit", level: 34, role: "skill", charm: "frost_charm", shards: 30, secondary: "raw_pike", xp: 55, minutes: 20,
    skills: [SkillId.Fishing, SkillId.Hunter], speed: 0.12, extra: 0.08, description: "Herds fish and flushes game: faster Fishing and Hunter, 8% chance of an extra catch." }),
  f({ id: "thornclaw_lynx", name: "Thornclaw lynx", level: 40, role: "attacker", charm: "frost_charm", shards: 35, secondary: "boar_tusk", xp: 70, minutes: 25,
    dice: [1, 8], every: 3, description: "A silent hunter with thorns for claws." }),
  f({ id: "ironshell_tortoise", name: "Ironshell tortoise", level: 47, role: "tank", charm: "frost_charm", shards: 40, secondary: "troll_hide", xp: 85, minutes: 25,
    dice: [1, 6], every: 4, guard: 0.35, description: "A walking wall. Takes over a third of the blows aimed at you." }),
  f({ id: "pack_mule", name: "Pack mule spirit", level: 52, role: "skill", charm: "moss_charm", shards: 40, secondary: "plank", xp: 90, minutes: 30,
    skills: [SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing, SkillId.Hunter, SkillId.Farming], speed: 0.06, extra: 0.05,
    description: "Carries the load: a little faster at every gathering skill." }),
  f({ id: "hearth_salamander", name: "Hearth salamander", level: 60, role: "skill", charm: "shadow_charm", shards: 50, secondary: "salamander_scale", xp: 110, minutes: 30,
    skills: [SkillId.Smithing, SkillId.Crafting, SkillId.Construction], speed: 0.12, extra: 0, description: "Keeps the forge white-hot: faster Smithing, Crafting and Construction." }),
  f({ id: "dusk_raven", name: "Dusk raven", level: 68, role: "skill", charm: "shadow_charm", shards: 55, secondary: "glowmoth_wings", xp: 130, minutes: 30,
    skills: [SkillId.Thieving, SkillId.Agility], speed: 0.12, extra: 0.05, description: "A thief's best friend: faster Thieving and Agility." }),
  f({ id: "cinder_hound", name: "Cinder hound", level: 75, role: "attacker", charm: "shadow_charm", shards: 60, secondary: "drake_scale", xp: 150, minutes: 30,
    dice: [2, 6], every: 3, fire: true, description: "Its bite burns: fire damage every 3s." }),
  f({ id: "stoneheart_golem", name: "Stoneheart golem", level: 83, role: "tank", charm: "shadow_charm", shards: 70, secondary: "marble", xp: 175, minutes: 35,
    dice: [2, 6], every: 4, guard: 0.4, description: "Half the mountain, on legs. Takes 40% of the blows aimed at you." }),
  f({ id: "phoenix_hatchling", name: "Phoenix hatchling", level: 90, role: "healer", charm: "shadow_charm", shards: 80, secondary: "phoenix_bloom", xp: 200, minutes: 40,
    heal: [2, 8], every: 5, revives: true, description: "Heals you every 5s when hurt, and gets you back on your feet when you go down." }),
  f({ id: "wyrmling", name: "Wyrmling", level: 96, role: "attacker", charm: "shadow_charm", shards: 90, secondary: "wyrm_scale", xp: 230, minutes: 40,
    dice: [3, 6], every: 3, fire: true, description: "A baby wyrm with a grown-up temper: fire damage every 3s." }),
];

export const Charms: readonly { id: string; name: string; value: number; chance: number; minLevel: number }[] = [
  { id: "ember_charm", name: "Ember charm", value: 8, chance: 0.2, minLevel: 1 },
  { id: "moss_charm", name: "Moss charm", value: 15, chance: 0.1, minLevel: 8 },
  { id: "frost_charm", name: "Frost charm", value: 30, chance: 0.06, minLevel: 30 },
  { id: "shadow_charm", name: "Shadow charm", value: 60, chance: 0.04, minLevel: 55 },
];

export const pouchId = (familiarId: string) => familiarId + "_pouch";

/** Familiar HP: 20 + 5 per level, doubled for tanks. */
export function familiarMaxHp(def: FamiliarDef): number {
  return (20 + 5 * def.level) * (def.role === "tank" ? 2 : 1);
}

/** A knocked-out familiar gets up with this share of its HP when you spend a turn reviving it. */
export const FamiliarReviveShare = 0.25;
/** Share of attacks that go at a non-tank familiar instead of you. */
export const FamiliarTargetChance = 0.1;

/** Hire costs refunded when companions were replaced by summoning. */
export const LegacyCompanionRefund: Record<string, number> = { sellsword: 2000, acolyte: 4000, archer: 3000, apprentice: 5000 };
