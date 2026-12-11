// Late game: faction quartermasters (rewards for reputation) and the Cinder Throne, a level 80+ region with a raid boss.
import { Ability, CombatStyle, EquipSlot, ItemDef, ItemType, SkillId } from "./basics";
import { MonsterAbility } from "./combat";
import type { GameContent } from "./content";
import { a, bonus, breath, drop, enrage, kill, makeBoss, multiattack, poison, stun } from "./content";
import { PassiveStat } from "./feats";

// ------------------------------------------------------------------ faction quartermasters

export interface FactionReward { factionId: string; itemId: string; rank: number; price: number }

type Mod = { stat: PassiveStat; value: number };
interface RewardItem { itemId: string; name: string; icon: string; slot: EquipSlot; defense: number; mods: Mod[]; rank: number; price: number; text: string }

const P = PassiveStat, S = EquipSlot;
const FactionGear: Record<string, RewardItem[]> = {
  ashfield_watch: [
    { itemId: "watchmans_cloak", name: "Watchman's cloak", icon: "WCl", slot: S.Cape, defense: 3, mods: [{ stat: P.ArmorClass, value: 1 }, { stat: P.HpRegenPct, value: 0.1 }], rank: 2, price: 5000, text: "Grey wool with the Watch's ember badge." },
    { itemId: "hales_signet", name: "Hale's signet", icon: "HSg", slot: S.Ring, defense: 1, mods: [{ stat: P.GoldFind, value: 0.1 }, { stat: P.SellPrice, value: 0.05 }], rank: 3, price: 20000, text: "The captain's own seal. Merchants take it seriously." },
    { itemId: "ashfield_banner", name: "Ashfield banner", icon: "ABn", slot: S.Pocket, defense: 0, mods: [{ stat: P.CombatXpPct, value: 0.05 }, { stat: P.XpPct, value: 0.05 }], rank: 4, price: 60000, text: "A scrap of the old village banner. Folk cheer when you pass." },
  ],
  cinderwood_rangers: [
    { itemId: "rangers_mantle", name: "Ranger's mantle", icon: "RMn", slot: S.Cape, defense: 3, mods: [{ stat: P.ArcheryDamage, value: 2 }, { stat: P.Evasion, value: 0.02 }], rank: 2, price: 8000, text: "Leaf-green and smoke-grey: invisible in the Cinderwood." },
    { itemId: "foresters_charm", name: "Forester's charm", icon: "FCh", slot: S.Pocket, defense: 0, mods: [{ stat: P.GatherSpeed, value: 0.06 }], rank: 3, price: 25000, text: "A knot of ash and cedar. Trees seem to lean towards you." },
    { itemId: "greenwood_ring", name: "Greenwood ring", icon: "GRg", slot: S.Ring, defense: 1, mods: [{ stat: P.Evasion, value: 0.04 }, { stat: P.ArcheryDamage, value: 2 }], rank: 4, price: 80000, text: "Carved from a living branch. It's still growing." },
  ],
  mire_wardens: [
    { itemId: "herbalists_satchel", name: "Herbalist's satchel", icon: "HSt", slot: S.Pocket, defense: 0, mods: [{ stat: P.SaveMaterials, value: 0.05 }, { stat: P.ProductionSpeed, value: 0.04 }], rank: 2, price: 10000, text: "Old Wenna's spare. It smells of mossleaf forever." },
    { itemId: "wardens_amulet", name: "Warden's amulet", icon: "WAm", slot: S.Neck, defense: 2, mods: [{ stat: P.SavingThrows, value: 2 }, { stat: P.HpRegenPct, value: 0.15 }], rank: 3, price: 30000, text: "A charm against hexes, bog fever and bad luck." },
    { itemId: "bog_iron_ring", name: "Bog-iron ring", icon: "BIR", slot: S.Ring, defense: 2, mods: [{ stat: P.DamageReduction, value: 0.04 }, { stat: P.MaxHpPct, value: 0.05 }], rank: 4, price: 90000, text: "Black iron from the deep mire. Heavier than it looks." },
  ],
  highland_clans: [
    { itemId: "clan_torc", name: "Clan torc", icon: "CTc", slot: S.Neck, defense: 2, mods: [{ stat: P.MeleeDamage, value: 3 }, { stat: P.Strength, value: 1 }], rank: 2, price: 15000, text: "Twisted silver. Wear it and the clans call you cousin." },
    { itemId: "forgemasters_gloves", name: "Forgemaster's gloves", icon: "FGl", slot: S.Hands, defense: 4, mods: [{ stat: P.ProductionSpeed, value: 0.06 }], rank: 3, price: 40000, text: "Scorched leather that has held a thousand blades." },
    { itemId: "mountainheart_ring", name: "Mountainheart ring", icon: "MHR", slot: S.Ring, defense: 2, mods: [{ stat: P.MaxHpPct, value: 0.1 }, { stat: P.Constitution, value: 1 }], rank: 4, price: 100000, text: "A sliver of the mountain's core. Steady as stone." },
  ],
  ash_nomads: [
    { itemId: "nomads_wrap", name: "Nomad's wrap", icon: "NWr", slot: S.Cape, defense: 3, mods: [{ stat: P.Evasion, value: 0.05 }, { stat: P.WageReduction, value: 0.1 }], rank: 2, price: 20000, text: "Keeps out the ash, the sun and most arrows." },
    { itemId: "caravan_compass", name: "Caravan compass", icon: "CCp", slot: S.Pocket, defense: 0, mods: [{ stat: P.OfflineHours, value: 2 }, { stat: P.DropChance, value: 0.05 }], rank: 3, price: 50000, text: "It points to whatever you're looking for. Usually." },
    { itemId: "mirage_ring", name: "Mirage ring", icon: "MRg", slot: S.Ring, defense: 1, mods: [{ stat: P.AccuracyAll, value: 2 }, { stat: P.CritDamage, value: 0.15 }], rank: 4, price: 120000, text: "Enemies swing at where you seem to be." },
  ],
  order_of_embers: [
    { itemId: "ember_knights_cloak", name: "Ember knight's cloak", icon: "EKC", slot: S.Cape, defense: 6, mods: [{ stat: P.DamageReduction, value: 0.05 }], rank: 2, price: 25000, text: "Fireproof red wool, worn by those who watch the wyrm." },
    { itemId: "flameward_amulet", name: "Flameward amulet", icon: "FWA", slot: S.Neck, defense: 3, mods: [{ stat: P.SavingThrows, value: 3 }, { stat: P.DamagePct, value: 0.05 }], rank: 3, price: 60000, text: "Cool to the touch, even in the Vents." },
    { itemId: "oathring", name: "Oathring", icon: "Oth", slot: S.Ring, defense: 2, mods: [{ stat: P.DamagePct, value: 0.08 }, { stat: P.HealOnKill, value: 0.02 }], rank: 4, price: 150000, text: "Every knight's oath, sealed in emberheart." },
  ],
};

