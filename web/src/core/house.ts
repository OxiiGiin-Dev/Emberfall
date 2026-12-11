// Construction and the player's house: building materials (with support recipes in Mining, Smithing and Crafting),
// house tiers from a rundown shack to a keep, and themed rooms whose builds give permanent bonuses.
// addConstruction() runs inside addExpansion() (the modules import each other).
import { ItemAmount, ItemType, SkillId, ToolType } from "./basics";
import type { GameContent } from "./content";
import { a } from "./content";
import { PassiveStat } from "./feats";

// ---------------------------------------------------------------------------- bonuses

export type HouseBonus =
  | { kind: "stat"; stat: PassiveStat; value: number }
  | { kind: "skillSpeed"; skill: SkillId; value: number }
  | { kind: "skillXp"; skill: SkillId; value: number }
  /** Shorter travel (share of the time saved). */
  | { kind: "travel"; value: number }
  /** Longer effect potions. */
  | { kind: "potion"; value: number }
  /** Cheaper blessings. */
  | { kind: "prayerDrain"; value: number }
  /** Faster farm patches. */
  | { kind: "growth"; value: number }
  /** Extra bank slots. */
  | { kind: "bank"; value: number }
  /** The chapel altar: its tier. */
  | { kind: "altar"; value: number }
  /** The portal focus: use your altar from anywhere. */
  | { kind: "portal"; value: number };

// ---------------------------------------------------------------------------- definitions

export interface BuildCost {
  level: number;
  gold: number;
  materials: ItemAmount[];
  xp: number;
}

export interface HouseTierDef extends BuildCost {
  name: string;
  rooms: number;
  description: string;
}

export interface BuildTierDef extends BuildCost {
  name: string;
  /** The full bonus at this tier (replaces the tier below). */
  bonuses: HouseBonus[];
}

export interface HotspotDef {
  id: string;
  name: string;
  tiers: BuildTierDef[];
}

export interface RoomDef extends BuildCost {
  id: string;
  name: string;
  description: string;
  hotspots: HotspotDef[];
}

/** Where the house stands. You can use the altar only here, until you build a portal focus. */
export const HouseRegion = "ashfield";

export const HouseTiers: readonly HouseTierDef[] = [
  { name: "Rundown shack", rooms: 2, level: 1, gold: 1000, materials: [], xp: 0,
    description: "A leaning shack at the edge of Ashfield. The roof mostly keeps the rain out." },
  { name: "Patched cottage", rooms: 3, level: 10, gold: 5000, materials: [a("wooden_frame", 6), a("brick_wall", 2)], xp: 800,
    description: "New beams, a brick chimney and a door that shuts." },
  { name: "Timber house", rooms: 4, level: 25, gold: 20000, materials: [a("sturdy_frame", 10), a("brick_wall", 6)], xp: 3000,
    description: "Two storeys of good ash timber." },
  { name: "Stone house", rooms: 5, level: 45, gold: 75000, materials: [a("ironwood_frame", 12), a("stone_wall", 10)], xp: 9000,
    description: "Thick limestone walls and an ironwood roof." },
  { name: "Manor", rooms: 7, level: 65, gold: 250000, materials: [a("duskwood_frame", 15), a("stone_wall", 15), a("gilded_trim", 5)], xp: 25000,
    description: "Wings, a gallery and gilded cornices. The village talks about you now." },
  { name: "Keep", rooms: 9, level: 85, gold: 1000000, materials: [a("glimmer_frame", 20), a("marble_column", 15), a("gilded_trim", 10)], xp: 60000,
    description: "A fortified hall of marble and glimmerwood. It has a banner." },
];

/** Materials for each tier of a build, before any extras for the hotspot. */
const TierMaterials: readonly ItemAmount[][] = [
  [a("wooden_frame", 2)],
  [a("sturdy_frame", 3), a("brick_wall", 1)],
  [a("ironwood_frame", 3), a("stone_wall", 2)],
  [a("duskwood_frame", 4), a("stone_wall", 2), a("gilded_trim", 1)],
  [a("glimmer_frame", 4), a("marble_column", 2), a("gilded_trim", 2)],
];
const TierGold = [250, 1500, 6000, 20000, 60000];
const TierXp = [150, 450, 1100, 2400, 5000];

