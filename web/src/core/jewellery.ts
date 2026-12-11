// Jewellery in three settings (gold, moonsilver, emberheart), imbuing at the Sigilcraft altar, and the cape-slot
// quivers and sigil mantles that save arrows and sigils. Runs inside addExpansion() (the modules import each other).
import { Ability, CombatStyle, EquipSlot, ItemDef, ItemType, SkillId, SkillInfo } from "./basics";
import type { GameContent } from "./content";
import { Gems, a, bonus } from "./content";
import { PassiveStat, PassiveStats } from "./feats";

// ---------------------------------------------------------------------------- imbuing

export interface ImbueEffect {
  id: string;
  /** Goes after "of": "Garnet ring of Swiftness". */
  title: string;
  stat: PassiveStat;
  /** Stat value per point of imbue power (power runs from about 2 to 11). */
  perPower: number;
}

/** The effects an imbue can roll, all equally likely. */
export const ImbueEffects: readonly ImbueEffect[] = [
  { id: "swift", title: "Swiftness", stat: PassiveStat.AttackSpeed, perPower: 0.01 },
  { id: "ruin", title: "Ruin", stat: PassiveStat.CritDamage, perPower: 0.03 },
  { id: "might", title: "Might", stat: PassiveStat.DamagePct, perPower: 0.008 },
  { id: "warding", title: "Warding", stat: PassiveStat.DamageReduction, perPower: 0.006 },
  { id: "wind", title: "the Wind", stat: PassiveStat.Evasion, perPower: 0.005 },
  { id: "vigour", title: "Vigour", stat: PassiveStat.MaxHpPct, perPower: 0.01 },
  { id: "leech", title: "Leeching", stat: PassiveStat.HealOnKill, perPower: 0.005 },
  { id: "prospector", title: "the Prospector", stat: PassiveStat.GatherSpeed, perPower: 0.01 },
  { id: "artisan", title: "the Artisan", stat: PassiveStat.ProductionSpeed, perPower: 0.01 },
  { id: "insight", title: "Insight", stat: PassiveStat.XpPct, perPower: 0.006 },
  { id: "plenty", title: "Plenty", stat: PassiveStat.YieldChance, perPower: 0.008 },
  { id: "thrift", title: "Thrift", stat: PassiveStat.SaveMaterials, perPower: 0.006 },
  { id: "hunt", title: "the Hunt", stat: PassiveStat.DropChance, perPower: 0.02 },
  { id: "greed", title: "Greed", stat: PassiveStat.GoldFind, perPower: 0.03 },
  { id: "fortune", title: "Fortune", stat: PassiveStat.RareFind, perPower: 0.03 },
];

export interface ImbueCost {
  sigil: string;
  sigils: number;
  gold: number;
  level: number;
  xp: number;
}

/** Imbue power of a plain piece: its tier, +2 in moonsilver, +4 in emberheart. */
export function imbuePower(def: ItemDef): number {
  const extra = def.id.startsWith("emberheart_") ? 4 : def.id.startsWith("moonsilver_") ? 2 : 0;
  return Math.max(1, def.tier + extra);
}

/** What one imbue (or re-roll) of a piece with this power costs, and the Sigilcraft it needs. */
export function imbueCost(power: number): ImbueCost {
  const sigil = power <= 3 ? "arcane_sigil" : power <= 5 ? "frost_sigil" : power <= 7 ? "ember_sigil" : power <= 9 ? "storm_sigil" : "star_sigil";
  return { sigil, sigils: 5 * power, gold: 50 * power * power, level: Math.min(90, Math.max(1, 8 * power - 6)), xp: 15 * power * power };
}

/** Id of a piece imbued with an effect. */
export function imbuedId(baseId: string, effectId: string): string {
  return `${baseId}__${effectId}`;
}

/** Whether a piece can go on the altar: worn rings, amulets and charms. */
export function isImbuable(def: ItemDef): boolean {
  if (def.id.startsWith("cursed_")) return false;
  return def.slot === EquipSlot.Ring || def.slot === EquipSlot.Neck || def.id.endsWith("_charm");
}

// ---------------------------------------------------------------------------- content

export function addJewelleryAndCapes(c: GameContent): void {
  addJewellery(c);
  addAmmoCapes(c);
}

/** Makes every imbued version of every imbuable piece. Call after all jewellery (boss uniques too) exists. */
export function addImbuedVariants(c: GameContent): void {
  for (const base of c.items.all.filter(d => isImbuable(d) && !d.imbueOf)) {
    const power = imbuePower(base);
    for (const e of ImbueEffects) {
      const value = Number((e.perPower * power).toFixed(3));
      const mod = { stat: e.stat, value };
      c.items.add(new ItemDef({
        ...base, id: imbuedId(base.id, e.id), name: `${base.name} of ${e.title}`, icon: base.icon + "*",
        value: Math.round(base.value * 1.5), mods: [mod], imbueOf: base.id, imbueEffect: e.id,
        abilityBonus: base.abilityBonus ? [...base.abilityBonus] : null,
        description: `${base.description} Imbued: ${PassiveStats.describe(e.stat, value)}.`,
      }));
    }
  }
}