export const FactionRewards: readonly FactionReward[] = Object.entries(FactionGear).flatMap(([factionId, items]) =>
  items.map(i => ({ factionId, itemId: i.itemId, rank: i.rank, price: i.price })));

// ------------------------------------------------------------------ the Cinder Throne

export const ThroneRegion = { id: "cinder_throne", name: "The Cinder Throne", minCharacterLevel: 80 };

export function addLateGame(c: GameContent): void {
  for (const [factionId, items] of Object.entries(FactionGear)) for (const i of items) {
    c.items.add(new ItemDef({
      id: i.itemId, name: i.name, icon: i.icon, type: ItemType.Armour, tier: 4 + i.rank, value: Math.round(i.price / 4), slot: i.slot, defense: i.defense,
      mods: i.mods, requiredCharacterLevel: 20 + i.rank * 10,
      description: `Faction reward (${factionId.replace(/_/g, " ")}). ${i.text}`,
    }));
  }

  c.regions.add({
    id: ThroneRegion.id, name: ThroneRegion.name, minCharacterLevel: ThroneRegion.minCharacterLevel, levels: "88-99",
    description: "The molten heart beneath the Vents, where the First Flame that woke the wyrm still burns. Only the strongest come back.",
    activities: [],
  });
  const area = ThroneRegion.name;
  const melee = CombatStyle.Melee, ranged = CombatStyle.Ranged, magic = CombatStyle.Magic;
  const mon = (id: string, name: string, level: number, hp: number, ac: number, toHit: number, dc: number, ds: number, db: number, secs: number, save: number,
    weak: CombatStyle, resist: CombatStyle, gold: [number, number], desc: string, abilities: MonsterAbility[], ...drops: ReturnType<typeof drop>[]) => {
    const m = c.monster(area, id, name, level, hp, ac, toHit, dc, ds, db, secs, save, weak, resist, gold[0], gold[1], desc, ...drops);
    m.abilities.push(...abilities);
    return m;
  };
  mon("ember_wraith", "Ember wraith", 88, 720, 19, 19, 4, 8, 13, 2.6, 9, magic, ranged, [260, 600],
    "A knight's ghost wrapped in living cinders.", [poison("Grave cinders", 0.3, 20, 2, 6, 8)],
    drop("ancient_bones", 1, 1, 1.0), drop("infernal_ashes", 2, 4, 0.5), drop("emberheart_ore", 1, 3, 0.3), drop("uncut_sunstone", 1, 1, 0.03));
  mon("wyrmspawn", "Wyrmspawn", 91, 880, 20, 20, 4, 10, 14, 3.0, 9, ranged, magic, [300, 700],
    "The First Flame's brood: young, hungry and already breathing fire.", [breath("Spawnfire", 15, 20, Ability.Dexterity, 6, 8)],
    drop("drake_scale", 2, 3, 1.0), drop("ancient_bones", 1, 1, 1.0), drop("drake_heart", 1, 1, 0.15), drop("emberheart_ingot", 1, 1, 0.08));
  mon("obsidian_titan", "Obsidian titan", 94, 1100, 22, 21, 4, 12, 15, 3.4, 10, melee, ranged, [350, 800],
    "A giant of black glass that guards the throne's gate.", [stun("Shatterfist", 0.2, 20, Ability.Strength, 2)],
    drop("giant_bones", 1, 1, 1.0), drop("marble", 3, 6, 0.5), drop("uncut_sunstone", 1, 1, 0.05), drop("emberheart_ore", 2, 4, 0.4));
  mon("flame_seraph", "Flame seraph", 96, 860, 20, 22, 5, 8, 15, 2.4, 10, ranged, magic, [400, 900],
    "Six wings of fire around a voice that sings the wyrm awake.", [multiattack("Wingblades", 2)],
    drop("infernal_ashes", 3, 6, 1.0), drop("star_sigil", 20, 50, 0.4), drop("phoenix_bloom_seed", 1, 1, 0.02), drop("uncut_sunstone", 1, 1, 0.05));
  mon("ashbound_champion", "Ashbound champion", 98, 1000, 22, 22, 4, 10, 16, 2.6, 10, magic, melee, [450, 1000],
    "The First Flame's chosen knight. Its armour is fused to its bones.", [multiattack("Twin swings", 2), enrage("Last oath", 0.3)],
    drop("ancient_bones", 1, 1, 1.0), drop("emberheart_ingot", 1, 2, 0.15), drop("wyrm_scale", 1, 1, 0.1), drop("emberbark_sapling", 1, 1, 0.02));

  const add = (init: Partial<ItemDef>) => c.items.add(new ItemDef({ type: ItemType.Armour, ...init }));
  add({ id: "crown_of_the_first_flame", name: "Crown of the First Flame", icon: "CFF", tier: 8, value: 60000, slot: S.Head, defense: 10,
    abilityBonus: bonus(Ability.Charisma, 3, Ability.Wisdom, 2), requiredCharacterLevel: 85, description: "Boss unique. It burns without heat, and the wyrm's brood bow to it." });
  add({ id: "emberwing_mantle", name: "Emberwing mantle", icon: "EWM", tier: 8, value: 55000, slot: S.Cape, defense: 8,
    abilityBonus: bonus(Ability.Agility, 3, Ability.Dexterity, 2), requiredCharacterLevel: 85, description: "Boss unique. Woven from a seraph's flight feathers." });
  c.items.add(new ItemDef({ id: "flamebrand", name: "Flamebrand", icon: "FBr", type: ItemType.Weapon, tier: 8, value: 80000, slot: S.MainHand, attack: 54,
    style: melee, diceCount: 3, diceSides: 10, abilityBonus: bonus(Ability.Strength, 3), hasSkillRequirement: true, requiredSkill: SkillId.Attack, requiredSkillLevel: 85,
    description: "Boss unique. A blade forged in the First Flame: 3d10." }));

  const boss = mon("first_flame", "Vael'thyra, the First Flame", 99, 1600, 22, 18, 4, 12, 9, 3.0, 11, magic, melee, [2000, 4000],
    "BOSS. The fire that woke the Cinder Wyrm, wearing the shape of a dragon queen.",
    [breath("Primordial fire", 16, 21, Ability.Dexterity, 8, 10)],
    drop("wyrm_bones", 2, 3, 1.0), drop("wyrm_scale", 2, 4, 1.0), drop("emberheart_ingot", 3, 6, 1.0),
    drop("crown_of_the_first_flame", 1, 1, 0.06), drop("emberwing_mantle", 1, 1, 0.06), drop("flamebrand", 1, 1, 0.05),
    drop("emberbark_sapling", 1, 1, 0.3), drop("uncut_sunstone", 1, 2, 0.5));
  makeBoss(boss, "into_the_throne", 60);

  const quest = (id: string, name: string, giver: string, text: string, requires: string[], objectives: ReturnType<typeof kill>[], gold: number, xp: number, feats: number, qp: number) =>
    c.quest(id, name, area, giver, text, requires, objectives, gold, xp, feats, qp);
  quest("into_the_throne", "Into the Throne", "Commander Ysolde", "Ysolde of the Order of Embers has found the way down to the First Flame. Clear its guards so the Order can follow.",
    ["wyrmslayer", "silence_the_herald"], [kill("ember_wraith", 25), kill("obsidian_titan", 10), kill("ashbound_champion", 10)], 50000, 200000, 0, 3);
  const final = quest("the_first_flame", "The First Flame", "Commander Ysolde", "The flame that woke the wyrm will wake another. Put it out for good.",
    ["into_the_throne"], [kill("first_flame", 1)], 150000, 500000, 1, 5);
  final.rewardItems.push(a("uncut_sunstone", 5));
}