/** Five tiers of a build starting at `level`, 12 levels apart. */
function build(id: string, name: string, level: number, names: string[], bonuses: (tier: number) => HouseBonus[],
  extra: (tier: number) => ItemAmount[] = () => []): HotspotDef {
  return {
    id, name,
    tiers: names.map((tierName, i) => ({
      name: tierName, level: Math.min(99, level + 12 * i), gold: TierGold[i], xp: TierXp[i],
      materials: [...TierMaterials[i], ...extra(i + 1)], bonuses: bonuses(i + 1),
    })),
  };
}

const stat = (s: PassiveStat, value: number): HouseBonus => ({ kind: "stat", stat: s, value: Number(value.toFixed(4)) });
const speed = (skill: SkillId, value: number): HouseBonus => ({ kind: "skillSpeed", skill, value: Number(value.toFixed(4)) });
const xp = (skill: SkillId, value: number): HouseBonus => ({ kind: "skillXp", skill, value: Number(value.toFixed(4)) });
const cushions = (t: number) => [a("cushion", t)];
const drapes = (t: number) => (t >= 2 ? [a("tapestry", t - 1)] : []);
const S = PassiveStat;

function room(id: string, name: string, level: number, description: string, hotspots: HotspotDef[]): RoomDef {
  return {
    id, name, level, description, hotspots,
    gold: 500 + 200 * level, xp: 200 + 25 * level,
    materials: level >= 40 ? [a("sturdy_frame", 4), a("stone_wall", 3)] : level >= 20 ? [a("wooden_frame", 4), a("brick_wall", 3)] : [a("wooden_frame", 3), a("brick_wall", 1)],
  };
}

