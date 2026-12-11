// The balance pass, from the bot playthrough and rate tables (scripts/balance.ts, rates.ts, bosses.ts).
// Runs last inside addExpansion(), once every item, recipe and monster exists.
import { CombatStyle } from "./basics";
import { Ability, EquipSlot, ItemDef, ItemType, SkillId } from "./basics";
import { bonus } from "./content";
import { MonsterAbility, MonsterAbilityKind } from "./combat";
import { DotKind } from "./dots";
import { BossMechanics } from "./bosses";
import type { DropDef } from "./combat";
import type { GameContent } from "./content";

/** Prayer level needed to bury or offer each kind of bone (auto-offering also needs it). */
export const BoneLevels: Record<string, number> = {
  bones: 1, ashes: 1, big_bones: 10, heavy_bones: 25, giant_bones: 40, infernal_ashes: 40, ancient_bones: 55, wyrm_bones: 70,
};

/** The rare drop table: monsters of level 20+ get a small extra roll on it (elites more, bosses most). "gold" is coins. */
export const RareDropTable: { itemId: string; min: number; max: number; weight: number }[] = [
  { itemId: "uncut_lapis", min: 1, max: 2, weight: 30 }, { itemId: "uncut_jade", min: 1, max: 2, weight: 20 },
  { itemId: "gold", min: 20, max: 50, weight: 20 }, { itemId: "uncut_garnet", min: 1, max: 1, weight: 12 },
  { itemId: "dense_sigilstone", min: 5, max: 15, weight: 10 }, { itemId: "birds_nest", min: 1, max: 3, weight: 8 },
  { itemId: "uncut_opal", min: 1, max: 1, weight: 6 }, { itemId: "starmetal_ingot", min: 1, max: 2, weight: 4 },
  { itemId: "uncut_sunstone", min: 1, max: 1, weight: 2 }, { itemId: "emberheart_ingot", min: 1, max: 1, weight: 1 },
];

/** 100% drops besides bones, by creature: hides, scales, ore from constructs, ashes from spirits. */
const AlwaysDrops: Record<string, [string, number, number][]> = {
  field_rat: [["rough_hide", 1, 1]], ash_wolf: [["wolf_pelt", 1, 1]], briar_stalker: [["wolf_pelt", 1, 1]], frost_wolf: [["wolf_pelt", 1, 1]],
  thornback_boar: [["boar_hide", 1, 1]], cinder_bear: [["boar_hide", 1, 1]], bog_troll: [["troll_hide", 1, 1]], hill_ogre: [["troll_hide", 1, 1]],
  magma_drake: [["drake_scale", 1, 1]], elder_magma_drake: [["drake_scale", 2, 2]], sand_basilisk: [["drake_scale", 1, 1]],
  swamp_hydra: [["drake_scale", 1, 1]], ash_serpent: [["salamander_scale", 1, 1]], highland_griffon: [["raw_sailfish", 1, 1]],
  mudcrab: [["raw_sardine", 1, 1]], hedge_spider: [["flax", 1, 2]], scarecrow_husk: [["flax", 2, 4]], charred_treant: [["cedar_logs", 1, 3]],
  ironhide_golem: [["iron_ore", 2, 4]], obsidian_sentinel: [["starmetal_ore", 1, 2]], stone_giant: [["limestone", 2, 5]],
  cinder_giant: [["coal", 2, 4]], ember_sprite: [["ashes", 1, 1]], will_o_wisp: [["ashes", 1, 1]], dust_wraith: [["ashes", 1, 2]],
  sand_djinn: [["infernal_ashes", 1, 1]], lava_imp: [["infernal_ashes", 1, 1]], mountain_yeti: [["raw_venison", 1, 1]],
  mire_leech: [["raw_pike", 1, 1]], drowned_sailor: [["raw_carp", 1, 1]], molten_hound: [["raw_magmafin", 1, 1]],
  glass_colossus: [["infernal_ashes", 3, 3], ["uncut_opal", 1, 2]],
};

