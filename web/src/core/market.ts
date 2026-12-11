// Markets: one store per region. Each sells a stock of everyday goods (limited, restocking over an hour) and pays
// extra for the kind of goods its region wants.
import { ItemDef, ItemType } from "./basics";

export type Demand = "food" | "woodland" | "herbal" | "metal" | "gems" | "arms";

export const DemandNames: Record<Demand, string> = {
  food: "food", woodland: "logs, hides and pelts", herbal: "herbs and potions", metal: "ores, bars and nails", gems: "gems and jewellery", arms: "weapons and armour",
};

export interface MarketDef {
  regionId: string;
  name: string;
  description: string;
  demand: Demand;
  stock: { itemId: string; max: number }[];
}

const s = (itemId: string, max: number) => ({ itemId, max });

export const Markets: readonly MarketDef[] = [
  { regionId: "ashfield", name: "Hale's Provisions", demand: "food", description: "The village store: bread, basic supplies and the odd tool.",
    stock: [s("bread", 300), s("cooked_minnow", 300), s("cooked_perch", 200), s("bandage", 200), s("bronze_arrows", 1000), s("arcane_sigil", 1000),
      s("vial", 300), s("bronze_nails", 1000), s("plank", 100), s("fired_brick", 100), s("bronze_pickaxe", 5), s("bronze_hatchet", 5), s("small_net", 5),
      s("tonic_accuracy", 20)] },
  { regionId: "cinderwood", name: "The Ranger's Outfitter", demand: "woodland", description: "Bows, arrows and trail rations for the forest roads.",
    stock: [s("arrow_shafts", 1000), s("iron_arrows", 1000), s("cindersteel_arrows", 500), s("ash_shortbow", 5), s("cedar_shortbow", 3), s("cooked_trout", 200),
      s("cooked_rabbit", 200), s("bandage", 100), s("iron_nails", 500), s("wooden_frame", 20)] },
  { regionId: "duskmire", name: "Old Wenna's Herbs", demand: "herbal", description: "Herbs, vials and remedies, if you don't mind the smell.",
    stock: [s("vial", 500), s("mossleaf", 200), s("redroot", 150), s("sunpetal", 80), s("healing_draught", 30), s("tonic_might", 30), s("prayer_restore", 15),
      s("frost_sigil", 500), s("bandage", 300), s("cooked_pike", 200)] },
  { regionId: "greyspire", name: "The Clan Forge", demand: "metal", description: "Mountain smiths with metal to spare, and no patience for haggling.",
    stock: [s("coal", 500), s("iron_ingot", 300), s("cindersteel_ingot", 150), s("iron_pickaxe", 5), s("cindersteel_pickaxe", 3), s("cindersteel_nails", 500),
      s("stone_block", 100), s("wooden_frame", 30), s("sturdy_frame", 15), s("brick_wall", 10), s("cooked_glowfin", 150), s("storm_sigil", 300)] },
  { regionId: "ashen_wastes", name: "The Nomad Bazaar", demand: "gems", description: "Caravan traders with gems from places that aren't on any map.",
    stock: [s("uncut_lapis", 30), s("uncut_jade", 15), s("gold_ingot", 50), s("ember_sigil", 500), s("storm_sigil", 300), s("cooked_sailfish", 150),
      s("moonsilver_arrows", 500), s("bandage", 200)] },
  { regionId: "emberdeep", name: "The Ember Quartermaster", demand: "arms", description: "The Order's stores. They'll sell to anyone who fights the wyrm's brood.",
    stock: [s("star_sigil", 500), s("starmetal_arrows", 500), s("antifire_draught", 20), s("greater_healing", 20), s("cooked_ember_eel", 100),
      s("moonsilver_ingot", 80), s("bandage", 300)] },
];

export function marketFor(regionId: string): MarketDef | null {
  return Markets.find(m => m.regionId === regionId) ?? null;
}

const Herbs = new Set(["mossleaf", "redroot", "sunpetal", "silverleaf", "duskcap", "wyrmwort", "embermoss", "starbloom", "phoenix_bloom"]);
const Gems = new Set(["lapis", "jade", "garnet", "opal", "sunstone"]);
const Pelts = new Set(["rough_hide", "wolf_pelt", "boar_hide", "troll_hide", "drake_scale", "wyrm_scale"]);

/** What kind of goods an item counts as, for a market's demand. */
export function demandOf(def: ItemDef): Demand | null {
  const id = def.id;
  if (def.type === ItemType.Food) return "food";
  if (def.type === ItemType.Potion || Herbs.has(id)) return "herbal";
  if (id.endsWith("_logs") || Pelts.has(id)) return "woodland";
  if (id.endsWith("_ore") || id === "coal" || id.endsWith("_ingot") || id.endsWith("_nails")) return "metal";
  if (id.startsWith("uncut_") || Gems.has(id) || id.endsWith("_ring") || id.endsWith("_amulet")) return "gems";
  if (def.type === ItemType.Weapon || def.type === ItemType.Armour) return "arms";
  return null;
}

/** Markets charge this many times an item's value, less discounts. */
export const MarkUp = 3;
/** And pay this much more for goods their region wants. */
export const DemandBonus = 0.25;
/** Discount per faction rank in the market's region, and per point of Charisma modifier. */
export const RankDiscount = 0.05;
export const CharismaDiscount = 0.02;
export const MaxDiscount = 0.3;

// ------------------------------------------------------------------ companion upkeep

/** Gold per hour per companion: 20 + 5 per level (Charisma and wage perks lower it, like workers' wages). */
export function companionWage(level: number): number {
  return 20 + 5 * level;
}

/** What each companion uses up besides food. */
export const CompanionSupply: Record<string, { itemIds: string[]; name: string } | undefined> = {
  archer: { itemIds: ["emberheart_arrows", "starmetal_arrows", "moonsilver_arrows", "cindersteel_arrows", "iron_arrows", "bronze_arrows"], name: "arrows" },
  apprentice: { itemIds: ["arcane_sigil"], name: "arcane sigils" },
  acolyte: { itemIds: ["bandage"], name: "bandages" },
};

/** Companions eat when they drop below this share of HP. */
export const CompanionEatAt = 0.5;
/** A knocked-out companion stays down until you spend a turn reviving them; they get up with this share of their HP. */
export const CompanionReviveShare = 0.25;
/** Auto-supply tops a pack up to this many of each supply. */
export const PackTarget = { food: 20, supply: 100 };
