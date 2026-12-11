// Weapon kinds and their D&D properties, Battle Master maneuvers and reactions.
import { Ability, EquipSlot, ItemDef, ItemType, SkillId, ToolType } from "./basics";
import { CombatStyle } from "./combat";
import type { GameContent } from "./content";
import { Metals, bonus, weaponDice } from "./content";
import { DamageType, ElementalGear } from "./dnd";
import { CreatureFamily } from "./slayer";

// ------------------------------------------------------------------ properties

export type WeaponProp = "finesse" | "light" | "heavy" | "versatile" | "reach";
export type DamageKind = "slashing" | "piercing" | "bludgeoning";

export const PropText: Record<WeaponProp, string> = {
  finesse: "Finesse: uses the better of your Strength and Dexterity to hit and for damage.",
  light: "Light: with your off-hand free, a quick second jab (1 weapon die, no modifier) a third of the time.",
  heavy: "Heavy: a critical hit rolls the weapon's dice once more. Small folk (halflings, gnomes) take -2 to hit with it.",
  versatile: "Versatile: one die size bigger with your off-hand free (no shield).",
  reach: "Reach: you strike first. Each new foe's first attack comes 1.5 seconds later.",
};

/** Each damage kind does 15% more to these kinds of creature. */
export const KindStrongVs: Record<DamageKind, CreatureFamily[]> = {
  slashing: ["Plant", "Humanoid", "Goblinoid"],
  piercing: ["Beast", "Vermin", "Dragon"],
  bludgeoning: ["Undead", "Construct", "Elemental", "Giant"],
};
export const KindBonus = 0.15;

interface Kind { props: WeaponProp[]; kind: DamageKind }
/** Weapon properties by item id suffix (the metal or wood prefix doesn't matter). */
const KindBySuffix: Record<string, Kind> = {
  sword: { props: ["versatile"], kind: "slashing" },
  greatsword: { props: ["heavy"], kind: "slashing" },
  dagger: { props: ["finesse", "light"], kind: "piercing" },
  rapier: { props: ["finesse"], kind: "piercing" },
  spear: { props: ["reach", "versatile"], kind: "piercing" },
  warhammer: { props: ["versatile"], kind: "bludgeoning" },
  maul: { props: ["heavy"], kind: "bludgeoning" },
  shortbow: { props: [], kind: "piercing" },
  longbow: { props: ["heavy", "reach"], kind: "piercing" },
  pickaxe: { props: [], kind: "piercing" },
  hatchet: { props: ["light"], kind: "slashing" },
};
const KindById: Record<string, Kind> = {
  cold_iron_dagger: { props: ["finesse", "light"], kind: "piercing" },
  skarnhammer: { props: ["heavy"], kind: "bludgeoning" },
  grimtooth_cleaver: { props: ["heavy"], kind: "slashing" },
  wyrmfang: { props: ["finesse"], kind: "piercing" },
  flamebrand: { props: ["versatile"], kind: "slashing" },
  thornweave_longbow: { props: ["heavy", "reach"], kind: "piercing" },
};

function baseId(def: ItemDef): string {
  return def.id.replace(/^(cursed_|unid_)/, "").replace(/_(imbued|plus\d)$/, "");
}

/** A weapon's properties and damage kind (null: unarmed or not a weapon). */
export function weaponKind(def: ItemDef | null): Kind | null {
  if (!def) return null;
  const id = baseId(def);
  if (KindById[id]) return KindById[id];
  const suffix = Object.keys(KindBySuffix).find(s => id.endsWith("_" + s));
  if (suffix) return KindBySuffix[suffix];
  if (def.style === CombatStyle.Melee) return { props: def.twoHanded ? ["heavy"] : [], kind: "slashing" };
  if (def.style === CombatStyle.Ranged) return { props: [], kind: "piercing" };
  return null;
}

export function hasProp(def: ItemDef | null, p: WeaponProp): boolean {
  return !!weaponKind(def)?.props.includes(p);
}