/** Damage over time on creatures' hits: [name, kind, chance, dice, sides, seconds, save]. Elites get the same, harder to resist. */
const CreatureDots: Record<string, [string, DotKind, number, number, number, number, Ability][]> = {
  briar_stalker: [["Raking claws", DotKind.Bleed, 0.25, 1, 4, 8, Ability.Dexterity]],
  cinder_bear: [["Mauling", DotKind.Bleed, 0.25, 1, 6, 8, Ability.Dexterity]],
  frost_wolf: [["Savage bite", DotKind.Bleed, 0.25, 1, 8, 8, Ability.Dexterity]],
  bone_knight: [["Rusted blade", DotKind.Bleed, 0.2, 1, 8, 10, Ability.Constitution]],
  ember_sprite: [["Cinders", DotKind.Burn, 0.3, 1, 4, 6, Ability.Dexterity]],
  lava_imp: [["Splash of magma", DotKind.Burn, 0.3, 2, 4, 6, Ability.Dexterity]],
  magma_drake: [["Clinging lava", DotKind.Burn, 0.3, 2, 6, 6, Ability.Dexterity]],
  molten_hound: [["Searing bite", DotKind.Burn, 0.3, 2, 6, 6, Ability.Constitution]],
  cinder_giant: [["Smouldering fists", DotKind.Burn, 0.25, 2, 8, 6, Ability.Constitution]],
  flamebound_archmage: [["Lingering flame", DotKind.Burn, 0.35, 3, 6, 8, Ability.Dexterity]],
  elder_magma_drake: [["Molten spittle", DotKind.Burn, 0.3, 3, 8, 8, Ability.Dexterity]],
  grimtooth: [["Jagged cleaver", DotKind.Bleed, 0.3, 1, 4, 8, Ability.Dexterity]],
  redcap: [["Serrated blades", DotKind.Bleed, 0.2, 1, 4, 6, Ability.Dexterity]],
  mossjaw: [["Clamping jaws", DotKind.Bleed, 0.3, 2, 4, 10, Ability.Strength]],
  malgrith: [["Ash burns", DotKind.Burn, 0.3, 3, 6, 8, Ability.Constitution]],
  ignaros: [["Soulfire", DotKind.Burn, 0.35, 3, 8, 8, Ability.Constitution]],
  cinder_wyrm: [["Wyrmflame", DotKind.Burn, 0.4, 4, 6, 10, Ability.Constitution]],
  ember_matron: [["Matron's cinders", DotKind.Burn, 0.35, 3, 8, 8, Ability.Constitution]],
  thane_frostmaw: [["Frostbite", DotKind.Bleed, 0.25, 2, 6, 8, Ability.Constitution]],
};

/** Sorts every drop into the 100%, main or tertiary table. */
function classifyDrops(c: GameContent): void {
  for (const m of c.monsters.all) {
    const base = m.eliteOf ?? m.id;
    for (const [itemId, min, max] of AlwaysDrops[base] ?? []) {
      if (!c.items.contains(itemId)) continue;
      const k = m.eliteOf ? 2 : 1;
      m.drops.unshift({ itemId, min: min * k, max: max * k, chance: 1 });
    }
    for (const d of m.drops as DropDef[]) {
      const def = c.items.get(d.itemId);
      const seed = c.seeds.some(s => s.id === d.itemId);
      const unique = !!def && def.slot !== EquipSlot.None && d.chance <= 0.15;
      d.table = d.chance >= 1 ? "always" : seed || unique || d.chance < 0.05 ? "tertiary" : "main";
    }
    m.mechanics = BossMechanics[m.id] ?? [];
    for (const [name, dot, chance, count, sides, seconds, save] of CreatureDots[base] ?? []) {
      m.abilities.push(new MonsterAbility({
        kind: MonsterAbilityKind.Poison, dot, name, chance, diceCount: count, diceSides: sides, seconds, save,
        dc: 10 + Math.floor(m.level / 6) + (m.eliteOf ? 2 : 0),
      }));
    }
  }
}