export const Rooms: readonly RoomDef[] = [
  room("parlour", "Parlour", 1, "Somewhere to sit by the fire and read. Small comforts that help everything.", [
    build("hearth", "Hearth", 1, ["Clay hearth", "Brick hearth", "Stone fireplace", "Carved fireplace", "Grand fireplace"], t => [stat(S.HpRegenPct, 0.2 * t)]),
    build("armchair", "Armchair", 3, ["Stool", "Padded chair", "Armchair", "Wingback chair", "Throne-like armchair"], t => [stat(S.OfflineHours, 0.5 * t)], cushions),
    build("bookshelf", "Bookshelf", 6, ["Plank shelf", "Bookshelf", "Oak bookcase", "Library wall", "Archive of lore"], t => [stat(S.XpPct, 0.01 * t)]),
  ]),
  room("kitchen", "Kitchen", 5, "Pots, a stove and a proper larder.", [
    build("stove", "Stove", 5, ["Fire pit", "Iron range", "Brick oven", "Cindersteel range", "Ember range"], t => [speed(SkillId.Cooking, 0.04 * t)]),
    build("larder", "Larder", 8, ["Food crate", "Larder", "Cool larder", "Stone pantry", "Enchanted pantry"], t => [xp(SkillId.Cooking, 0.03 * t)]),
    build("butchers_block", "Butcher's block", 11, ["Chopping board", "Butcher's block", "Hanging rack", "Smokehouse rack", "Master's block"], t => [xp(SkillId.Hunter, 0.03 * t)]),
  ]),
  room("workshop", "Workshop", 10, "Benches and tools for every trade.", [
    build("anvil", "Anvil", 10, ["Bronze anvil", "Iron anvil", "Cindersteel anvil", "Moonsilver anvil", "Starmetal anvil"], t => [speed(SkillId.Smithing, 0.04 * t)]),
    build("workbench", "Workbench", 12, ["Trestle", "Workbench", "Jeweller's bench", "Master's bench", "Artificer's bench"], t => [speed(SkillId.Crafting, 0.04 * t)]),
    build("fletching_bench", "Fletching bench", 14, ["Carving stool", "Fletching bench", "Bowyer's rack", "Master bowyer's bench", "Glimmer lathe"], t => [speed(SkillId.Fletching, 0.04 * t)]),
    build("sawhorse", "Sawhorse", 16, ["Sawhorse", "Saw bench", "Treadle saw", "Mill saw", "Rune-etched saw"], t => [speed(SkillId.Construction, 0.04 * t)]),
  ]),
  room("garden", "Garden", 15, "A walled garden with planters and a fountain.", [
    build("herb_planter", "Herb planter", 15, ["Window box", "Raised bed", "Cold frame", "Greenhouse", "Glasshouse"], t => [{ kind: "growth", value: 0.04 * t }]),
    build("compost_bin", "Compost bin", 18, ["Compost heap", "Compost bin", "Supercompost vat", "Wormery", "Ultracompost vat"], t => [xp(SkillId.Farming, 0.04 * t)]),
    build("fountain", "Fountain", 21, ["Water butt", "Stone basin", "Fountain", "Tiered fountain", "Spring of Ashfield"], t => [speed(SkillId.Agility, 0.03 * t)]),
  ]),
  room("chapel", "Chapel", 20, "A quiet room with an altar. Pray there to refill your prayer and strengthen your blessings for a while.", [
    build("altar", "Altar", 20, ["Oak altar", "Limestone altar", "Marble altar", "Gilded altar", "Altar of Light"], t => [{ kind: "altar", value: t }, xp(SkillId.Prayer, 0.05 * t)], drapes),
    build("incense", "Incense burners", 23, ["Clay burners", "Iron burners", "Silver burners", "Gilded burners", "Everburning censers"], t => [{ kind: "prayerDrain", value: 0.06 * t }]),
    build("candelabra", "Candelabra", 26, ["Candle stand", "Candelabra", "Iron chandelier", "Gilded chandelier", "Starlight chandelier"], t => [xp(SkillId.Firemaking, 0.04 * t)]),
  ]),
  room("training_yard", "Training yard", 25, "Straw dummies, weapon racks and a sparring ring.", [
    build("training_dummy", "Training dummy", 25, ["Straw dummy", "Padded dummy", "Iron dummy", "Clockwork dummy", "Enchanted sparring golem"], t => [stat(S.CombatXpPct, 0.02 * t)]),
    build("weapon_rack", "Weapon rack", 28, ["Peg rack", "Weapon rack", "Polished rack", "Armoury wall", "Hall of blades"], t => [stat(S.AccuracyAll, Math.ceil(t / 2))]),
    build("armour_stand", "Armour stand", 31, ["Wooden stand", "Padded stand", "Iron stand", "Gilded stand", "Champion's stand"], t => [stat(S.ArmorClass, Math.ceil(t / 2))]),
  ]),
  room("study", "Study", 30, "A desk, a map table and a telescope by the window.", [
    build("writing_desk", "Writing desk", 30, ["Writing desk", "Scribe's desk", "Sigil desk", "Arcanist's desk", "Archmage's desk"], t => [speed(SkillId.Sigilcraft, 0.04 * t)], cushions),
    build("telescope", "Telescope", 33, ["Spyglass", "Brass telescope", "Long telescope", "Observatory lens", "Star orrery"], t => [stat(S.RareFind, 0.05 * t)]),
    build("map_table", "Map table", 36, ["Sketch map", "Map table", "Relief map", "Atlas table", "Living map"], t => [{ kind: "travel", value: 0.06 * t }]),
  ]),
  room("storeroom", "Storeroom", 35, "Shelves, crates and a locked strongbox.", [
    build("shelving", "Shelving", 35, ["Crates", "Shelving", "Racked shelving", "Pulley racks", "Bottomless shelves"], t => [stat(S.ContainerCapacity, 0.05 * t)]),
    build("strongbox", "Strongbox", 38, ["Wooden chest", "Iron-bound chest", "Strongbox", "Vault door", "Dwarven vault"], t => [{ kind: "bank", value: 10 * t }]),
    build("ledger", "Ledger desk", 41, ["Tally board", "Ledger desk", "Counting house", "Steward's office", "Treasury"], t => [stat(S.WageReduction, 0.03 * t)]),
  ]),
  room("trophy_hall", "Trophy hall", 40, "Heads, horns and hoards from the things you've slain.", [
    build("monster_heads", "Monster heads", 40, ["Rat skull", "Wolf head", "Troll head", "Drake head", "Wyrm skull"], t => [stat(S.DamagePct, 0.015 * t)], drapes),
    build("boss_trophies", "Boss trophies", 43, ["Trophy shelf", "Trophy case", "Trophy wall", "Trophy gallery", "Hall of legends"], t => [stat(S.DropChance, 0.04 * t)]),
    build("display_case", "Display case", 46, ["Glass jar", "Display case", "Gem case", "Gilded case", "Treasure vault"], t => [stat(S.GoldFind, 0.05 * t)]),
  ]),
  room("alchemy_lab", "Alchemy lab", 50, "Glassware, a cauldron and a still that never stops dripping.", [
    build("cauldron", "Cauldron", 50, ["Iron pot", "Cauldron", "Copper cauldron", "Moonsilver cauldron", "Bottomless cauldron"], t => [speed(SkillId.Herblore, 0.04 * t)]),
    build("potion_rack", "Potion rack", 53, ["Shelf of vials", "Potion rack", "Cooled rack", "Stasis rack", "Timeless rack"], t => [{ kind: "potion", value: 0.1 * t }]),
    build("still", "Still", 56, ["Drip still", "Copper still", "Twin still", "Alembic tower", "Perpetual still"], t => [stat(S.SaveMaterials, 0.01 * t)]),
  ]),
  room("lodge", "Lodge", 55, "Trophies of a different kind: traps, tackle and tools, each on its own peg.", [
    build("trap_rack", "Trap rack", 55, ["Snare pegs", "Trap rack", "Trapper's wall", "Master trapper's wall", "Wildwarden's cache"], t => [speed(SkillId.Hunter, 0.04 * t)]),
    build("tackle_wall", "Tackle wall", 58, ["Rod pegs", "Tackle box", "Tackle wall", "Angler's cabinet", "Abyssal tackle"], t => [speed(SkillId.Fishing, 0.04 * t)]),
    build("tool_rack", "Tool rack", 61, ["Tool pegs", "Tool rack", "Whetstone bench", "Master's rack", "Starmetal rack"], t => [speed(SkillId.Mining, 0.025 * t), speed(SkillId.Woodcutting, 0.025 * t)]),
  ]),
  room("portal_chamber", "Portal chamber", 60, "A circle of stones that hums. Step through and you're home, wherever you were.", [
    build("portal_focus", "Portal focus", 60, ["Chalk circle", "Standing stones", "Portal arch", "Starlit arch", "Eternal gate"], t => [{ kind: "portal", value: 1 }, { kind: "travel", value: 0.04 * t }]),
    build("scrying_pool", "Scrying pool", 63, ["Bowl of water", "Scrying bowl", "Scrying pool", "Mirror pool", "Pool of fates"], t => [stat(S.Evasion, 0.01 * t)]),
    build("ward_stones", "Ward stones", 66, ["Painted wards", "Ward stones", "Runed wards", "Gilded wards", "Wards of the Keep"], t => [stat(S.DamageReduction, 0.01 * t)]),
  ]),
];