/** One line for item tooltips and the wiki. */
export function weaponPropsText(def: ItemDef): string {
  const k = weaponKind(def);
  if (!k || def.style === CombatStyle.Magic || def.style === CombatStyle.None) return "";
  const props = k.props.map(p => p[0].toUpperCase() + p.slice(1));
  return `${k.kind[0].toUpperCase() + k.kind.slice(1)}${props.length ? " · " + props.join(", ") : ""}`;
}

// ------------------------------------------------------------------ new weapons

interface NewKind { key: string; name: string; icon: string; bars: number; offset: number; attack: number; seconds: number; sides: number;
  twoHanded?: boolean; tierUp?: boolean; ability?: Ability; text: string }
const NewMelee: NewKind[] = [
  { key: "dagger", name: "dagger", icon: "Dg", bars: 1, offset: 1, attack: 4, seconds: 1.8, sides: -2, ability: Ability.Dexterity, text: "A quick blade" },
  { key: "rapier", name: "rapier", icon: "Rp", bars: 2, offset: 5, attack: 5, seconds: 2.4, sides: 0, ability: Ability.Dexterity, text: "A slender duelling blade" },
  { key: "spear", name: "spear", icon: "Sp", bars: 2, offset: 3, attack: 6, seconds: 2.4, sides: -2, ability: Ability.Strength, text: "A long spear" },
  { key: "warhammer", name: "warhammer", icon: "WH", bars: 2, offset: 4, attack: 6, seconds: 2.6, sides: 0, ability: Ability.Constitution, text: "A crushing hammer" },
  { key: "maul", name: "maul", icon: "Ml", bars: 4, offset: 9, attack: 9, seconds: 3.2, sides: 0, twoHanded: true, tierUp: true, ability: Ability.Strength, text: "A huge two-handed hammer" },
];
const Woods: [string, string, number, number][] = [
  ["birch", "Birch", 1, 8], ["ash", "Ash", 2, 22], ["cedar", "Cedar", 3, 37], ["ironwood", "Ironwood", 4, 52], ["duskwood", "Duskwood", 5, 68], ["glimmerwood", "Glimmerwood", 6, 86],
];

export function addWeapons(c: GameContent): void {
  for (const m of Metals) {
    for (const k of NewMelee) {
      c.addForged(m, k.key, k.name, k.icon, EquipSlot.MainHand, k.bars, k.offset, k.attack * m.tier, 0, ToolType.None);
      const def = c.items.get(m.key + "_" + k.key)!;
      [def.diceCount, def.diceSides] = weaponDice(k.tierUp ? Math.min(6, m.tier + 1) : m.tier);
      if (k.tierUp && m.tier === 6) def.diceSides += 2;
      def.diceSides = Math.max(4, def.diceSides + k.sides);
      def.attackSeconds = k.seconds;
      def.twoHanded = !!k.twoHanded;
      def.abilityBonus = m.tier >= 3 && k.ability !== undefined ? bonus(k.ability, m.tier - 2) : null;
      def.description = `${k.text}: ${def.diceCount}d${def.diceSides}, ${k.seconds}s. ${weaponKind(def)!.props.map(p => PropText[p]).join(" ")}`;
      // Elemental metals add their dice like the sword (one-handed) or greatsword (two-handed).
      const like = ElementalGear[`${m.key}_${k.twoHanded ? "greatsword" : "sword"}`];
      if (like) ElementalGear[def.id] = like;
    }
  }
  // Longbows: heavier, slower and longer-ranged than shortbows.
  for (const [key, name, tier, level] of Woods) {
    const short = c.items.get(`${key}_shortbow`);
    if (!short) continue;
    const def = new ItemDef({
      id: `${key}_longbow`, name: `${name} longbow`, icon: "LB", type: ItemType.Weapon, tier, value: 30 * tier,
      slot: EquipSlot.MainHand, twoHanded: true, ranged: true, attack: Math.round(short.attack * 1.25),
      style: CombatStyle.Ranged, attackSeconds: 2.6,
      hasSkillRequirement: true, requiredSkill: SkillId.Archery, requiredSkillLevel: short.requiredSkillLevel + 3,
    });
    [def.diceCount, def.diceSides] = weaponDice(Math.min(6, tier + 1));
    def.abilityBonus = short.abilityBonus;
    def.description = `A tall two-handed bow: ${def.diceCount}d${def.diceSides}, 2.6s. Needs arrows. ${PropText.heavy} ${PropText.reach}`;
    c.items.add(def);
    c.activity(`fletch_${def.id}`, `Fletch ${def.name.toLowerCase()}`, SkillId.Fletching, level, 3.0, 3 * tier * 12, [{ itemId: `${key}_logs`, count: 2 }], [{ itemId: def.id, count: 1 }]);
  }
  // Older weapons get their properties into their descriptions.
  for (const d of c.items.all) {
    if (d.slot !== EquipSlot.MainHand || d.style === CombatStyle.Magic || d.style === CombatStyle.None || d.tool !== ToolType.None) continue;
    const k = weaponKind(d);
    if (!k || NewMelee.some(n => d.id.endsWith("_" + n.key)) || d.id.endsWith("_longbow") && !d.id.startsWith("thornweave")) continue;
    if (k.props.length) d.description += " " + k.props.map(p => PropText[p]).join(" ");
  }
}