interface Setting {
  /** "" for gold (keeps the original ids), otherwise the id prefix. */
  prefix: string;
  name: string;
  bar: string;
  /** Extra to every bonus. */
  extra: number;
  craftLevel: number;
  wearLevel: number;
}

const Settings: readonly Setting[] = [
  { prefix: "", name: "Gold", bar: "gold_ingot", extra: 0, craftLevel: 0, wearLevel: 0 },
  { prefix: "moonsilver_", name: "Moonsilver", bar: "moonsilver_ingot", extra: 1, craftLevel: 20, wearLevel: 15 },
  { prefix: "emberheart_", name: "Emberheart", bar: "emberheart_ingot", extra: 2, craftLevel: 32, wearLevel: 30 },
];

function addJewellery(c: GameContent): void {
  // tier is the gem's (or 2 for plain pieces); imbuePower adds the setting's extra.
  let extra = 0;
  const add = (id: string, name: string, icon: string, slot: EquipSlot, tier: number, level: number, xp: number, inputs: [string, number][],
    wearLevel: number, abilityBonus: number[], defense: number, description: string) => {
    c.items.add(new ItemDef({
      id, name, icon, type: ItemType.Armour, tier, slot, defense, value: 40 * (tier + 2 * extra) * (tier + 2 * extra),
      requiredCharacterLevel: Math.max(1, wearLevel), abilityBonus, description,
    }));
    c.activity("craft_" + id, "Craft " + name.toLowerCase(), SkillId.Crafting, Math.min(99, Math.max(1, level)), 3.0, xp,
      inputs.map(([i, n]) => a(i, n)), [a(id, 1)]);
  };
  const charmText = "A pocket charm. Keep it on you for luck.";
  for (const s of Settings) {
    extra = s.extra;
    const tier = 2;
    // Plain pieces: gold ring and amulet already exist.
    if (s.prefix) {
      add(s.prefix + "ring", s.name + " ring", "Rg", EquipSlot.Ring, tier, 5 + s.craftLevel, 15 + 20 * s.extra, [[s.bar, 1]],
        s.wearLevel, bonus(Ability.Charisma, 1 + s.extra), 0, "A plain ring of " + s.name.toLowerCase() + ".");
      add(s.prefix + "amulet", s.name + " amulet", "Am", EquipSlot.Neck, tier, 8 + s.craftLevel, 25 + 25 * s.extra, [[s.bar, 1]],
        s.wearLevel, bonus(Ability.Constitution, 1 + s.extra), 1 + s.extra, "A plain amulet of " + s.name.toLowerCase() + ".");
    }
    add(s.prefix + (s.prefix ? "charm" : "gold_charm"), s.name + " charm", "Chm", EquipSlot.Pocket, tier, 6 + s.craftLevel, 20 + 20 * s.extra,
      [[s.bar, 1]], s.wearLevel, bonus(Ability.Luck, 1 + s.extra), 0, charmText);

    for (const g of Gems) {
      const t = g.tier;
      const wear = 10 * (g.tier - 2) + s.wearLevel;
      const inputs: [string, number][] = [[s.bar, 1], [g.key, 1]];
      if (s.prefix) {
        add(`${s.prefix}${g.key}_ring`, `${s.name} ${g.name.toLowerCase()} ring`, "Rg", EquipSlot.Ring, t, g.cutLevel + 5 + s.craftLevel,
          g.cutXp + 15 + 30 * s.extra, inputs, wear, bonus(g.ringAbility, g.ringBonus + s.extra), s.extra, "A gem ring in a " + s.name.toLowerCase() + " setting.");
        add(`${s.prefix}${g.key}_amulet`, `${s.name} ${g.name.toLowerCase()} amulet`, "Am", EquipSlot.Neck, t, g.cutLevel + 10 + s.craftLevel,
          g.cutXp + 30 + 40 * s.extra, inputs, wear, bonus(g.amuletAbilityA, 1 + s.extra, g.amuletAbilityB, 1 + s.extra), g.tier - 2 + s.extra,
          "A gem amulet in a " + s.name.toLowerCase() + " setting.");
      }
      add(`${s.prefix}${g.key}_charm`, `${s.prefix ? s.name + " " + g.name.toLowerCase() : g.name} charm`, "Chm", EquipSlot.Pocket, t,
        g.cutLevel + 8 + s.craftLevel, g.cutXp + 20 + 30 * s.extra, inputs, wear, bonus(Ability.Luck, 1 + s.extra, g.amuletAbilityB, 1 + s.extra), 0,
        charmText);
    }
  }
}

