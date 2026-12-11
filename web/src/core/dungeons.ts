// Dungeons: a fixed run of rooms ending in a boss, fought back to back with no rest between. Clear it for a chest.
// addDungeons() runs inside addExpansion() after the bosses exist.
import { Ability, CombatStyle, EquipSlot, ItemDef, ItemType } from "./basics";
import type { GameContent } from "./content";
import { Regions, bonus, drop, multiattack, poison, stun } from "./content";

export interface DungeonDef {
  id: string;
  name: string;
  regionId: string;
  combatLevel: number;
  description: string;
  /** Monster ids in order; the last is the dungeon's boss. */
  rooms: string[];
  gold: [number, number];
  /** Rolls on the chest's loot table. */
  rolls: number;
  loot: { itemId: string; min: number; max: number; weight: number }[];
  unique: string;
  uniqueChance: number;
}

export const Dungeons: DungeonDef[] = [
  {
    id: "goblin_warren", name: "The Goblin Warren", regionId: "ashfield", combatLevel: 15,
    description: "Tunnels under the Ashfield hills, packed with goblins and worse. Their king waits at the bottom.",
    rooms: ["goblin_skulker", "goblin_skulker", "hedge_spider", "goblin_shaman", "goblin_skulker", "goblin_shaman", "gnasher"],
    gold: [300, 600], rolls: 3, unique: "gnashers_crown", uniqueChance: 0.06,
    loot: [{ itemId: "iron_ore", min: 10, max: 25, weight: 30 }, { itemId: "uncut_lapis", min: 1, max: 3, weight: 20 }, { itemId: "iron_arrows", min: 30, max: 80, weight: 20 },
      { itemId: "cooked_perch", min: 5, max: 15, weight: 20 }, { itemId: "uncut_jade", min: 1, max: 1, weight: 8 }, { itemId: "birds_nest", min: 1, max: 2, weight: 5 }],
  },
  {
    id: "sunken_crypt", name: "The Sunken Crypt", regionId: "duskmire", combatLevel: 40,
    description: "A drowned abbey half under the mire. The dead don't rest here, and neither does their abbot.",
    rooms: ["drowned_sailor", "will_o_wisp", "drowned_sailor", "mire_leech", "bog_troll", "will_o_wisp", "bog_troll", "drowned_abbot"],
    gold: [1200, 2400], rolls: 3, unique: "drowned_rosary", uniqueChance: 0.05,
    loot: [{ itemId: "moonsilver_ore", min: 8, max: 20, weight: 30 }, { itemId: "uncut_garnet", min: 1, max: 2, weight: 18 }, { itemId: "troll_hide", min: 2, max: 5, weight: 18 },
      { itemId: "silverleaf_seed", min: 2, max: 5, weight: 15 }, { itemId: "prayer_restore", min: 2, max: 4, weight: 10 }, { itemId: "uncut_opal", min: 1, max: 1, weight: 5 }],
  },
  {
    id: "stormpeak_hold", name: "Stormpeak Hold", regionId: "greyspire", combatLevel: 60,
    description: "A frost giant's fortress cut into the mountain. The Thane hits like an avalanche.",
    rooms: ["frost_wolf", "frost_wolf", "hill_ogre", "mountain_yeti", "stone_giant", "hill_ogre", "stone_giant", "mountain_yeti", "thane_frostmaw"],
    gold: [3000, 6000], rolls: 4, unique: "frostmaw_gauntlets", uniqueChance: 0.05,
    loot: [{ itemId: "starmetal_ore", min: 8, max: 18, weight: 30 }, { itemId: "uncut_opal", min: 1, max: 2, weight: 15 }, { itemId: "marble", min: 10, max: 25, weight: 15 },
      { itemId: "giants_strength", min: 1, max: 3, weight: 10 }, { itemId: "drake_scale", min: 2, max: 4, weight: 15 }, { itemId: "uncut_sunstone", min: 1, max: 1, weight: 4 }],
  },
  {
    id: "cinder_depths", name: "The Cinder Depths", regionId: "emberdeep", combatLevel: 85,
    description: "The wyrm cult's deepest shrine, where the rock runs liquid. Their Matron tends the flame.",
    rooms: ["lava_imp", "molten_hound", "wyrm_cultist", "lava_imp", "ashen_revenant", "molten_hound", "wyrm_cultist", "ashen_revenant", "ember_matron"],
    gold: [8000, 15000], rolls: 4, unique: "matrons_ember", uniqueChance: 0.04,
    loot: [{ itemId: "emberheart_ore", min: 5, max: 12, weight: 30 }, { itemId: "uncut_sunstone", min: 1, max: 2, weight: 12 }, { itemId: "drake_heart", min: 1, max: 3, weight: 15 },
      { itemId: "star_sigil", min: 30, max: 80, weight: 18 }, { itemId: "antifire_draught", min: 2, max: 4, weight: 15 }, { itemId: "emberheart_ingot", min: 1, max: 2, weight: 6 }],
  },
];