// ------------------------------------------------------------------ maneuvers

export interface ManeuverDef { id: string; name: string; meleeOnly: boolean; text: string }
export const Maneuvers: ManeuverDef[] = [
  { id: "precision", name: "Precision Attack", meleeOnly: false, text: "When you miss, add a superiority die to the attack roll; if that's enough, it hits." },
  { id: "trip", name: "Trip Attack", meleeOnly: true, text: "On a hit, add the die to damage; the target makes a Strength save or falls prone (your attacks get advantage)." },
  { id: "disarm", name: "Disarming Attack", meleeOnly: false, text: "On a hit, add the die to damage; the target makes a Strength save or is disarmed for 8 seconds (its hits do 40% less)." },
  { id: "push", name: "Pushing Attack", meleeOnly: true, text: "On a hit, add the die to damage; the target makes a Strength save or is shoved back and its next attack comes 1.5 seconds later." },
  { id: "menace", name: "Menacing Attack", meleeOnly: false, text: "On a hit, add the die to damage; the target makes a Wisdom save or is frightened for 8 seconds." },
  { id: "sweep", name: "Sweeping Attack", meleeOnly: true, text: "On a hit, the die's damage also hits another creature in the fight (twice the die against a pack)." },
];
/** Seconds for one superiority die to come back during a fight (all come back between fights). */
export const SuperiorityRecharge = 15;
export const DisarmedSeconds = 8;
export const DisarmedDamage = 0.6;

// ------------------------------------------------------------------ reactions

export interface ReactionDef { id: string; name: string; text: string }
export const Reactions: ReactionDef[] = [
  { id: "parry", name: "Parry", text: "With a finesse weapon: when a hit would land, add your proficiency bonus to your AC against it." },
  { id: "riposte", name: "Riposte", text: "With a melee weapon: when a foe misses you, strike back at once and add a superiority die." },
  { id: "arcane_deflection", name: "Arcane Deflection", text: "Magic 15, 3 mana: when a hit would land, +5 AC against it." },
  { id: "cutting_words", name: "Cutting Words", text: "Bards: when a hit would land, take a Bardic die (d6, d8 at level 30, d10 at 60) off the attack roll." },
  { id: "hellish_rebuke", name: "Hellish Rebuke", text: "Tieflings and warlocks, 4 mana: when hit, 2d10 fire back (+1d10 per 30 Magic), Dexterity save for half." },
];
/** A reaction comes back after this many seconds (one per round). */
export const ReactionSeconds = 6;

export const DamageTypeOfReaction: Record<string, DamageType> = { hellish_rebuke: DamageType.Fire };