interface AmmoCape {
  id: string;
  name: string;
  level: number;
  save: number;
  inputs: [string, number][];
}

function addAmmoCapes(c: GameContent): void {
  const quivers: AmmoCape[] = [
    { id: "hide_quiver", name: "Hide quiver", level: 10, save: 0.1, inputs: [["rough_hide", 2], ["birch_logs", 2]] },
    { id: "wolfhide_quiver", name: "Wolfhide quiver", level: 30, save: 0.2, inputs: [["wolf_pelt", 3], ["cedar_logs", 2]] },
    { id: "thornback_quiver", name: "Thornback quiver", level: 50, save: 0.3, inputs: [["boar_hide", 3], ["ironwood_logs", 3]] },
    { id: "trollhide_quiver", name: "Troll-hide quiver", level: 70, save: 0.4, inputs: [["troll_hide", 4], ["duskwood_logs", 3]] },
    { id: "drakescale_quiver", name: "Drakescale quiver", level: 88, save: 0.5, inputs: [["drake_scale", 4], ["glimmerwood_logs", 4]] },
  ];
  const mantles: AmmoCape[] = [
    { id: "arcane_mantle", name: "Arcane mantle", level: 10, save: 0.1, inputs: [["linen", 3], ["arcane_sigil", 25]] },
    { id: "frost_mantle", name: "Frost mantle", level: 30, save: 0.2, inputs: [["linen", 4], ["frost_sigil", 50]] },
    { id: "ember_mantle", name: "Ember mantle", level: 50, save: 0.3, inputs: [["linen", 5], ["ember_sigil", 75]] },
    { id: "storm_mantle", name: "Storm mantle", level: 70, save: 0.4, inputs: [["linen", 6], ["storm_sigil", 100]] },
    { id: "star_mantle", name: "Star mantle", level: 88, save: 0.5, inputs: [["linen", 8], ["star_sigil", 150]] },
  ];
  const make = (list: AmmoCape[], skill: SkillId, wearSkill: SkillId, style: CombatStyle, ability: Ability, what: string, verb: string) =>
    list.forEach((q, i) => {
      c.items.add(new ItemDef({
        id: q.id, name: q.name, icon: style === CombatStyle.Ranged ? "Qvr" : "Mnt", type: ItemType.Armour, tier: i + 2, value: 150 * (i + 1) * (i + 1),
        slot: EquipSlot.Cape, defense: i + 1, ranged: style === CombatStyle.Ranged, abilityBonus: bonus(ability, 1 + Math.floor(i / 2)),
        hasSkillRequirement: true, requiredSkill: wearSkill, requiredSkillLevel: Math.max(1, q.level - 5),
        ammoSave: q.save, ammoStyle: style,
        description: `Worn in the cape slot. ${Math.round(q.save * 100)}% chance each ${what} isn't used up.`,
      }));
      c.activity(`${verb}_${q.id}`, `${verb === "fletch" ? "Stitch" : "Weave"} ${q.name.toLowerCase()}`, skill, q.level, 4.0, 40 + 30 * i * i,
        q.inputs.map(([id, n]) => a(id, n)), [a(q.id, 1)]);
    });
  make(quivers, SkillId.Fletching, SkillId.Archery, CombatStyle.Ranged, Ability.Dexterity, "arrow you shoot", "fletch");
  make(mantles, SkillId.Sigilcraft, SkillId.Magic, CombatStyle.Magic, Ability.Intelligence, "sigil your spells use", "weave");

  // Mastery cloaks save the most.
  for (const [skill, style, what] of [[SkillId.Archery, CombatStyle.Ranged, "arrow"], [SkillId.Magic, CombatStyle.Magic, "sigil"]] as const) {
    const cloak = c.items.get("cape_" + SkillInfo.name(skill).toLowerCase())!;
    cloak.ammoSave = 0.6;
    cloak.ammoStyle = style;
    cloak.description += ` 60% chance each ${what} isn't used up.`;
  }

  // Ember Bolt now uses arcane sigils too, and new characters get a pouch of them.
  const bolt = c.spells.get("ember_bolt")!;
  bolt.sigil = "arcane_sigil";
  bolt.description = "A spark of flame (spell attack). No mana. Uses 1 arcane sigil per cast.";
  for (const id of ["arcane_sigil", "frost_sigil", "ember_sigil", "storm_sigil", "star_sigil"])
    c.items.get(id)!.description = "Used up by spells, one per cast. A sigil mantle in your cape slot saves some.";
  c.starterBank.push(a("arcane_sigil", 200));
}
