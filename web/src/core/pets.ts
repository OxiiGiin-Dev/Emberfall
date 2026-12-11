// Pets: rare companions from skilling, slayer, bosses and dungeons. Each one you own gives a small permanent bonus.
import { SkillId } from "./basics";
import { PassiveStat } from "./feats";
import type { HouseBonus } from "./house";

export type PetSource =
  | { kind: "skill"; skill: SkillId }
  | { kind: "monster"; id: string; chance: number }
  | { kind: "dungeon"; id: string; chance: number }
  | { kind: "slayer"; chance: number };

export interface PetDef {
  id: string;
  name: string;
  description: string;
  source: PetSource;
  bonuses: HouseBonus[];
}

/** Skilling pets: about one per 40 hours of a skill (the chance scales with how long each action takes). */
export const SkillPetHours = 40;

const speed = (skill: SkillId, value: number): HouseBonus => ({ kind: "skillSpeed", skill, value });
const xp = (skill: SkillId, value: number): HouseBonus => ({ kind: "skillXp", skill, value });
const stat = (s: PassiveStat, value: number): HouseBonus => ({ kind: "stat", stat: s, value });
const skill = (s: SkillId): PetSource => ({ kind: "skill", skill: s });

export const Pets: readonly PetDef[] = [
  { id: "rocky", name: "Rocky", description: "A pebble that follows you around. It might be a golem.", source: skill(SkillId.Mining), bonuses: [speed(SkillId.Mining, 0.03)] },
  { id: "sprout", name: "Sprout", description: "A twig sprite who hums while you chop.", source: skill(SkillId.Woodcutting), bonuses: [speed(SkillId.Woodcutting, 0.03)] },
  { id: "bubbles", name: "Bubbles", description: "A river otter with opinions about fish.", source: skill(SkillId.Fishing), bonuses: [speed(SkillId.Fishing, 0.03)] },
  { id: "patch", name: "Patch", description: "A fox kit who knows every trail.", source: skill(SkillId.Hunter), bonuses: [speed(SkillId.Hunter, 0.03)] },
  { id: "burrow", name: "Burrow", description: "A mole who aerates your patches for free.", source: skill(SkillId.Farming), bonuses: [{ kind: "growth", value: 0.03 }] },
  { id: "clinker", name: "Clinker", description: "An ember salamander that naps in the forge.", source: skill(SkillId.Smithing), bonuses: [speed(SkillId.Smithing, 0.03)] },
  { id: "quill", name: "Quill", description: "An owlet who sorts your feathers.", source: skill(SkillId.Fletching), bonuses: [speed(SkillId.Fletching, 0.03)] },
  { id: "morsel", name: "Morsel", description: "A kitchen cat. Mostly supervises.", source: skill(SkillId.Cooking), bonuses: [xp(SkillId.Cooking, 0.03)] },
  { id: "glint", name: "Glint", description: "A magpie with an eye for anything shiny.", source: skill(SkillId.Crafting), bonuses: [stat(PassiveStat.RareFind, 0.05)] },
  { id: "toadstool", name: "Toadstool", description: "A warty toad who sits in your cauldron.", source: skill(SkillId.Herblore), bonuses: [{ kind: "potion", value: 0.05 }] },
  { id: "kindle", name: "Kindle", description: "A fire beetle, warm to the touch.", source: skill(SkillId.Firemaking), bonuses: [xp(SkillId.Firemaking, 0.03)] },
  { id: "flicker", name: "Flicker", description: "A tiny wisp of living sigil-light.", source: skill(SkillId.Sigilcraft), bonuses: [speed(SkillId.Sigilcraft, 0.03)] },
  { id: "chip", name: "Chip", description: "A beaver. It insists on helping.", source: skill(SkillId.Construction), bonuses: [speed(SkillId.Construction, 0.03)] },
  { id: "shadow", name: "Shadow", description: "A ferret with very light paws.", source: skill(SkillId.Thieving), bonuses: [stat(PassiveStat.GoldFind, 0.05)] },
  { id: "dash", name: "Dash", description: "A hare who always wins.", source: skill(SkillId.Agility), bonuses: [speed(SkillId.Agility, 0.03)] },
  { id: "halo", name: "Halo", description: "A cherub who hums hymns, badly.", source: skill(SkillId.Prayer), bonuses: [{ kind: "prayerDrain", value: 0.05 }] },
  { id: "fang", name: "Fang", description: "A wolf pup that tracks your quarry.", source: { kind: "slayer", chance: 1 / 60 }, bonuses: [stat(PassiveStat.DamagePct, 0.02)] },
  { id: "grub", name: "Grub", description: "Gnasher's pet beetle. It came willingly.", source: { kind: "dungeon", id: "goblin_warren", chance: 1 / 40 }, bonuses: [stat(PassiveStat.GoldFind, 0.03)] },
  { id: "wick", name: "Wick", description: "A candle flame from the Sunken Crypt that won't go out.", source: { kind: "dungeon", id: "sunken_crypt", chance: 1 / 40 }, bonuses: [xp(SkillId.Prayer, 0.03)] },
  { id: "snowball", name: "Snowball", description: "A frost-giant pup. Already huge.", source: { kind: "dungeon", id: "stormpeak_hold", chance: 1 / 40 }, bonuses: [stat(PassiveStat.ArmorClass, 1)] },
  { id: "cinderling", name: "Cinderling", description: "An ember from the Matron's flame, with eyes.", source: { kind: "dungeon", id: "cinder_depths", chance: 1 / 40 }, bonuses: [stat(PassiveStat.SpellDamage, 1), stat(PassiveStat.MeleeDamage, 1), stat(PassiveStat.ArcheryDamage, 1)] },
  { id: "wyrmling", name: "Wyrmling", description: "A baby Cinder Wyrm. Mind your eyebrows.", source: { kind: "monster", id: "cinder_wyrm", chance: 1 / 150 }, bonuses: [stat(PassiveStat.DamageReduction, 0.02), stat(PassiveStat.DamagePct, 0.02)] },
];

export function describePetSource(s: PetSource, name: (kind: string, id: string) => string): string {
  switch (s.kind) {
    case "skill": return `Found while training ${name("skill", String(s.skill))} (rare)`;
    case "monster": return `1 in ${Math.round(1 / s.chance)} from ${name("monster", s.id)}`;
    case "dungeon": return `1 in ${Math.round(1 / s.chance)} clears of ${name("dungeon", s.id)}`;
    case "slayer": return `1 in ${Math.round(1 / s.chance)} finished slayer tasks`;
  }
}