export function addDungeons(c: GameContent): void {
  const melee = CombatStyle.Melee, ranged = CombatStyle.Ranged, magic = CombatStyle.Magic;
  const boss = (area: string, dungeon: string, id: string, name: string, level: number, hp: number, ac: number, toHit: number, dc: number, ds: number,
    db: number, secs: number, save: number, weak: CombatStyle, resist: CombatStyle, gmin: number, gmax: number, desc: string, ...abilities: ReturnType<typeof stun>[]) => {
    const def = c.monster(area, id, name, level, hp, ac, toHit, dc, ds, db, secs, save, weak, resist, gmin, gmax, "DUNGEON BOSS. " + desc);
    def.abilities.push(...abilities);
    def.isBoss = true;
    def.dungeon = dungeon;
    def.respawnSeconds = 3;
  };
  boss(Regions.Ashfield, "goblin_warren", "gnasher", "Gnasher, the Warren King", 20, 260, 14, 6, 2, 6, 2, 2.4, 3, magic, melee, 80, 160,
    "Fat, mean and wearing a crown he stole.", multiattack("Wild swings", 2));
  boss(Regions.Duskmire, "sunken_crypt", "drowned_abbot", "The Drowned Abbot", 48, 520, 16, 9, 2, 8, 3, 2.8, 6, ranged, magic, 300, 600,
    "He still holds his sermons, for anyone who'll listen.", poison("Grave chill", 0.3, 15, 1, 8, 8));
  boss(Regions.Greyspire, "stormpeak_hold", "thane_frostmaw", "Thane Frostmaw", 70, 900, 19, 12, 3, 8, 5, 3.0, 7, magic, ranged, 800, 1500,
    "Lord of the Hold. Ice in his beard, murder in his eyes.", stun("Frozen grip", 0.2, 18, Ability.Strength, 2));
  boss(Regions.Vents, "cinder_depths", "ember_matron", "The Ember Matron", 98, 1500, 22, 15, 4, 8, 7, 2.6, 9, ranged, melee, 2000, 4000,
    "High priestess of the wyrm. The flame answers to her.");

  const item = (id: string, name: string, icon: string, slot: EquipSlot, tier: number, defense: number, ab: number[], level: number, desc: string) =>
    c.items.add(new ItemDef({ id, name, icon, type: ItemType.Armour, tier, value: 600 * tier * tier, slot, defense, abilityBonus: ab,
      requiredCharacterLevel: level, description: "Dungeon unique. " + desc }));
  item("gnashers_crown", "Gnasher's crown", "GCr", EquipSlot.Head, 3, 4, bonus(Ability.Strength, 1, Ability.Luck, 1), 15, "Dented, greasy and still a crown.");
  item("drowned_rosary", "Drowned rosary", "DRs", EquipSlot.Neck, 5, 3, bonus(Ability.Wisdom, 2, Ability.Constitution, 1), 40, "The beads are always cold and wet.");
  item("frostmaw_gauntlets", "Frostmaw gauntlets", "FGa", EquipSlot.Hands, 6, 8, bonus(Ability.Strength, 2, Ability.Endurance, 1), 60, "Rimed with ice that never melts.");
  item("matrons_ember", "Matron's ember", "MEm", EquipSlot.Pocket, 7, 3, bonus(Ability.Intelligence, 2, Ability.Constitution, 2), 85, "A coal that beats like a heart.");
  void drop;
  void ranged;
  void melee;
}