/** The altar's prayer: refills prayer, and multiplies active blessings for a while. */
export const Altar = {
  boost: (tier: number) => 0.1 * tier,
  minutes: (tier: number) => 10 + 10 * tier,
};

// ---------------------------------------------------------------------------- content

export function addConstruction(c: GameContent): void {
  const res = (id: string, name: string, icon: string, value: number, description: string, type = ItemType.Material) =>
    c.resource(id, name, icon, value, description, type);
  const act = (id: string, name: string, skill: SkillId, level: number, seconds: number, xpAmount: number, inputs: [string, number][], out: string, count = 1) =>
    c.activity(id, name, skill, level, seconds, xpAmount, inputs.map(([i, n]) => a(i, n)), [a(out, count)]);

  // Stone, from Mining.
  res("limestone", "Limestone", "Lms", 8, "Soft pale stone. Cut it into blocks with Construction.", ItemType.Resource);
  res("marble", "Marble", "Mbl", 40, "Veined white marble. Cut it into blocks with Construction.", ItemType.Resource);
  c.activity("mine_limestone", "Quarry limestone", SkillId.Mining, 20, 3.0, 26, null, [a("limestone", 1)], ToolType.Pickaxe, 2);
  c.activity("mine_marble", "Quarry marble", SkillId.Mining, 55, 4.2, 70, null, [a("marble", 1)], ToolType.Pickaxe, 4);
  for (const [id, regions] of [["mine_limestone", ["ashfield", "cinderwood"]], ["mine_marble", ["greyspire", "ashen_wastes"]]] as const)
    for (const rid of regions) c.regions.get(rid)!.activities.push(id);

  // Nails, from Smithing.
  const nailMetals: [string, string, number][] = [["bronze", "Bronze", 3], ["iron", "Iron", 17], ["cindersteel", "Cindersteel", 33], ["moonsilver", "Moonsilver", 51], ["starmetal", "Starmetal", 69]];
  nailMetals.forEach(([key, name, level], i) => {
    res(`${key}_nails`, `${name} nails`, "Nl", 1 + i * 2, "Fifteen to an ingot. Construction joins frames with them.");
    act(`smith_${key}_nails`, `Forge ${name.toLowerCase()} nails`, SkillId.Smithing, level, 2.4, 12 + 12 * i, [[`${key}_ingot`, 1]], `${key}_nails`, 15);
  });

  // Bricks and cloth, from Crafting.
  res("fired_brick", "Fired brick", "Brk", 6, "A clay brick, fired hard. Construction lays them into walls.");
  res("bolt_of_cloth", "Bolt of cloth", "Clo", 25, "Woven linen. Construction stitches it into cushions and tapestries.");
  act("craft_fired_brick", "Fire clay bricks", SkillId.Crafting, 8, 2.4, 14, [["clay", 1]], "fired_brick");
  act("craft_bolt_of_cloth", "Weave a bolt of cloth", SkillId.Crafting, 12, 3.0, 28, [["linen", 3]], "bolt_of_cloth");

  // Construction: sawing, stonecutting and assembly.
  const woods: [string, string, string, number][] = [
    ["plank", "Plank", "birch_logs", 1], ["ash_plank", "Ash plank", "ash_logs", 15], ["ironwood_plank", "Ironwood plank", "ironwood_logs", 35],
    ["duskwood_plank", "Duskwood plank", "duskwood_logs", 55], ["glimmer_plank", "Glimmer plank", "glimmerwood_logs", 75],
  ];
  const frames: [string, string][] = [["wooden_frame", "Wooden frame"], ["sturdy_frame", "Sturdy frame"], ["ironwood_frame", "Ironwood frame"],
    ["duskwood_frame", "Duskwood frame"], ["glimmer_frame", "Glimmer frame"]];
  woods.forEach(([id, name, logs, level], i) => {
    res(id, name, "Pl" + (i + 1), 6 + 12 * i * i, "Sawn timber for frames.");
    act("saw_" + id, `Saw ${name.toLowerCase()}s`, SkillId.Construction, level, 2.4, 8 + 10 * i + 4 * i * i, [[logs, 1]], id);
    const [frame, frameName] = frames[i];
    res(frame, frameName, "Fr" + (i + 1), 60 + 120 * i * i, "A jointed timber frame: the bones of furniture, rooms and houses.");
    act("build_" + frame, `Assemble ${frameName.toLowerCase()}`, SkillId.Construction, level + 3, 4.0, 30 + 30 * i + 20 * i * i,
      [[id, 4], [`${nailMetals[i][0]}_nails`, 6]], frame);
  });
  res("stone_block", "Stone block", "Stn", 14, "Cut limestone, ready to lay.");
  res("marble_block", "Marble block", "Mrb", 70, "Polished marble.");
  act("cut_stone_block", "Cut limestone blocks", SkillId.Construction, 15, 2.6, 12, [["limestone", 1]], "stone_block");
  act("cut_marble_block", "Cut marble blocks", SkillId.Construction, 55, 3.2, 40, [["marble", 1]], "marble_block");
  res("brick_wall", "Brick wall section", "BWl", 90, "A prebuilt section of brick wall.");
  res("stone_wall", "Stone wall section", "SWl", 220, "A section of dressed limestone wall.");
  res("marble_column", "Marble column", "Col", 600, "A fluted marble column.");
  res("cushion", "Cushion", "Csh", 60, "A plump linen cushion.");
  res("tapestry", "Tapestry", "Tap", 300, "A woven wall hanging.");
  res("gilded_trim", "Gilded trim", "Gld", 450, "Gold leaf on carved timber, for the finest rooms.");
  act("build_brick_wall", "Lay a brick wall section", SkillId.Construction, 10, 4.0, 45, [["fired_brick", 10]], "brick_wall");
  act("build_stone_wall", "Lay a stone wall section", SkillId.Construction, 30, 4.4, 120, [["stone_block", 6], ["fired_brick", 2]], "stone_wall");
  act("build_marble_column", "Carve a marble column", SkillId.Construction, 60, 5.0, 260, [["marble_block", 4]], "marble_column");
  act("build_cushion", "Stitch a cushion", SkillId.Construction, 5, 3.0, 25, [["bolt_of_cloth", 1], ["flax", 2]], "cushion");
  act("build_tapestry", "Weave a tapestry", SkillId.Construction, 40, 5.0, 90, [["bolt_of_cloth", 4]], "tapestry");
  act("build_gilded_trim", "Gild a length of trim", SkillId.Construction, 50, 4.4, 200, [["ash_plank", 2], ["gold_ingot", 2]], "gilded_trim");
}

/** Recipe tab for a Construction activity. */
export function constructionGroup(id: string): string {
  if (id.startsWith("saw_")) return "Sawmill";
  if (id.startsWith("cut_")) return "Stonecutting";
  if (id.endsWith("_frame")) return "Frames";
  if (id.endsWith("_wall") || id.endsWith("_column")) return "Masonry";
  return "Fittings";
}
