// The spellbook beyond the first seven spells: more cantrips, attack spells of every damage type, and support spells
// (healing, buffs and control) that you set in support slots and that cast themselves when they're useful.
import { Ability } from "./basics";
import { SpellDef } from "./combat";
import type { GameContent } from "./content";
import { Condition, DamageType } from "./dnd";

export type SupportUse = "heal" | "buff" | "control";

export interface SpellExtra {
  type: DamageType;
  sigil?: string;
  /** Attack spells: hits everyone in the fight. */
  area?: boolean;
  /** Attack spells: a condition the target gets on a failed save (or on a hit for attack-roll spells). */
  inflicts?: { condition: Condition; seconds: number; save?: Ability };
  /** Attack spells: chance to leave the type's lingering effect (default 15% cantrips, 30% others, 40% area). */
  dotChance?: number;
  /** Attack spells: heal this share of the damage dealt. */
  drain?: number;
  /** Support spells: what it does and when it's cast. */
  use?: SupportUse;
  /** Heals: HP restored as dice per 10 Magic levels; casts below this share of HP. */
  healDicePer10?: number;
  healShare?: number;
  below?: number;
  /** Buffs: seconds it lasts. */
  seconds?: number;
  /** Control: condition (or a stun for this many monster attacks) on a failed save; only below this monster level. */
  control?: { condition?: Condition; seconds?: number; stun?: number; save: Ability; maxLevel?: number };
}

/** Extra rules for every spell, the original seven included. */
export const SpellExtras: Record<string, SpellExtra> = {
  ember_bolt: { type: DamageType.Fire },
  arcane_darts: { type: DamageType.Force },
  frost_lance: { type: DamageType.Cold },
  searing_rays: { type: DamageType.Fire, dotChance: 0.4 },
  thunderburst: { type: DamageType.Lightning, area: true, inflicts: { condition: Condition.Prone, seconds: 4 } },
  firestorm: { type: DamageType.Fire, area: true, dotChance: 1 },
  starfall: { type: DamageType.Radiant, area: true },
  // cantrips
  poison_spray: { type: DamageType.Poison },
  chill_touch: { type: DamageType.Necrotic },
  shocking_grasp: { type: DamageType.Lightning },
  // attack spells
  guiding_bolt: { type: DamageType.Radiant, sigil: "arcane_sigil", inflicts: { condition: Condition.Blinded, seconds: 3 } },
  ray_of_sickness: { type: DamageType.Poison, sigil: "arcane_sigil", inflicts: { condition: Condition.Poisoned, seconds: 6, save: Ability.Constitution } },
  vampiric_touch: { type: DamageType.Necrotic, sigil: "frost_sigil", drain: 0.5 },
  lightning_bolt: { type: DamageType.Lightning, sigil: "storm_sigil", area: true },
  blight: { type: DamageType.Necrotic, sigil: "storm_sigil" },
  ice_storm: { type: DamageType.Cold, sigil: "frost_sigil", area: true, inflicts: { condition: Condition.Prone, seconds: 3 } },
  cone_of_cold: { type: DamageType.Cold, sigil: "frost_sigil", area: true },
  chain_lightning: { type: DamageType.Lightning, sigil: "storm_sigil", area: true },
  disintegrate: { type: DamageType.Force, sigil: "star_sigil" },
  sunburst: { type: DamageType.Radiant, sigil: "star_sigil", area: true, inflicts: { condition: Condition.Blinded, seconds: 6 } },
  meteor_swarm: { type: DamageType.Fire, sigil: "star_sigil", area: true },
  // support: healing
  cure_wounds: { type: DamageType.Force, sigil: "arcane_sigil", use: "heal", healDicePer10: 2, below: 0.5 },
  mass_heal: { type: DamageType.Force, sigil: "star_sigil", use: "heal", healShare: 0.4, below: 0.4 },
  // support: buffs
  shield_of_faith: { type: DamageType.Force, sigil: "arcane_sigil", use: "buff", seconds: 30 },
  mirror_image: { type: DamageType.Force, sigil: "arcane_sigil", use: "buff", seconds: 60 },
  haste: { type: DamageType.Force, sigil: "storm_sigil", use: "buff", seconds: 20 },
  stoneskin: { type: DamageType.Force, sigil: "storm_sigil", use: "buff", seconds: 30 },
  // support: control
  sleep: { type: DamageType.Force, sigil: "arcane_sigil", use: "control", control: { stun: 2, save: Ability.Wisdom, maxLevel: 50 } },
  web: { type: DamageType.Force, sigil: "arcane_sigil", use: "control", control: { condition: Condition.Restrained, seconds: 8, save: Ability.Dexterity } },
  blindness: { type: DamageType.Force, sigil: "arcane_sigil", use: "control", control: { condition: Condition.Blinded, seconds: 10, save: Ability.Constitution } },
  fear: { type: DamageType.Force, sigil: "storm_sigil", use: "control", control: { condition: Condition.Frightened, seconds: 10, save: Ability.Wisdom } },
  hold_monster: { type: DamageType.Force, sigil: "star_sigil", use: "control", control: { stun: 3, save: Ability.Wisdom } },
};