export function applyBalance(c: GameContent): void {
  for (const [id, icon, text] of [["ashes", "Ash", "Scatter them anywhere, or offer them at a shrine, for Prayer XP."],
    ["infernal_ashes", "IAs", "Ashes that still smoulder. Scatter or offer them for Prayer XP (Prayer 40)."]]) {
    const d = c.items.get(id)!;
    d.icon = icon;
    d.description = text;
  }
  classifyDrops(c);
  c.items.add(new ItemDef({
    id: "slayers_mask", name: "Slayer's mask", icon: "SMk", type: ItemType.Armour, tier: 4, value: 5000, slot: EquipSlot.Head, defense: 8,
    abilityBonus: bonus(Ability.Perception, 1), hasSkillRequirement: true, requiredSkill: SkillId.Slayer, requiredSkillLevel: 35,
    description: "A hunter's mask from the slayer masters. +10% damage and +2 to hit against your slayer task.",
  }));
  c.items.add(new ItemDef({
    id: "slayer_helm", name: "Slayer helm", icon: "SHm", type: ItemType.Armour, tier: 5, value: 12000, slot: EquipSlot.Head, defense: 12,
    abilityBonus: bonus(Ability.Perception, 1, Ability.Constitution, 1), hasSkillRequirement: true, requiredSkill: SkillId.Slayer, requiredSkillLevel: 55,
    description: "The Slayer's mask, wax earmuffs and ash respirator in one. Counts as all three: +10% damage and +2 to hit against your task, and protects against mire witches and the ash of the Wastes.",
  }));
  c.resource("birds_nest", "Bird's nest", "Nst", 40, "Knocked out of a tree. Search it (click it in the bank) for seeds, and now and then a gem or a trinket.", ItemType.Material);

  // Gathering: a little more XP early on.
  for (const a of c.activities.all) {
    if (!a.isGathering || ![SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing, SkillId.Hunter].includes(a.skill)) continue;
    a.xp = Math.round(a.xp * (a.level < 20 ? 1.3 : a.level < 40 ? 1.15 : 1));
  }

  // Agility was far slower than every other skill.
  for (const a of c.activities.forSkill(SkillId.Agility)) a.xp = Math.round(a.xp * 2.5);

  // Thieving out-earned everything late on.
  for (const a of c.activities.forSkill(SkillId.Thieving)) {
    if (!a.gold) continue;
    const f = a.level >= 50 ? 0.6 : a.level >= 30 ? 0.8 : 1;
    a.gold = [Math.round(a.gold[0] * f), Math.round(a.gold[1] * f)];
  }

  // Bones need Prayer levels.
  for (const [bone, level] of Object.entries(BoneLevels)) {
    const bury = c.activities.get("bury_" + bone);
    const offer = c.activities.get("offer_" + bone);
    if (bury) bury.level = level;
    if (offer) offer.level = Math.max(10, level);
  }

  // Made things are worth at least 15% more than what goes into them (two passes so chains settle).
  for (let pass = 0; pass < 3; pass++) {
    for (const a of c.activities.all) {
      if (a.isGathering || a.inputs.length === 0 || a.outputs.length !== 1) continue;
      const out = c.items.get(a.outputs[0].itemId);
      if (!out) continue;
      const cost = a.inputs.reduce((t, i) => t + (c.items.get(i.itemId)?.value ?? 0) * i.count, 0);
      const need = Math.ceil((cost * 1.15) / a.outputs[0].count);
      if (out.value < need) out.value = need;
    }
  }

  // Seeds cost about half of what an average harvest sells for.
  for (const s of c.seeds) {
    if (s.price <= 0) continue;
    const product = c.items.get(s.product);
    if (!product) continue;
    s.price = Math.max(1, Math.round(0.5 * ((s.yieldMin + s.yieldMax) / 2) * product.value));
  }

  // Staffs cast a little quicker: a mage's turn comes round as often as an archer's, give or take.
  for (const d of c.items.all) if (d.style === CombatStyle.Magic && d.slot === EquipSlot.MainHand) d.attackSeconds = Math.min(d.attackSeconds, 2.6);

  // Combat: bosses are real fights, and monsters hit harder the higher they are.
  for (const m of c.monsters.all) {
    m.toHit += Math.floor(m.level / 20);
    m.damageBonus += Math.floor(m.level / 12);
    // Normal monsters hit a little harder still from the mid game on: fights should be a risk.
    if (!m.isBoss) {
      m.damageBonus += Math.floor(m.level / 10);
      m.toHit += Math.floor(m.level / 30);
    }
    if (m.isBoss) {
      m.hitpoints = Math.round(m.hitpoints * 5);
      m.toHit += 1 + Math.floor(m.level / 25);
      if (m.level >= 40) m.diceCount += 1;
      m.damageBonus += Math.round(m.level / 14);
    }
  }
}