/** Chance an attack spell leaves its lingering effect (burning, frostbite, shock...) on the target. */
export function spellDotChance(s: SpellDef): number {
  if (s.support) return 0;
  const x = SpellExtras[s.id];
  if (x?.dotChance !== undefined) return x.dotChance;
  return s.isCantrip ? 0.15 : x?.area ? 0.4 : 0.3;
}

/** Seconds before a control spell is tried again on the same fight after it's cast. */
export const ControlRetrySeconds = 8;
/** Mirror Image: images made, and the chance an attack hits an image instead of you. */
export const MirrorImages = 3;
export const MirrorImageChance = 0.4;

export function addSpellbook(c: GameContent): void {
  const sp = (init: Partial<SpellDef>) => {
    const s = c.spells.add(new SpellDef(init));
    const sigil = SpellExtras[s.id]?.sigil;
    if (sigil) {
      s.sigil = sigil;
      s.description += ` Uses 1 ${c.items.get(sigil)?.name.toLowerCase() ?? sigil} per cast.`;
    }
    return s;
  };
  // Cantrips: free, no sigils, a die more at Magic 30, 60 and 90.
  sp({ id: "poison_spray", name: "Poison Spray", level: 3, mana: 0, diceCount: 1, diceSides: 12, saveNegates: true, description: "Cantrip. A puff of poison: the target makes a Constitution save or takes the damage." });
  sp({ id: "chill_touch", name: "Chill Touch", level: 6, mana: 0, diceCount: 1, diceSides: 8, description: "Cantrip. A ghostly hand of necrotic cold (spell attack)." });
  sp({ id: "shocking_grasp", name: "Shocking Grasp", level: 9, mana: 0, diceCount: 1, diceSides: 8, description: "Cantrip. Lightning from your hand (spell attack); the target's next attack is delayed half a second." });
  // Attack spells.
  sp({ id: "guiding_bolt", name: "Guiding Bolt", level: 15, mana: 5, diceCount: 4, diceSides: 6, description: "A flash of radiant light (spell attack). The target glows: your attacks have advantage against it for 3 seconds." });
  sp({ id: "ray_of_sickness", name: "Ray of Sickness", level: 18, mana: 5, diceCount: 2, diceSides: 8, perHitBonus: 2, description: "A sickly green ray (spell attack). The target makes a Constitution save or is poisoned for 6 seconds." });
  sp({ id: "vampiric_touch", name: "Vampiric Touch", level: 30, mana: 8, diceCount: 3, diceSides: 6, perHitBonus: 2, description: "Necrotic touch (spell attack): you heal half the damage it deals." });
  sp({ id: "lightning_bolt", name: "Lightning Bolt", level: 40, mana: 14, diceCount: 8, diceSides: 6, saveForHalf: true, description: "A line of lightning through everything in the fight. Save for half." });
  sp({ id: "blight", name: "Blight", level: 52, mana: 18, diceCount: 8, diceSides: 8, saveForHalf: true, description: "Drains the life from one target: necrotic damage, Constitution save for half. Plants are weak to it." });
  sp({ id: "ice_storm", name: "Ice Storm", level: 56, mana: 20, diceCount: 7, diceSides: 8, saveForHalf: true, description: "Hail hammers everything in the fight; a failed save also knocks the target prone. Save for half." });
  sp({ id: "cone_of_cold", name: "Cone of Cold", level: 66, mana: 26, diceCount: 10, diceSides: 8, saveForHalf: true, description: "A blast of killing cold over everything in the fight. Save for half." });
  sp({ id: "chain_lightning", name: "Chain Lightning", level: 72, mana: 30, diceCount: 9, diceSides: 8, description: "A bolt that leaps from foe to foe (spell attack on your target; it hits everything in the fight)." });
  sp({ id: "disintegrate", name: "Disintegrate", level: 76, mana: 32, diceCount: 10, diceSides: 6, perHitBonus: 40, saveNegates: true, description: "A thin green ray: 10d6 + 40 force damage, or nothing at all on a successful Dexterity save." });
  sp({ id: "sunburst", name: "Sunburst", level: 86, mana: 40, diceCount: 12, diceSides: 6, saveForHalf: true, description: "Brilliant sunlight over everything in the fight; a failed save also blinds. Save for half." });
  sp({ id: "meteor_swarm", name: "Meteor Swarm", level: 95, mana: 50, diceCount: 20, diceSides: 6, saveForHalf: true, description: "Blazing orbs of fire crash down on everything in the fight. Save for half." });
  // Support spells: set them in your support slots; each casts itself when it's useful, using your turn.
  const sup = (init: Partial<SpellDef>) => sp({ diceCount: 0, diceSides: 0, support: true, ...init });
  sup({ id: "cure_wounds", name: "Cure Wounds", level: 6, mana: 4, description: "Heal 2d8 per 10 Magic levels + your spellcasting modifier. Cast when you're under half HP (before food, once it heals at least 15% of your HP)." });
  sup({ id: "shield_of_faith", name: "Shield of Faith", level: 12, mana: 4, description: "+2 Armor Class for 30 seconds. Cast whenever it's not up in a fight." });
  sup({ id: "sleep", name: "Sleep", level: 12, mana: 4, description: "The target makes a Wisdom save or falls asleep, missing its next 2 attacks. Only works on creatures below level 50." });
  sup({ id: "web", name: "Web", level: 25, mana: 6, description: "Sticky webs: the target makes a Dexterity save or is restrained for 8 seconds." });
  sup({ id: "blindness", name: "Blindness", level: 32, mana: 7, description: "The target makes a Constitution save or is blinded for 10 seconds." });
  sup({ id: "mirror_image", name: "Mirror Image", level: 38, mana: 8, description: "Three illusory copies of you for a minute: each attack has a 40% chance to hit an image instead, until they're gone." });
  sup({ id: "fear", name: "Fear", level: 45, mana: 10, description: "The target makes a Wisdom save or is frightened for 10 seconds." });
  sup({ id: "haste", name: "Haste", level: 50, mana: 12, description: "+30% attack speed for 20 seconds." });
  sup({ id: "stoneskin", name: "Stoneskin", level: 58, mana: 14, description: "Your skin turns hard as stone: you take 15% less damage for 30 seconds." });
  sup({ id: "hold_monster", name: "Hold Monster", level: 62, mana: 16, description: "The target makes a Wisdom save or is paralysed, missing its next 3 attacks." });
  sup({ id: "mass_heal", name: "Heal", level: 75, mana: 25, description: "A surge of healing: 40% of your max HP. Cast when you're under 40% HP, or at your auto-eat line (before food)." });
}
