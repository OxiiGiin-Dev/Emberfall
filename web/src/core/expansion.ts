// The skills-and-monsters expansion: Thieving, Agility, Hunter, Farming, Herblore, Firemaking, Sigilcraft and Prayer;
// more ways to train the original skills; more monsters and bosses, elites, bones; and failure rates.
// Everything here runs inside addExpansion(), after the base content exists (the modules import each other).
import {
  Ability, ActivityDef, ArmourWeight, ChanceOutput, CombatStyle, EquipSlot, FailKind, ItemDef, ItemType, SkillId, ToolType,
} from "./basics";
import { DropDef, MonsterAbility, MonsterAbilityKind, MonsterDef } from "./combat";
import type { GameContent } from "./content";
import {
  Metals, Regions, a, bonus, breath, deliver, drain, drop, enrage, kill, makeBoss, multiattack, poison, reach, regenerate, stun, weaponDice,
} from "./content";
import { PassiveMod, PassiveStat, PassiveStats } from "./feats";
import { addImbuedVariants, addJewelleryAndCapes } from "./jewellery";
import { addConstruction, constructionGroup } from "./house";
import { applyBalance } from "./balance";
import { addDungeons } from "./dungeons";
import { addLateGame } from "./endgame";
import { addSpellbook } from "./spellbook";
import { addWeapons } from "./weapons";
import { Charms, Familiars, pouchId } from "./summoning";
import { SlayerTrinkets } from "./slayer";
import { CursedPrefix, UnidentifiedPrefix, isUniqueText } from "./dnd";

// ---------------------------------------------------------------------------- definitions

export enum PatchType {
  Vegetable,
  Herb,
  Tree,
  Bush,
  FruitTree,
}

export const PatchTypes = {
  name(t: PatchType): string {
    return ["Vegetable patch", "Herb patch", "Tree patch", "Fruit bush", "Fruit tree"][t];
  },
  /** What grows there, for "Potato seeds go in a vegetable patch". */
  seedWord(t: PatchType): string {
    return ["seeds", "seeds", "saplings", "cuttings", "saplings"][t];
  },
  /** The farm's patches, in the order they unlock with Farming level. You start with two vegetable patches. */
  layout: [
    { type: PatchType.Vegetable, level: 1 },
    { type: PatchType.Vegetable, level: 1 },
    { type: PatchType.Herb, level: 6 },
    { type: PatchType.Bush, level: 10 },
    { type: PatchType.Tree, level: 15 },
    { type: PatchType.Vegetable, level: 20 },
    { type: PatchType.Herb, level: 25 },
    { type: PatchType.FruitTree, level: 25 },
    { type: PatchType.Bush, level: 35 },
    { type: PatchType.Tree, level: 40 },
    { type: PatchType.Herb, level: 45 },
    { type: PatchType.Vegetable, level: 50 },
    { type: PatchType.FruitTree, level: 60 },
    { type: PatchType.Herb, level: 70 },
  ] as const,
};

/** A seed or sapling and what it grows into. */
export interface SeedDef {
  /** The seed item. */
  id: string;
  name: string;
  type: PatchType;
  level: number;
  /** Real seconds to grow (at base speed). */
  growSeconds: number;
  plantXp: number;
  /** XP per item harvested. */
  harvestXp: number;
  product: string;
  yieldMin: number;
  yieldMax: number;
  /** Gold at the seed merchant, or 0 if it only drops. */
  price: number;
}

export type PotionContext = "combat" | "skilling";

export interface PotionDef {
  id: string;
  name: string;
  level: number;
  herb: string;
  secondary: string | null;
  xp: number;
  /** Effect potions: what they do and for how long. */
  mods: PassiveMod[];
  duration: number;
  context: PotionContext;
  /** Healing potions: HP restored (eaten like food). */
  heals: number;
  /** Prayer potions: share of max prayer restored (plus 5 points). */
  prayer: number;
}

export interface BlessingDef {
  id: string;
  name: string;
  level: number;
  /** Prayer points drained per second while in use (before Prayer level makes it cheaper). */
  drain: number;
  mods: PassiveMod[];
  /** Combat blessings drain while you fight; skilling blessings while you train a non-combat skill. */
  context: "combat" | "skilling";
}

/** Prayer points restored by offering one bone from the bank (cheapest bones are offered first). */
export const BonePrayer: Record<string, number> = {
  bones: 4, ashes: 5, big_bones: 8, heavy_bones: 14, giant_bones: 22, infernal_ashes: 28, ancient_bones: 32, wyrm_bones: 50,
};

/** Prayer XP per bone. */
export const BoneXp: Record<string, number> = {
  bones: 5, ashes: 8, big_bones: 15, heavy_bones: 30, giant_bones: 55, infernal_ashes: 65, ancient_bones: 85, wyrm_bones: 150,
};

/** Monsters with no bones to drop. */
const Incorporeal = new Set([
  "ember_sprite", "will_o_wisp", "dust_wraith", "ironhide_golem", "obsidian_sentinel", "sand_djinn", "glass_colossus",
  "lava_imp", "scarecrow_husk", "charred_treant",
]);

const mod = (stat: PassiveStat, value: number): PassiveMod => ({ stat, value });

// ---------------------------------------------------------------------------- entry point

export function addExpansion(c: GameContent): void {
  addItems(c);
  addGathering(c);
  addHunter(c);
  addThieving(c);
  addAgility(c);
  addFarming(c);
  addCookingAndCrafting(c);
  addFiremaking(c);
  addSigilcraft(c);
  addSpellbook(c);
  addHerblore(c);
  addPrayer(c);
  addSmithing(c);
  addWeapons(c);
  addJewelleryAndCapes(c);
  addConstruction(c);
  addMonsters(c);
  addBosses(c);
  addDungeons(c);
  addLateGame(c);
  addImbuedVariants(c);
  addMonsterDrops(c);
  addSummoning(c);
  addElites(c);
  addSlayerTrinkets(c);
  addMagicItemVariants(c);
  c.items.add(new ItemDef({ id: "bandage", name: "Bandage", icon: "Bnd", type: ItemType.Food, stackable: true, value: 4, heals: 12,
    description: "Clean linen strips. Heals 12; used automatically like food." }));
  applyFailRates(c);
  addGuilds(c);
  assignGroups(c);
  addMoreQuests(c);
  applyBalance(c);
}

function addMoreQuests(c: GameContent): void {
  const R = Regions;
  const q = (id: string, name: string, area: string, giver: string, text: string, requires: string[],
    objectives: ReturnType<typeof kill>[], gold: number, combatXp: number, qp: number,
    xp: [SkillId, number][] = [], items: [string, number][] = []) => {
    const def = c.quest(id, name, area, giver, text, requires, objectives, gold, combatXp, 0, qp);
    for (const [skill, amount] of xp) def.rewardXp.push({ skill, xp: amount });
    for (const [itemId, count] of items) def.rewardItems.push(a(itemId, count));
    return def;
  };
  q("fresh_catch", "A Fresh Catch", R.Ashfield, "Baker Tamsin", "The bakery is making fish pies and needs cooked sardines. Burnt ones won't do.",
    [], [reach(SkillId.Cooking, 15), deliver("cooked_sardine", 15)], 250, 0, 1, [[SkillId.Cooking, 1500]], [["bread", 10]]);
  q("bones_for_the_chapel", "Bones for the Chapel", R.Ashfield, "Brother Aldric", "The chapel shrine needs bones for its rites. Bring some, and Aldric will teach you to pray properly.",
    [], [deliver("bones", 25)], 100, 0, 1, [[SkillId.Prayer, 1000]]);
  q("green_thumb", "Green Thumb", R.Ashfield, "Farmer Odo", "Odo will part with his good seed stock if you can show him a decent potato harvest.",
    [], [reach(SkillId.Farming, 10), deliver("potato", 20)], 150, 0, 1, [[SkillId.Farming, 1500]],
    [["onion_seed", 10], ["cabbage_seed", 5], ["redberries_seed", 3]]);
  q("pest_control", "Pest Control", R.Ashfield, "Captain Hale", "The hedge spiders are breeding, and someone has seen an elite goblin. Deal with both.",
    ["goblin_trouble"], [kill("hedge_spider", 20), kill("elite_goblin_skulker", 1)], 500, 3000, 2, [], [["tonic_accuracy", 5]]);
  q("elite_hunter", "Elite Hunter", R.Ashfield, "Captain Hale", "Elite beasts are turning up all over the outskirts. Hale wants the worst of them gone.",
    ["pest_control"], [kill("elite_ash_wolf", 3), kill("elite_barrow_skeleton", 3)], 3000, 12000, 2, [], [["uncut_jade", 2], ["uncut_garnet", 1]]);

  q("trappers_apprentice", "Trapper's Apprentice", R.Cinderwood, "Huntswoman Brea", "Brea needs wolf pelts for the winter, and an apprentice who knows a snare from a noose.",
    [], [reach(SkillId.Hunter, 20), deliver("wolf_pelt", 10)], 400, 0, 1, [[SkillId.Hunter, 4000]]);
  q("light_the_beacons", "Light the Beacons", R.Cinderwood, "Warden Fen", "The signal beacons along the Cinderwood road have gone out. Bring pine and light them.",
    [], [reach(SkillId.Firemaking, 25), deliver("pine_logs", 30)], 300, 0, 1, [[SkillId.Firemaking, 5000]]);
  q("redcaps_reckoning", "Redcap's Reckoning", R.Cinderwood, "Ranger Coll", "With the Thornmother gone, the bandits have a new leader. Coll wants him stopped.",
    ["the_thornmother"], [kill("redcap", 1)], 2500, 15000, 3);

  q("witchbrew", "Witchbrew", R.Duskmire, "Sister Maren", "The refugees need healing draughts. Maren will share her recipes if you can brew.",
    [], [reach(SkillId.Herblore, 30), deliver("healing_draught", 5)], 800, 0, 2, [[SkillId.Herblore, 8000]], [["vial", 20]]);
  q("sunken_sigils", "The Sunken Sigils", R.Duskmire, "Scholar Vey", "Vey is restoring the drowned library's wards. She needs ember sigils, lots of them.",
    [], [reach(SkillId.Sigilcraft, 25), deliver("ember_sigil", 50)], 600, 0, 1, [[SkillId.Sigilcraft, 6000]], [["storm_sigil", 25]]);
  q("the_old_croc", "The Old Croc", R.Duskmire, "Sister Maren", "Something huge has been taking boats in the mire. Mossjaw is awake.",
    ["old_mother_gloam"], [kill("mossjaw", 1)], 5000, 30000, 3);

  q("cliffside_courier", "Cliffside Courier", R.Greyspire, "Warden Holt", "The high outposts need food, and the only way up is the cliff path.",
    [], [reach(SkillId.Agility, 45), deliver("cooked_glowfin", 20)], 2000, 0, 2, [[SkillId.Agility, 15000]]);
  q("storm_chaser", "Storm Chaser", R.Greyspire, "Warden Holt", "With Skarn gone, the storm griffon has claimed the peaks.",
    ["the_stone_king"], [kill("vyrnax", 1)], 9000, 60000, 3);

  q("tomb_raider", "Tomb Raider", R.AshenWastes, "Pilgrim Sefa", "The old tombs hold relics the pilgrims want back. Quietly.",
    [], [reach(SkillId.Thieving, 60), deliver("uncut_opal", 3)], 4000, 0, 2, [[SkillId.Thieving, 30000]]);
  q("shattered_glass", "Shattered Glass", R.AshenWastes, "Pilgrim Sefa", "The Glass Colossus guards the road to the ruined throne. Break it.",
    ["the_ashen_tyrant"], [kill("glass_colossus", 1)], 14000, 100000, 3);

  q("heart_of_the_mountain", "Heart of the Mountain", R.Vents, "Foreman Dagny", "Dagny's last job: emberheart from the deepest seams.",
    [], [reach(SkillId.Mining, 80), deliver("emberheart_ore", 25)], 10000, 0, 2, [[SkillId.Mining, 60000]]);
  q("silence_the_herald", "Silence the Herald", R.Vents, "Archivist Orren", "Ignaros speaks for the wyrm. Silence him.",
    ["into_the_vents"], [kill("ignaros", 1)], 20000, 150000, 4);
}

/** Sorts recipes into tabs: smithing by metal, crafting by kind, cooking by source, and so on. */
function assignGroups(c: GameContent): void {
  const metalOf = (id: string) => Metals.find(m => id.startsWith("smith_" + m.key + "_"));
  const raw = (def: ActivityDef) => def.inputs.find(i => i.itemId.startsWith("raw_"))?.itemId ?? "";
  const game = new Set(["raw_rabbit", "raw_boar", "raw_venison", "raw_salamander"]);
  for (const def of c.activities.all) {
    const id = def.id;
    const out = def.outputs.length ? c.items.get(def.outputs[0].itemId) : null;
    switch (def.skill) {
      case SkillId.Smithing:
        if (id.startsWith("smelt_")) def.group = "Smelting";
        else if (id.endsWith("_nails")) def.group = "Nails";
        else if (id.includes("harpoon")) def.group = "Fishing tools";
        else def.group = (metalOf(id)?.name ?? "Other") + " equipment";
        break;
      case SkillId.Fletching:
        def.group = id.includes("shafts") ? "Arrow shafts" : id.endsWith("_arrows") ? "Arrows" : id.endsWith("_quiver") ? "Quivers"
          : id.includes("bow") ? "Bows" : "Tools";
        break;
      case SkillId.Crafting:
        if (id.startsWith("cut_")) def.group = "Gem cutting";
        else if (id === "craft_fired_brick" || id === "craft_bolt_of_cloth") def.group = "Building materials";
        else if (id.endsWith("_ring") || id.endsWith("_amulet") || id.endsWith("_charm"))
          def.group = id.startsWith("craft_moonsilver_") ? "Moonsilver jewellery" : id.startsWith("craft_emberheart_") ? "Emberheart jewellery" : "Gold jewellery";
        else if (id.endsWith("_staff")) def.group = "Staffs";
        else if (out && out.weight === ArmourWeight.Light) def.group = "Robes";
        else if (out && out.weight === ArmourWeight.Medium) def.group = "Leather";
        else def.group = "Spinning and pottery";
        break;
      case SkillId.Cooking:
        def.group = game.has(raw(def)) ? "Game" : raw(def) ? "Fish" : "Farm dishes";
        break;
      case SkillId.Herblore: {
        const p = c.potions.find(x => "brew_" + x.id === id);
        def.group = !p ? "Other" : p.heals > 0 || p.prayer > 0 ? "Restoratives" : p.context === "skilling" ? "Skilling brews" : "Combat potions";
        break;
      }
      case SkillId.Construction:
        def.group = constructionGroup(id);
        break;
      case SkillId.Sigilcraft:
        def.group = id.startsWith("weave_") ? "Mantles" : "Sigils";
        break;
      case SkillId.Prayer:
        def.group = id.startsWith("offer_") ? "Shrine offerings" : "Burying";
        break;
      case SkillId.Thieving:
        def.group = c.regions.regionsFor(id)[0]?.name ?? "";
        break;
      default:
        break;
    }
  }
}

/** Hourly gathering limit outside guilds: a base for the skill plus 3 per level. */
/** Gathering limits refill fully over this many seconds (20 minutes). Farming has no limit. */
export const GatherWindowSeconds = 1200;

/** Seconds of gathering allowed per 20-minute window at level 0 (each level adds 3 more). Farming has no limit. */
export const GatherLimits: Partial<Record<SkillId, number>> = {
  [SkillId.Mining]: 600, [SkillId.Woodcutting]: 600, [SkillId.Fishing]: 600, [SkillId.Hunter]: 600,
};

function addGuilds(c: GameContent): void {
  const g = (id: string, name: string, skill: SkillId, regionId: string, expert: boolean, level: number, quest: string | null, description: string) =>
    c.guilds.push({ id, name, skill, regionId, expert, level, quest, poolMultiplier: expert ? 2 : 1.5, xpBonus: expert ? 0.1 : 0.05, description });
  g("miners_guild", "Miners' Guild", SkillId.Mining, "cinderwood", false, 40, null,
    "A warren of tunnels under the Cinderwood hills, open to any miner who knows their trade.");
  g("woodcutters_lodge", "Woodcutters' Lodge", SkillId.Woodcutting, "cinderwood", false, 40, null,
    "Managed woodland where the lodge replants faster than you can chop.");
  g("fishing_guild", "Fishing Guild", SkillId.Fishing, "duskmire", false, 50, null,
    "Stocked ponds and a long pier over the deepest pools of the mire.");
  g("hunters_lodge", "Hunters' Lodge", SkillId.Hunter, "greyspire", false, 45, null,
    "Trapping grounds high on the moor, kept by the lodge's gamekeepers.");
  g("deep_mine", "The Deep Mine", SkillId.Mining, "emberdeep", true, 75, "deep_veins",
    "Expert area. Seams that run all the way down to the vents. Only Foreman Dagny's best get the key.");
  g("elderwood_grove", "Elderwood Grove", SkillId.Woodcutting, "ashen_wastes", true, 75, "embers_in_the_wood",
    "Expert area. An ancient grove that survived the burning.");
  g("abyssal_pier", "Abyssal Pier", SkillId.Fishing, "emberdeep", true, 80, "a_fishers_favour",
    "Expert area. A pier over a lake of warm, glowing water. Old Pell's recommendation gets you in.");
  g("wildwarden_reserve", "Wildwarden Reserve", SkillId.Hunter, "ashen_wastes", true, 80, "the_stone_king",
    "Expert area. A walled reserve where the wardens raise rare game.");
}

// ---------------------------------------------------------------------------- items

function addItems(c: GameContent): void {
  const r = (id: string, name: string, icon: string, value: number, description: string, type = ItemType.Resource, tier = 0) =>
    c.resource(id, name, icon, value, description, type, tier);

  r("clay", "Clay", "Cly", 2, "Soft clay. Shape it into vials with Crafting.");
  r("sigilstone", "Sigilstone", "Sgs", 4, "Blank stone that holds a magical mark. Inscribe it with Sigilcraft.");
  r("dense_sigilstone", "Dense sigilstone", "DSg", 15, "Heavier sigilstone that takes the stronger marks.");
  r("pine_logs", "Pine logs", "Pin", 4, "Resinous pine. Burns bright.");
  r("elder_logs", "Elder logs", "Eld", 40, "Old, slow-grown elder wood.");
  r("emberbark_logs", "Emberbark logs", "Emb", 300, "Bark that smoulders for days. From the trees around the vents.");

  for (const [key, name, icon, value] of [["sardine", "sardines", "Sar", 3], ["trout", "trout", "Trt", 8], ["carp", "carp", "Crp", 14],
    ["stormray", "stormray", "Sry", 50], ["magmafin", "magmafin", "Mgf", 120]] as [string, string, string, number][])
    r("raw_" + key, "Raw " + name, icon, value, "Needs cooking.");
  for (const [key, name, icon, value] of [["rabbit", "rabbit", "Rab", 3], ["boar", "boar meat", "Bor", 12], ["venison", "venison", "Ven", 25],
    ["salamander", "salamander meat", "Sal", 45]] as [string, string, string, number][])
    r("raw_" + key, "Raw " + name, icon, value, "Game from Hunter. Needs cooking.");

  const secondaries: [string, string, string, number, string][] = [
    ["rabbit_foot", "Rabbit's foot", "RFt", 5, "Lucky, apparently. A Herblore ingredient."],
    ["glowmoth_wings", "Glowmoth wings", "GmW", 10, "Faintly luminous dust. A Herblore ingredient."],
    ["wolf_fang", "Wolf fang", "WFn", 18, "A Herblore ingredient."],
    ["boar_tusk", "Boar tusk", "BTk", 25, "A Herblore ingredient."],
    ["toad_venom", "Mire toad venom", "TVn", 35, "Handle with care. A Herblore ingredient."],
    ["elk_antler", "Elk antler", "Ant", 45, "Ground into powder for Herblore."],
    ["hopper_horn", "Rockhopper horn", "HHn", 60, "A Herblore ingredient."],
    ["salamander_scale", "Salamander scale", "SSc", 80, "Still warm. A Herblore ingredient."],
    ["drake_heart", "Drakeling heart", "DHt", 150, "It glows. A Herblore ingredient."],
  ];
  for (const [id, name, icon, value, desc] of secondaries) r(id, name, icon, value, desc, ItemType.Material);

  r("vial", "Vial", "Vil", 2, "A clay vial. Potions are brewed in these.", ItemType.Material);
  for (const [id, name, value] of [["arcane_sigil", "Arcane sigil", 3], ["frost_sigil", "Frost sigil", 5], ["ember_sigil", "Ember sigil", 8],
    ["storm_sigil", "Storm sigil", 14], ["star_sigil", "Star sigil", 25]] as [string, string, number][])
    r(id, name, name.substring(0, 2) + "S", value, "Used up by spells. Each spell except Ember Bolt needs its sigil in your bank.", ItemType.Material);

  for (const [id, name, value] of [["bones", "Bones", 2], ["big_bones", "Big bones", 6], ["heavy_bones", "Heavy bones", 15],
    ["giant_bones", "Giant bones", 30], ["ancient_bones", "Ancient bones", 60], ["wyrm_bones", "Wyrm bones", 200],
    ["ashes", "Ashes", 3], ["infernal_ashes", "Infernal ashes", 35]] as [string, string, number][])
    r(id, name, "Bn", value, `Bury or offer them for ${BoneXp[id]} Prayer XP (more at a shrine).`);

  c.items.add(new ItemDef({ id: "bread", name: "Bread", icon: "Brd", type: ItemType.Food, value: 6, heals: 10, description: "Fresh from a stall. Heals 10." }));
}

// ---------------------------------------------------------------------------- gathering

function addToRegions(c: GameContent, activityId: string, ...regionIds: string[]): void {
  for (const id of regionIds) c.regions.get(id)!.activities.push(activityId);
}

function setUp(c: GameContent, id: string, init: Partial<ActivityDef>): ActivityDef {
  const def = c.activities.get(id)!;
  Object.assign(def, init);
  return def;
}

function addGathering(c: GameContent): void {
  const mine = (id: string, name: string, level: number, seconds: number, xp: number, ore: string, tier: number, regions: string[], extras: ChanceOutput[] = []) => {
    c.activity(id, name, SkillId.Mining, level, seconds, xp, null, [a(ore, 1)], ToolType.Pickaxe, tier);
    setUp(c, id, { extras });
    addToRegions(c, id, ...regions);
  };
  mine("mine_clay", "Mine clay", 5, 2.6, 18, "clay", 1, ["ashfield", "cinderwood"]);
  mine("mine_sigilstone", "Mine sigilstone", 10, 2.6, 12, "sigilstone", 1, ["ashfield", "duskmire"]);
  mine("mine_gems", "Mine a gem rock", 40, 5.0, 65, "uncut_lapis", 3, ["duskmire", "greyspire"], [
    { itemId: "uncut_jade", min: 1, max: 1, chance: 0.3 }, { itemId: "uncut_garnet", min: 1, max: 1, chance: 0.12 },
    { itemId: "uncut_opal", min: 1, max: 1, chance: 0.04 }, { itemId: "uncut_sunstone", min: 1, max: 1, chance: 0.01 }]);
  mine("mine_dense_sigilstone", "Mine dense sigilstone", 45, 4.0, 40, "dense_sigilstone", 3, ["greyspire", "ashen_wastes"]);

  const chop = (id: string, name: string, level: number, seconds: number, xp: number, logs: string, tier: number, regions: string[]) => {
    c.activity(id, name, SkillId.Woodcutting, level, seconds, xp, null, [a(logs, 1)], ToolType.Hatchet, tier);
    addToRegions(c, id, ...regions);
  };
  chop("chop_pine", "Chop pines", 20, 3.8, 40, "pine_logs", 2, ["cinderwood", "duskmire"]);
  chop("chop_elder", "Chop elders", 52, 5.4, 120, "elder_logs", 3, ["greyspire", "ashen_wastes"]);
  chop("chop_emberbark", "Chop emberbark trees", 90, 8.0, 320, "emberbark_logs", 6, ["emberdeep"]);

  const fish = (id: string, name: string, level: number, seconds: number, xp: number, raw: string, tier: number, regions: string[]) => {
    c.activity(id, name, SkillId.Fishing, level, seconds, xp, null, [a(raw, 1)], ToolType.FishingGear, tier);
    addToRegions(c, id, ...regions);
  };
  fish("fish_sardine", "Net sardines", 8, 3.2, 20, "raw_sardine", 1, ["ashfield"]);
  fish("fish_trout", "Fly-fish for trout", 22, 3.6, 50, "raw_trout", 2, ["cinderwood"]);
  fish("fish_carp", "Fish for carp", 36, 4.2, 75, "raw_carp", 2, ["duskmire"]);
  fish("fish_stormray", "Harpoon stormrays", 62, 5.4, 115, "raw_stormray", 3, ["greyspire", "ashen_wastes"]);
  fish("fish_magmafin", "Spear magmafin", 85, 6.4, 160, "raw_magmafin", 4, ["emberdeep"]);
}

function addHunter(c: GameContent): void {
  const hunt = (id: string, name: string, level: number, seconds: number, xp: number, output: string, region: string, extras: ChanceOutput[] = []) => {
    c.activity(id, name, SkillId.Hunter, level, seconds, xp, null, [a(output, 1)]);
    setUp(c, id, { extras });
    addToRegions(c, id, region);
  };
  const x = (itemId: string, chance: number, min = 1, max = 1): ChanceOutput => ({ itemId, min, max, chance });
  hunt("hunt_rabbits", "Snare rabbits", 1, 3.6, 12, "raw_rabbit", "ashfield", [x("rabbit_foot", 0.15), x("rough_hide", 0.2)]);
  hunt("hunt_glowmoths", "Net glowmoths", 10, 3.6, 24, "glowmoth_wings", "ashfield");
  hunt("hunt_wolves", "Trap grey wolves", 20, 4.2, 45, "wolf_pelt", "cinderwood", [x("wolf_fang", 0.3)]);
  hunt("hunt_boar", "Hunt wild boar", 30, 4.6, 65, "raw_boar", "cinderwood", [x("boar_hide", 0.4), x("boar_tusk", 0.25)]);
  hunt("hunt_toads", "Catch mire toads", 38, 4.4, 80, "toad_venom", "duskmire");
  hunt("hunt_elk", "Track frost elk", 48, 5.0, 105, "raw_venison", "greyspire", [x("elk_antler", 0.25)]);
  hunt("hunt_hoppers", "Snare rockhoppers", 58, 5.0, 130, "hopper_horn", "greyspire");
  hunt("hunt_salamanders", "Hunt salamanders", 65, 5.4, 155, "raw_salamander", "ashen_wastes", [x("salamander_scale", 0.3), x("drake_scale", 0.05)]);
  hunt("hunt_drakelings", "Trap drakelings", 78, 6.0, 200, "drake_scale", "emberdeep", [x("drake_heart", 0.25)]);
}

function addThieving(c: GameContent): void {
  const x = (itemId: string, chance: number, min = 1, max = 1): ChanceOutput => ({ itemId, min, max, chance });
  const steal = (id: string, name: string, level: number, seconds: number, xp: number, gold: [number, number] | null,
    outputs: [string, number][], region: string, damage: number, extras: ChanceOutput[] = []) => {
    c.activity(id, name, SkillId.Thieving, level, seconds, xp, null, outputs.map(([i, n]) => a(i, n)));
    setUp(c, id, { gold, extras, failDamage: damage });
    addToRegions(c, id, region);
  };
  steal("thieve_farmer", "Pickpocket a farmer", 1, 2.4, 8, [2, 6], [], "ashfield", 2,
    [x("potato_seed", 0.15, 1, 3), x("onion_seed", 0.08, 1, 2), x("mossleaf_seed", 0.03)]);
  steal("thieve_bakery", "Steal from the bakery stall", 5, 3.0, 16, null, [["bread", 1]], "ashfield", 3);
  steal("thieve_guard", "Pickpocket a town guard", 12, 2.4, 30, [10, 25], [], "ashfield", 5, [x("bronze_arrows", 0.1, 5, 10)]);
  steal("thieve_bandit", "Pickpocket a bandit", 18, 2.6, 45, [15, 40], [], "cinderwood", 6,
    [x("iron_arrows", 0.12, 5, 15), x("redroot_seed", 0.04)]);
  steal("thieve_gem_stall", "Steal from a gem stall", 25, 4.0, 70, null, [["uncut_lapis", 1]], "cinderwood", 7,
    [x("uncut_jade", 0.2), x("uncut_garnet", 0.06)]);
  steal("thieve_ranger", "Pickpocket a ranger", 32, 2.6, 75, [25, 60], [], "cinderwood", 8, [x("sunpetal_seed", 0.05), x("ash_sapling", 0.03)]);
  steal("thieve_smuggler", "Rob a smuggler's cache", 38, 4.0, 110, [40, 100], [], "duskmire", 10,
    [x("uncut_garnet", 0.05), x("iron_ingot", 0.2, 1, 3)]);
  steal("thieve_witch", "Pickpocket a hedge witch", 45, 2.8, 120, [30, 80], [], "duskmire", 11,
    [x("frost_sigil", 0.2, 3, 8), x("duskcap_seed", 0.05), x("vial", 0.2, 1, 3)]);
  steal("thieve_warden", "Pickpocket a warden", 52, 2.8, 150, [60, 140], [], "greyspire", 13,
    [x("wyrmwort_seed", 0.04), x("cedar_sapling", 0.03)]);
  steal("thieve_strongbox", "Crack a miner's strongbox", 58, 5.0, 230, [80, 200], [], "greyspire", 15,
    [x("starmetal_ore", 0.3, 1, 3), x("gold_ingot", 0.15), x("uncut_opal", 0.03)]);
  steal("thieve_tomb", "Loot a burial tomb", 64, 5.0, 270, [100, 260], [], "ashen_wastes", 17,
    [x("uncut_opal", 0.05), x("uncut_sunstone", 0.01), x("giant_bones", 0.3, 1, 2)]);
  steal("thieve_pilgrim", "Pickpocket a pilgrim", 70, 3.0, 210, [90, 200], [], "ashen_wastes", 18,
    [x("starbloom_seed", 0.03), x("ironwood_sapling", 0.03)]);
  steal("thieve_cultist", "Pickpocket a wyrm cultist", 78, 3.0, 260, [140, 320], [], "emberdeep", 20,
    [x("star_sigil", 0.2, 3, 8), x("ember_sigil", 0.2, 5, 10)]);
  steal("thieve_hoard", "Raid the wyrm's hoard", 88, 6.0, 480, [300, 700], [], "emberdeep", 25,
    [x("uncut_sunstone", 0.04), x("emberheart_ore", 0.1), x("phoenix_bloom_seed", 0.02)]);
}

function addAgility(c: GameContent): void {
  const course = (id: string, name: string, level: number, seconds: number, xp: number, region: string, damage: number) => {
    c.activity(id, name, SkillId.Agility, level, seconds, xp, null, null);
    setUp(c, id, { failDamage: damage });
    addToRegions(c, id, region);
  };
  course("agility_ashfield", "Ashfield rooftop run", 1, 24, 30, "ashfield", 3);
  course("agility_cinderwood", "Cinderwood canopy course", 15, 26, 60, "cinderwood", 6);
  course("agility_duskmire", "Duskmire stilt run", 30, 28, 100, "duskmire", 10);
  course("agility_greyspire", "Greyspire cliff climb", 45, 30, 150, "greyspire", 14);
  course("agility_ashen", "Ashen ruins run", 60, 32, 220, "ashen_wastes", 18);
  course("agility_emberdeep", "Emberdeep lava leaps", 75, 34, 310, "emberdeep", 24);
}

// ---------------------------------------------------------------------------- farming

function addFarming(c: GameContent): void {
  const crop = (key: string, name: string, icon: string, heals: number, value: number) =>
    c.items.add(new ItemDef({ id: key, name, icon, type: ItemType.Food, value, heals, description: `Fresh from the farm. Heals ${heals}, or cook it into something better.` }));
  const herb = (key: string, name: string, icon: string, value: number) =>
    c.resource(key, name, icon, value, "A Herblore herb. Grow it in a herb patch.", ItemType.Material);
  const seed = (s: SeedDef) => {
    c.items.add(new ItemDef({
      id: s.id, name: s.name, icon: s.type === PatchType.Tree || s.type === PatchType.FruitTree ? "Spl" : s.type === PatchType.Bush ? "Ctg" : "Sd", type: ItemType.Seed, value: Math.max(1, Math.floor(s.price / 2) || s.level),
      description: `Plant in a ${PatchTypes.name(s.type).toLowerCase()} at Farming ${s.level} (Farm tab).`,
    }));
    c.seeds.push(s);
  };
  const S = (id: string, name: string, type: PatchType, level: number, minutes: number, plantXp: number, harvestXp: number,
    product: string, yieldMin: number, yieldMax: number, price: number): SeedDef =>
    ({ id, name, type, level, growSeconds: minutes * 60, plantXp, harvestXp, product, yieldMin, yieldMax, price });

  const crops: [string, string, string, number, number, number, number, number, number, number, PatchType, string, number, number][] = [
    // key, name, icon, heals, value, level, minutes, plantXp, harvestXp, price, patch, seed name, yield min, max
    ["potato", "Potato", "Pot", 4, 2, 1, 4, 8, 9, 2, PatchType.Vegetable, "Potato seeds", 3, 7],
    ["onion", "Onion", "Oni", 4, 3, 5, 5, 10, 11, 4, PatchType.Vegetable, "Onion seeds", 3, 7],
    ["redberries", "Redberries", "Rbr", 6, 5, 10, 10, 12, 14, 10, PatchType.Bush, "Redberry cuttings", 4, 8],
    ["cabbage", "Cabbage", "Cab", 5, 4, 12, 6, 14, 15, 8, PatchType.Vegetable, "Cabbage seeds", 3, 7],
    ["tomato", "Tomato", "Tom", 6, 6, 20, 8, 20, 22, 15, PatchType.Vegetable, "Tomato seeds", 3, 7],
    ["apple", "Apple", "Apl", 8, 8, 25, 60, 40, 25, 80, PatchType.FruitTree, "Apple sapling", 5, 10],
    ["sweetcorn", "Sweetcorn", "Crn", 8, 10, 30, 10, 28, 30, 30, PatchType.Vegetable, "Sweetcorn seeds", 3, 7],
    ["strawberry", "Strawberry", "Str", 10, 15, 40, 12, 35, 40, 60, PatchType.Bush, "Strawberry cuttings", 4, 8],
    ["watermelon", "Watermelon", "Wml", 12, 25, 55, 15, 50, 60, 120, PatchType.Vegetable, "Watermelon seeds", 3, 7],
    ["goldberries", "Goldberries", "Gbr", 14, 35, 65, 18, 60, 75, 0, PatchType.Bush, "Goldberry cuttings", 4, 8],
    ["emberfruit", "Emberfruit", "Emf", 18, 45, 70, 120, 120, 90, 0, PatchType.FruitTree, "Emberfruit sapling", 6, 12],
  ];
  for (const [key, name, icon, heals, value, level, minutes, plantXp, harvestXp, price, patch, seedName, yMin, yMax] of crops) {
    crop(key, name, icon, heals, value);
    seed(S(key + "_seed", seedName, patch, level, minutes, plantXp, harvestXp, key, yMin, yMax, price));
  }
  const herbs: [string, string, string, number, number, number, number, number, number][] = [
    // key, name, icon, value, level, minutes, plantXp, harvestXp, price
    ["mossleaf", "Mossleaf", "Mos", 8, 6, 10, 11, 13, 10],
    ["redroot", "Redroot", "Red", 14, 12, 11, 14, 17, 30],
    ["sunpetal", "Sunpetal", "Sun", 22, 20, 12, 18, 22, 60],
    ["silverleaf", "Silverleaf", "Slv", 35, 28, 14, 24, 29, 100],
    ["duskcap", "Duskcap", "Dsc", 50, 36, 16, 30, 38, 160],
    ["wyrmwort", "Wyrmwort", "Wyr", 75, 46, 18, 40, 50, 250],
    ["embermoss", "Embermoss", "Emo", 110, 56, 20, 52, 65, 400],
    ["starbloom", "Starbloom", "Stb", 160, 68, 24, 66, 84, 0],
    ["phoenix_bloom", "Phoenix bloom", "Phx", 250, 80, 30, 85, 110, 0],
  ];
  for (const [key, name, icon, value, level, minutes, plantXp, harvestXp, price] of herbs) {
    herb(key, name, icon, value);
    seed(S(key + "_seed", name + " seeds", PatchType.Herb, level, minutes, plantXp, harvestXp, key, 2, 5, price));
  }
  const trees: [string, string, string, number, number, number, number, number, number, number][] = [
    // key, name, logs, level, minutes, plantXp, xpPerLog, min, max, price
    ["ash", "Ash sapling", "ash_logs", 15, 30, 15, 15, 15, 25, 200],
    ["cedar", "Cedar sapling", "cedar_logs", 28, 40, 25, 25, 15, 25, 600],
    ["ironwood", "Ironwood sapling", "ironwood_logs", 42, 50, 40, 40, 15, 25, 1500],
    ["duskwood", "Duskwood sapling", "duskwood_logs", 56, 60, 60, 60, 15, 25, 4000],
    ["glimmerwood", "Glimmerwood sapling", "glimmerwood_logs", 72, 80, 90, 90, 15, 25, 0],
    ["emberbark", "Emberbark sapling", "emberbark_logs", 85, 100, 130, 130, 10, 20, 0],
  ];
  for (const [key, name, logs, level, minutes, plantXp, xpPerLog, min, max, price] of trees)
    seed(S(key + "_sapling", name, PatchType.Tree, level, minutes, plantXp, xpPerLog, logs, min, max, price));
}

// ---------------------------------------------------------------------------- production

function addCookingAndCrafting(c: GameContent): void {
  // Fish and game: addFood makes cooked_<key> and a Cook recipe from raw_<key>.
  c.addFood("sardine", "Sardines", "Sar", 8, 40, 16, 8);
  c.addFood("trout", "Trout", "Trt", 20, 70, 30, 18);
  c.addFood("carp", "Carp", "Crp", 34, 100, 45, 30);
  c.addFood("stormray", "Stormray", "Sry", 60, 160, 85, 110);
  c.addFood("magmafin", "Magmafin", "Mgf", 82, 240, 160, 260);
  c.addFood("rabbit", "Roast rabbit", "Rab", 1, 30, 14, 6);
  c.addFood("boar", "Roast boar", "Bor", 28, 85, 42, 25);
  c.addFood("venison", "Venison steak", "Ven", 44, 120, 60, 50);
  c.addFood("salamander", "Grilled salamander", "Sal", 63, 175, 90, 90);

  const dish = (id: string, name: string, icon: string, level: number, xp: number, heals: number, value: number, inputs: [string, number][]) => {
    c.items.add(new ItemDef({ id, name, icon, type: ItemType.Food, value, heals, description: "Heals " + heals + " hit points. Eaten automatically in combat when your health runs low." }));
    c.activity("cook_" + id, "Make " + name.toLowerCase(), SkillId.Cooking, level, 3.0, xp, inputs.map(([i, n]) => a(i, n)), [a(id, 1)]);
  };
  dish("baked_potato", "Baked potato", "BPt", 8, 35, 20, 10, [["potato", 1]]);
  dish("vegetable_stew", "Vegetable stew", "Stw", 20, 75, 40, 25, [["potato", 1], ["onion", 1], ["cabbage", 1]]);
  dish("tomato_soup", "Tomato soup", "Sup", 30, 95, 50, 35, [["tomato", 2]]);
  dish("corn_bread", "Corn bread", "CBr", 40, 120, 65, 50, [["sweetcorn", 2]]);
  dish("strawberry_tart", "Strawberry tart", "Trt", 50, 145, 80, 70, [["strawberry", 2]]);
  dish("melon_platter", "Melon platter", "Mel", 62, 170, 95, 100, [["watermelon", 1]]);
  dish("apple_pie", "Apple pie", "APi", 35, 110, 70, 45, [["apple", 2]]);
  dish("redberry_jam", "Redberry jam", "Jam", 15, 50, 28, 15, [["redberries", 3]]);
  dish("emberfruit_pie", "Emberfruit pie", "Pie", 78, 230, 130, 200, [["emberfruit", 2]]);

  c.activity("craft_vials", "Shape vials", SkillId.Crafting, 1, 2.4, 6, [a("clay", 1)], [a("vial", 2)]);

  c.activity("fletch_pine_shafts", "Carve pine arrow shafts", SkillId.Fletching, 20, 2.4, 15, [a("pine_logs", 1)], [a("arrow_shafts", 25)]);
  c.activity("fletch_elder_shafts", "Carve elder arrow shafts", SkillId.Fletching, 52, 2.4, 40, [a("elder_logs", 1)], [a("arrow_shafts", 45)]);
  c.activity("fletch_emberbark_shafts", "Carve emberbark arrow shafts", SkillId.Fletching, 90, 2.4, 80, [a("emberbark_logs", 1)], [a("arrow_shafts", 60)]);
}

function addFiremaking(c: GameContent): void {
  const burn = (logs: string, name: string, level: number, xp: number) =>
    c.activity("burn_" + logs, "Burn " + name, SkillId.Firemaking, level, 2.4, xp, [a(logs, 1)], null);
  burn("birch_logs", "birch logs", 1, 40);
  burn("ash_logs", "ash logs", 15, 60);
  burn("pine_logs", "pine logs", 22, 75);
  burn("cedar_logs", "cedar logs", 30, 90);
  burn("ironwood_logs", "ironwood logs", 45, 120);
  burn("elder_logs", "elder logs", 55, 150);
  burn("duskwood_logs", "duskwood logs", 62, 180);
  burn("glimmerwood_logs", "glimmerwood logs", 78, 250);
  burn("emberbark_logs", "emberbark logs", 90, 320);
}

function addSigilcraft(c: GameContent): void {
  const inscribe = (sigil: string, name: string, level: number, stone: string, xp: number) =>
    c.activity("inscribe_" + sigil, "Inscribe " + name, SkillId.Sigilcraft, level, 3.0, xp, [a(stone, 5)], [a(sigil, 5)]);
  inscribe("arcane_sigil", "arcane sigils", 1, "sigilstone", 25);
  inscribe("frost_sigil", "frost sigils", 10, "sigilstone", 40);
  inscribe("ember_sigil", "ember sigils", 20, "sigilstone", 55);
  inscribe("storm_sigil", "storm sigils", 35, "dense_sigilstone", 85);
  inscribe("star_sigil", "star sigils", 55, "dense_sigilstone", 130);

  const sigilFor: Record<string, string> = {
    arcane_darts: "arcane_sigil", frost_lance: "frost_sigil", searing_rays: "ember_sigil", thunderburst: "storm_sigil",
    firestorm: "ember_sigil", starfall: "star_sigil",
  };
  for (const [spell, sigil] of Object.entries(sigilFor)) {
    const s = c.spells.get(spell)!;
    s.sigil = sigil;
    s.description += ` Uses 1 ${c.items.get(sigil)!.name.toLowerCase()} per cast.`;
  }
}

function addHerblore(c: GameContent): void {
  const P = (id: string, name: string, level: number, herb: string, secondary: string | null, xp: number, context: PotionContext,
    mods: PassiveMod[], extra: Partial<PotionDef> = {}): PotionDef =>
    ({ id, name, level, herb, secondary, xp, context, mods, duration: 300, heals: 0, prayer: 0, ...extra });
  const S = PassiveStat;
  const potions: PotionDef[] = [
    P("tonic_accuracy", "Tonic of Accuracy", 1, "mossleaf", null, 25, "combat", [mod(S.AccuracyAll, 1)]),
    P("tonic_might", "Tonic of Might", 8, "redroot", "rabbit_foot", 40, "combat", [mod(S.MeleeDamage, 2)]),
    P("swiftness_draught", "Swiftness draught", 15, "sunpetal", "glowmoth_wings", 55, "skilling", [mod(S.GatherSpeed, 0.1), mod(S.ProductionSpeed, 0.1)]),
    P("tonic_guarding", "Tonic of Guarding", 22, "sunpetal", "wolf_fang", 65, "combat", [mod(S.ArmorClass, 2)]),
    P("healing_draught", "Draught of healing", 28, "silverleaf", null, 75, "combat", [], { heals: 60, duration: 0 }),
    P("hunters_focus", "Hunter's focus", 35, "silverleaf", "boar_tusk", 90, "combat", [mod(S.ArcheryDamage, 2), mod(S.AccuracyAll, 1)]),
    P("arcane_infusion", "Arcane infusion", 40, "duskcap", "toad_venom", 100, "combat", [mod(S.SpellDamage, 2), mod(S.ManaRegen, 0.5)]),
    P("prayer_restore", "Prayer restore", 46, "duskcap", "elk_antler", 110, "combat", [], { prayer: 0.25, duration: 0 }),
    P("artisans_brew", "Artisan's brew", 52, "wyrmwort", "elk_antler", 125, "skilling", [mod(S.ProductionSpeed, 0.15), mod(S.SaveMaterials, 0.05)]),
    P("fortune_elixir", "Fortune elixir", 60, "wyrmwort", "hopper_horn", 140, "combat", [mod(S.DropChance, 0.2), mod(S.GoldFind, 0.15), mod(S.RareFind, 0.25)]),
    P("weapon_poison", "Weapon poison", 38, "redroot", "toad_venom", 90, "combat", []),
    P("antifire_draught", "Antifire draught", 56, "wyrmwort", "drake_scale", 130, "combat", [mod(S.DamageReduction, 0.02)]),
    P("giants_strength", "Giant's strength", 66, "embermoss", "salamander_scale", 155, "combat", [mod(S.MeleeDamage, 4), mod(S.AccuracyAll, 2)]),
    P("greater_healing", "Draught of greater healing", 72, "embermoss", "toad_venom", 165, "combat", [], { heals: 150, duration: 0 }),
    P("ironhide_elixir", "Ironhide elixir", 78, "starbloom", "drake_heart", 180, "combat", [mod(S.ArmorClass, 4), mod(S.DamageReduction, 0.1)]),
    P("elixir_of_emberfall", "Elixir of Emberfall", 88, "phoenix_bloom", "drake_heart", 220, "combat",
      [mod(S.AccuracyAll, 3), mod(S.MeleeDamage, 3), mod(S.ArcheryDamage, 3), mod(S.SpellDamage, 3), mod(S.CombatXpPct, 0.1)]),
  ];
  for (const p of potions) {
    const what = p.heals > 0 ? `Heals ${p.heals}; eaten automatically like food.`
      : p.prayer > 0 ? "Restores 25% of your prayer points (plus 5). Drunk automatically when prayer runs low, if you keep it up."
        : `For 5 minutes${p.context === "skilling" ? " while skilling" : " in combat"}: ` + p.mods.map(m => describeMod(m)).join(", ") + ".";
    c.items.add(new ItemDef({
      id: p.id, name: p.name, icon: "Pot", type: ItemType.Potion, value: 10 + p.level * 3, heals: p.heals,
      description: what,
    }));
    const inputs = [a(p.herb, 1), a("vial", 1)];
    if (p.secondary) inputs.push(a(p.secondary, 1));
    c.activity("brew_" + p.id, "Brew " + p.name.toLowerCase(), SkillId.Herblore, p.level, 2.6, p.xp, inputs, [a(p.id, 1)]);
    c.potions.push(p);
  }
  c.items.get("antifire_draught")!.description += " Also halves dragonfire and other fire attacks.";
  c.items.get("weapon_poison")!.description = "Coat your blade or arrowheads: for 5 minutes in combat, a quarter of your weapon hits poison the target (1d6 every 2s for 10s)." 
}

function describeMod(m: PassiveMod): string {
  const pct = (v: number) => "+" + Math.round(v * 100) + "%";
  switch (m.stat) {
    case PassiveStat.AccuracyAll: return `+${m.value} to hit`;
    case PassiveStat.MeleeDamage: return `+${m.value} melee damage`;
    case PassiveStat.ArcheryDamage: return `+${m.value} archery damage`;
    case PassiveStat.SpellDamage: return `+${m.value} spell damage`;
    case PassiveStat.ArmorClass: return `+${m.value} AC`;
    case PassiveStat.DamageReduction: return pct(m.value) + " damage reduction";
    case PassiveStat.ManaRegen: return `+${m.value} mana per second`;
    case PassiveStat.GatherSpeed: return pct(m.value) + " gathering speed";
    case PassiveStat.ProductionSpeed: return pct(m.value) + " production speed";
    case PassiveStat.SaveMaterials: return pct(m.value) + " save materials";
    case PassiveStat.DropChance: return pct(m.value) + " drop chance";
    case PassiveStat.GoldFind: return pct(m.value) + " gold";
    case PassiveStat.RareFind: return pct(m.value) + " rare finds";
    case PassiveStat.CombatXpPct: return pct(m.value) + " combat XP";
    case PassiveStat.HpRegenPct: return pct(m.value) + " HP regeneration";
    case PassiveStat.HealOnKill: return pct(m.value) + " of max HP per kill";
    case PassiveStat.DamagePct: return pct(m.value) + " damage";
    default: return PassiveStats.describe(m.stat, m.value);
  }
}

export { describeMod };

function addPrayer(c: GameContent): void {
  const names: Record<string, string> = {
    bones: "bones", big_bones: "big bones", heavy_bones: "heavy bones", giant_bones: "giant bones", ancient_bones: "ancient bones", wyrm_bones: "wyrm bones",
    ashes: "ashes", infernal_ashes: "infernal ashes",
  };
  for (const [id, xp] of Object.entries(BoneXp)) {
    c.activity("bury_" + id, (id.includes("ashes") ? "Scatter " : "Bury ") + names[id], SkillId.Prayer, 1, 1.6, xp, [a(id, 1)], null);
    c.activity("offer_" + id, "Offer " + names[id] + " at the chapel shrine", SkillId.Prayer, 10, 3.2, xp * 3.5, [a(id, 1)], null);
    addToRegions(c, "offer_" + id, "ashfield");
  }

  const B = (id: string, name: string, level: number, drain: number, mods: PassiveMod[]): BlessingDef => ({ id, name, level, drain, mods, context: "combat" });
  const K = (id: string, name: string, level: number, drain: number, mods: PassiveMod[]): BlessingDef => ({ id, name, level, drain, mods, context: "skilling" });
  const S = PassiveStat;
  c.blessings.push(
    B("thick_skin", "Thick Skin", 1, 0.05, [mod(S.ArmorClass, 1)]),
    B("clarity", "Clarity of Thought", 4, 0.05, [mod(S.AccuracyAll, 1)]),
    B("burst_strength", "Burst of Strength", 7, 0.05, [mod(S.MeleeDamage, 1)]),
    B("sharp_eye", "Sharp Eye", 8, 0.05, [mod(S.ArcheryDamage, 1)]),
    B("mystic_will", "Mystic Will", 9, 0.05, [mod(S.SpellDamage, 1)]),
    B("rock_skin", "Rock Skin", 15, 0.1, [mod(S.ArmorClass, 2)]),
    B("improved_clarity", "Improved Clarity", 18, 0.1, [mod(S.AccuracyAll, 2)]),
    B("superhuman_strength", "Superhuman Strength", 22, 0.1, [mod(S.MeleeDamage, 2)]),
    B("hawk_eye", "Hawk Eye", 25, 0.1, [mod(S.ArcheryDamage, 2)]),
    B("mystic_lore", "Mystic Lore", 27, 0.1, [mod(S.SpellDamage, 2)]),
    B("rapid_heal", "Rapid Heal", 30, 0.05, [mod(S.HpRegenPct, 1.0)]),
    B("steel_skin", "Steel Skin", 40, 0.2, [mod(S.ArmorClass, 3), mod(S.DamageReduction, 0.05)]),
    B("incredible_reflexes", "Incredible Reflexes", 44, 0.2, [mod(S.AccuracyAll, 3)]),
    B("ultimate_strength", "Ultimate Strength", 48, 0.2, [mod(S.MeleeDamage, 4)]),
    B("eagle_eye", "Eagle Eye", 52, 0.2, [mod(S.ArcheryDamage, 4)]),
    B("mystic_might", "Mystic Might", 55, 0.2, [mod(S.SpellDamage, 4)]),
    B("fire_ward", "Ward against Flame", 45, 0.15, [mod(S.DamageReduction, 0.02)]),
    B("divine_protection", "Divine Protection", 60, 0.3, [mod(S.DamageReduction, 0.15)]),
    B("divine_favour", "Divine Favour", 70, 0.25, [mod(S.DamagePct, 0.1), mod(S.HealOnKill, 0.05)]),
    B("avatar_of_light", "Avatar of Light", 85, 0.5, [mod(S.AccuracyAll, 3), mod(S.ArmorClass, 3), mod(S.DamagePct, 0.1)]),
    K("steady_hands", "Steady Hands", 5, 0.03, [mod(S.ProductionSpeed, 0.04)]),
    K("keen_senses", "Keen Senses", 12, 0.03, [mod(S.RareFind, 0.15)]),
    K("earthly_bounty", "Earthly Bounty", 20, 0.05, [mod(S.YieldChance, 0.04)]),
    K("diligence", "Diligence", 32, 0.06, [mod(S.XpPct, 0.04)]),
    K("swift_hands", "Swift Hands", 38, 0.08, [mod(S.GatherSpeed, 0.06)]),
    K("frugal_spirit", "Frugal Spirit", 50, 0.1, [mod(S.SaveMaterials, 0.05)]),
    K("patrons_favour", "Patron's Favour", 65, 0.15, [mod(S.XpPct, 0.06), mod(S.GatherSpeed, 0.05), mod(S.ProductionSpeed, 0.05)]),
    K("divine_inspiration", "Divine Inspiration", 80, 0.25, [mod(S.XpPct, 0.1), mod(S.YieldChance, 0.06)]),
  );
  c.blessings.sort((x, y) => x.level - y.level);
}

function addSmithing(c: GameContent): void {
  for (const m of Metals) {
    c.addForged(m, "greatsword", "greatsword", "GSw", EquipSlot.MainHand, 4, 9, 8 * m.tier, 0, ToolType.None);
    const def = c.items.get(m.key + "_greatsword")!;
    def.twoHanded = true;
    [def.diceCount, def.diceSides] = weaponDice(Math.min(6, m.tier + 1));
    if (m.tier === 6) def.diceSides += 2;
    def.attackSeconds = 3.0;
    def.description = `A two-handed blade: ${def.diceCount}d${def.diceSides} + STR, slower than a sword and no shield.`;
    def.abilityBonus = m.tier >= 3 ? bonus(Ability.Strength, m.tier - 2) : null;
  }
}

// ---------------------------------------------------------------------------- monsters

function addMonsters(c: GameContent): void {
  const melee = CombatStyle.Melee, ranged = CombatStyle.Ranged, magic = CombatStyle.Magic;
  const m = (area: string, id: string, name: string, level: number, hp: number, ac: number, toHit: number, dc: number, ds: number,
    db: number, secs: number, save: number, weak: CombatStyle, resist: CombatStyle, gmin: number, gmax: number, desc: string,
    abilities: MonsterAbility[], ...drops: DropDef[]) => {
    const def = c.monster(area, id, name, level, hp, ac, toHit, dc, ds, db, secs, save, weak, resist, gmin, gmax, desc, ...drops);
    def.abilities.push(...abilities);
  };

  m(Regions.Ashfield, "mudcrab", "Shore mudcrab", 3, 16, 12, 1, 1, 4, 0, 2.6, 0, magic, ranged, 1, 5,
    "Snappy, slow and armoured. Spells crack it open.", [], drop("raw_sardine", 1, 2, 0.2));
  m(Regions.Ashfield, "barrow_skeleton", "Barrow skeleton", 11, 40, 13, 4, 1, 8, 1, 2.6, 1, melee, ranged, 5, 15,
    "Arrows rattle through its ribs; a good swing doesn't.", [], drop("bronze_arrows", 5, 10, 0.15), drop("iron_ore", 1, 1, 0.1));
  m(Regions.Ashfield, "goblin_shaman", "Goblin shaman", 13, 38, 11, 5, 2, 4, 1, 2.4, 3, ranged, magic, 8, 20,
    "Mutters curses from behind the other goblins.", [breath("Firebolt", 9, 12, Ability.Dexterity, 2, 4)],
    drop("uncut_lapis", 1, 1, 0.03), drop("linen", 1, 2, 0.2));

  m(Regions.Cinderwood, "bandit_archer", "Bandit archer", 20, 70, 14, 6, 1, 10, 1, 2.2, 2, melee, ranged, 15, 40,
    "Keeps to the treeline. Close the gap.", [], drop("iron_arrows", 10, 25, 0.25), drop("ash_shortbow", 1, 1, 0.03), drop("wolf_pelt", 1, 1, 0.1));
  m(Regions.Cinderwood, "charred_treant", "Charred treant", 31, 150, 14, 7, 2, 8, 2, 3.2, 3, magic, ranged, 10, 30,
    "A burnt old tree that walks. Still flammable.", [regenerate("Sap", 2, CombatStyle.Magic, 5)],
    drop("cedar_logs", 2, 5, 0.4), drop("pine_logs", 2, 4, 0.3));

  m(Regions.Duskmire, "drowned_sailor", "Drowned sailor", 36, 160, 14, 7, 2, 6, 3, 2.6, 3, magic, ranged, 30, 70,
    "Still wet. Still angry.", [drain("Cold grasp", 0.3)], drop("raw_carp", 1, 3, 0.25), drop("uncut_garnet", 1, 1, 0.03));
  m(Regions.Duskmire, "swamp_hydra", "Swamp hydra", 50, 280, 15, 9, 2, 8, 3, 2.6, 5, magic, melee, 60, 150,
    "Cut off a head and two more grow. Burn the stumps.", [multiattack("Many heads", 3), regenerate("Regrowth", 3, CombatStyle.Magic, 5)],
    drop("troll_hide", 1, 1, 0.2), drop("raw_glowfin", 1, 2, 0.2));

  m(Regions.Greyspire, "frost_wolf", "Frost wolf", 51, 240, 15, 10, 2, 6, 3, 2.0, 5, magic, ranged, 50, 120,
    "White fur, blue eyes and a bite like ice.", [stun("Pounce", 0.15, 15, Ability.Dexterity, 1.5)],
    drop("wolf_pelt", 1, 3, 0.4), drop("raw_venison", 1, 1, 0.2));
  m(Regions.Greyspire, "mountain_yeti", "Mountain yeti", 60, 400, 15, 11, 3, 8, 4, 3.0, 6, magic, melee, 80, 200,
    "Shakes the snow off the peaks when it roars.", [enrage("Avalanche roar", 0.3)],
    drop("raw_sailfish", 1, 2, 0.2), drop("elk_antler", 1, 1, 0.15), drop("starmetal_ore", 1, 1, 0.1));

  m(Regions.AshenWastes, "bone_knight", "Bone knight", 65, 450, 19, 11, 2, 10, 5, 2.8, 6, melee, ranged, 100, 240,
    "Rusted plate over yellow bone. A heavy blow shatters it.", [enrage("Last oath", 0.3)],
    drop("starmetal_ingot", 1, 1, 0.1), drop("emberheart_ore", 1, 1, 0.04));
  m(Regions.AshenWastes, "ash_serpent", "Ash serpent", 69, 420, 16, 12, 2, 10, 4, 2.4, 6, ranged, melee, 100, 250,
    "It swims through ash like water.", [poison("Ashen venom", 0.35, 17, 2, 6, 8)],
    drop("salamander_scale", 1, 1, 0.15), drop("drake_scale", 1, 1, 0.1));
  m(Regions.AshenWastes, "sand_djinn", "Sandstorm djinn", 73, 500, 17, 13, 3, 8, 5, 2.6, 8, melee, magic, 140, 320,
    "A spirit of the storm, bound to the ruins.", [breath("Sandstorm", 10, 18, Ability.Constitution, 6, 8)],
    drop("uncut_sunstone", 1, 1, 0.02));

  m(Regions.Vents, "lava_imp", "Lava imp", 72, 380, 17, 12, 2, 8, 5, 2.0, 7, ranged, magic, 120, 300,
    "Small, quick and giggling.", [breath("Spit fire", 9, 17, Ability.Dexterity, 4, 6)],
    drop("coal", 3, 8, 0.3), drop("emberheart_ore", 1, 1, 0.05));
  m(Regions.Vents, "molten_hound", "Molten hound", 78, 560, 18, 13, 3, 8, 5, 2.4, 7, magic, melee, 150, 360,
    "Its coat is cooling lava. Frost hurts it.", [multiattack("Snapping jaws", 2)],
    drop("drake_scale", 1, 1, 0.15), drop("raw_magmafin", 1, 1, 0.15));
  m(Regions.Vents, "wyrm_cultist", "Wyrm cultist", 83, 580, 17, 14, 3, 8, 6, 2.6, 9, melee, magic, 200, 480,
    "They worship the wyrm, and it has rewarded them.", [drain("Blood rite", 0.4), stun("Command", 0.15, 18, Ability.Wisdom, 2)],
    drop("linen", 3, 6, 0.3), drop("uncut_sunstone", 1, 1, 0.03), drop("star_sigil", 5, 15, 0.2));
  m(Regions.Vents, "elder_magma_drake", "Elder magma drake", 90, 820, 20, 15, 4, 10, 6, 3.0, 9, ranged, magic, 300, 700,
    "An old drake, almost a wyrm itself.", [breath("Magma breath", 12, 19, Ability.Dexterity, 10, 8)],
    drop("emberheart_ingot", 1, 1, 0.08), drop("drake_scale", 1, 3, 0.4), drop("drake_heart", 1, 1, 0.1));

  // Every monster has something it's weak to.
  c.monsters.get("field_rat")!.weakness = melee;
}

function addBosses(c: GameContent): void {
  const melee = CombatStyle.Melee, ranged = CombatStyle.Ranged, magic = CombatStyle.Magic;
  const add = (init: Partial<ItemDef>) => c.items.add(new ItemDef({ type: ItemType.Armour, ...init }));
  add({ id: "silkweave_gloves", name: "Silkweave gloves", icon: "SGl", tier: 3, value: 800, slot: EquipSlot.Hands, defense: 2,
    abilityBonus: bonus(Ability.Dexterity, 1, Ability.Agility, 1), requiredCharacterLevel: 8, description: "Boss unique. Spider silk, light as air." });
  add({ id: "redcap_hood", name: "Redcap's hood", icon: "RHd", tier: 4, value: 2500, slot: EquipSlot.Head, defense: 4,
    abilityBonus: bonus(Ability.Dexterity, 1, Ability.Luck, 1), requiredCharacterLevel: 18, description: "Boss unique. Dyed with something you'd rather not think about." });
  add({ id: "croc_tooth_amulet", name: "Croc-tooth amulet", icon: "CTA", tier: 5, value: 6000, slot: EquipSlot.Neck, defense: 4,
    abilityBonus: bonus(Ability.Strength, 2, Ability.Constitution, 1), requiredCharacterLevel: 28, description: "Boss unique. One of Mossjaw's teeth on a leather cord." });
  add({ id: "stormfeather_cloak", name: "Stormfeather cloak", icon: "SFC", tier: 6, value: 14000, slot: EquipSlot.Cape, defense: 5,
    abilityBonus: bonus(Ability.Agility, 2, Ability.Dexterity, 1), requiredCharacterLevel: 40, description: "Boss unique. It crackles in dry weather." });
  add({ id: "prismglass_ring", name: "Prismglass ring", icon: "PGR", tier: 6, value: 18000, slot: EquipSlot.Ring, defense: 3,
    abilityBonus: bonus(Ability.Intelligence, 2, Ability.Wisdom, 1), requiredCharacterLevel: 50, description: "Boss unique. Light bends strangely around it." });
  c.items.add(new ItemDef({ id: "heralds_aegis", name: "Herald's aegis", icon: "HAg", type: ItemType.Armour, tier: 7, value: 35000,
    slot: EquipSlot.OffHand, defense: 20, weight: ArmourWeight.Heavy, abilityBonus: bonus(Ability.Constitution, 2),
    hasSkillRequirement: true, requiredSkill: SkillId.Defense, requiredSkillLevel: 75, description: "Boss unique. A shield that has stopped dragonfire." }));

  const boss = (area: string, id: string, name: string, level: number, hp: number, ac: number, toHit: number, dc: number, ds: number,
    db: number, secs: number, save: number, weak: CombatStyle, resist: CombatStyle, gmin: number, gmax: number, desc: string,
    quest: string, abilities: MonsterAbility[], ...drops: DropDef[]) => {
    const def = c.monster(area, id, name, level, hp, ac, toHit, dc, ds, db, secs, save, weak, resist, gmin, gmax, "BOSS. " + desc, ...drops);
    def.abilities.push(...abilities);
    makeBoss(def, quest, 25);
  };
  boss(Regions.Ashfield, "mother_webweaver", "Mother Webweaver", 17, 200, 13, 5, 2, 6, 1, 2.4, 3, magic, ranged, 60, 130,
    "The spider queen of the hedgerows. Fire clears her webs.", "grimtooths_end",
    [poison("Venom bite", 0.4, 12, 1, 6, 8), stun("Web", 0.2, 12, Ability.Dexterity, 2)],
    drop("silkweave_gloves", 1, 1, 0.12), drop("flax", 10, 20, 1.0), drop("uncut_jade", 1, 1, 0.2));
  boss(Regions.Cinderwood, "redcap", "Redcap, the Bandit Lord", 30, 330, 15, 7, 2, 6, 3, 2.2, 4, magic, melee, 200, 400,
    "Runs every bandit on the Cinderwood road. Fast with two blades.", "the_thornmother",
    [multiattack("Twin blades", 2), poison("Poisoned blades", 0.3, 13, 1, 6, 8)],
    drop("redcap_hood", 1, 1, 0.12), drop("iron_ingot", 3, 6, 1.0), drop("uncut_garnet", 1, 1, 0.2));
  boss(Regions.Duskmire, "mossjaw", "Mossjaw, the Elder Croc", 54, 600, 17, 10, 3, 8, 4, 3.0, 6, ranged, melee, 280, 560,
    "Older than the mire. Keep your distance.", "old_mother_gloam",
    [enrage("Death roll", 0.35), stun("Clamp", 0.25, 16, Ability.Strength, 2)],
    drop("croc_tooth_amulet", 1, 1, 0.12), drop("troll_hide", 3, 6, 1.0), drop("ironwood_sapling", 1, 1, 0.2));
  boss(Regions.Greyspire, "vyrnax", "Vyrnax, the Storm Griffon", 64, 760, 18, 12, 3, 6, 4, 2.2, 7, ranged, magic, 450, 900,
    "Rides the thunderheads over Greyspire.", "the_stone_king",
    [multiattack("Talons", 2), breath("Lightning dive", 12, 17, Ability.Dexterity, 6, 8)],
    drop("stormfeather_cloak", 1, 1, 0.12), drop("starmetal_ingot", 2, 4, 1.0), drop("duskwood_sapling", 1, 1, 0.2));
  boss(Regions.AshenWastes, "glass_colossus", "The Glass Colossus", 76, 950, 20, 13, 3, 10, 5, 3.4, 8, melee, ranged, 600, 1200,
    "A giant of fused sand from the day the kingdom burned. Shatter it.", "the_ashen_tyrant",
    [breath("Prism beam", 12, 18, Ability.Dexterity, 8, 8), enrage("Shatterpoint", 0.3)],
    drop("prismglass_ring", 1, 1, 0.12), drop("uncut_sunstone", 1, 1, 0.3), drop("glimmerwood_sapling", 1, 1, 0.25));
  boss(Regions.Vents, "ignaros", "Ignaros, Herald of the Wyrm", 90, 1100, 20, 15, 4, 8, 6, 2.6, 10, melee, magic, 900, 1800,
    "The wyrm's voice in the world. Steel cuts through his wards.", "into_the_vents",
    [breath("Hellfire", 10, 19, Ability.Dexterity, 10, 6), drain("Soul burn", 0.4), enrage("Herald's wrath", 0.3)],
    drop("heralds_aegis", 1, 1, 0.1), drop("emberheart_ingot", 2, 4, 1.0), drop("emberbark_sapling", 1, 1, 0.25));
  // The later boss uniques also drop rare saplings, since those can't be bought.
  c.monsters.get("malgrith")!.drops.push(drop("glimmerwood_sapling", 1, 1, 0.2));
  c.monsters.get("cinder_wyrm")!.drops.push(drop("emberbark_sapling", 1, 1, 0.3), drop("phoenix_bloom_seed", 1, 2, 0.4), drop("emberfruit_seed", 1, 2, 0.3));
  c.monsters.get("glass_colossus")!.drops.push(drop("goldberries_seed", 1, 3, 0.3));
  c.monsters.get("vyrnax")!.drops.push(drop("goldberries_seed", 1, 2, 0.2));
}

/** Bones on everything with a body, and herb seeds by region. */
function addMonsterDrops(c: GameContent): void {
  const seedsByRegion: Record<string, [string, number][]> = {
    [Regions.Ashfield]: [["mossleaf_seed", 0.03], ["potato_seed", 0.04]],
    [Regions.Cinderwood]: [["redroot_seed", 0.03], ["sunpetal_seed", 0.02]],
    [Regions.Duskmire]: [["silverleaf_seed", 0.03], ["duskcap_seed", 0.02]],
    [Regions.Greyspire]: [["wyrmwort_seed", 0.025], ["duskcap_seed", 0.02]],
    [Regions.AshenWastes]: [["embermoss_seed", 0.02], ["starbloom_seed", 0.012]],
    [Regions.Vents]: [["starbloom_seed", 0.015], ["phoenix_bloom_seed", 0.008]],
  };
  for (const m of c.monsters.all) {
    if (!Incorporeal.has(m.id)) {
      const bone = m.id === "cinder_wyrm" ? "wyrm_bones" : m.level < 15 ? "bones" : m.level < 35 ? "big_bones"
        : m.level < 55 ? "heavy_bones" : m.level < 75 ? "giant_bones" : "ancient_bones";
      const n = m.isBoss ? 4 : 1;
      m.drops.unshift(drop(bone, n, n, 1.0));
    }
    if (!m.isBoss) for (const [seed, chance] of seedsByRegion[m.area] ?? []) m.drops.push(drop(seed, 1, 2, chance));
  }
}

export const EliteChance = 0.05;
export const EliteUnlockKills = 50;

/** An elite version of every normal monster: tougher, an extra ability, much better loot. */
function addElites(c: GameContent): void {
  for (const base of [...c.monsters.all]) {
    if (base.isBoss || base.eliteOf) continue;
    const e = new MonsterDef({
      ...base,
      id: "elite_" + base.id,
      name: "Elite " + base.name.charAt(0).toLowerCase() + base.name.slice(1),
      level: base.level + 6,
      hitpoints: Math.round(base.hitpoints * 2.5),
      armorClass: base.armorClass + 2,
      toHit: base.toHit + 2,
      damageBonus: base.damageBonus + 2 + Math.floor(base.level / 15),
      saveBonus: base.saveBonus + 2,
      goldMin: base.goldMin * 4,
      goldMax: base.goldMax * 4,
      description: `An elite ${base.name.toLowerCase()}: bigger, meaner and carrying much better loot. ${base.description}`,
      drops: base.drops.map(d => drop(d.itemId, d.min * (d.chance >= 1 ? 2 : 1), d.max * (d.chance >= 1 ? 2 : 1), Math.min(1, d.chance * 2.5))),
      abilities: [...base.abilities],
      eliteOf: base.id,
      eliteId: null,
      respawnSeconds: 2.5,
    });
    if (!base.findAbility(MonsterAbilityKind.Enrage)) e.abilities.push(enrage("Elite fury", 0.3));
    else if (!base.findAbility(MonsterAbilityKind.Multiattack)) e.abilities.push(multiattack("Elite flurry", 2));
    else e.abilities.push(stun("Crushing blow", 0.15, 10 + Math.floor(base.level / 6), Ability.Constitution, 1.5));
    e.drops.push(drop("uncut_jade", 1, 1, 0.02 + base.level / 3000), drop("uncut_opal", 1, 1, base.level / 6000));
    c.monsters.add(e);
    base.eliteId = e.id;
  }
}

// ---------------------------------------------------------------------------- failure rates

/** Default failure chances by skill, for every activity that doesn't set its own. */
function applyFailRates(c: GameContent): void {
  for (const def of c.activities.all) {
    if (def.failKind !== FailKind.None || def.failBase > 0) continue;
    switch (def.skill) {
      case SkillId.Mining:
      case SkillId.Woodcutting:
      case SkillId.Fishing:
      case SkillId.Hunter:
        Object.assign(def, { failKind: FailKind.Miss, failBase: def.id === "gather_flax" ? 0.2 : 0.35, failSpan: 40 });
        break;
      case SkillId.Cooking:
        Object.assign(def, { failKind: FailKind.Ruin, failBase: 0.5, failSpan: 35 });
        break;
      case SkillId.Smithing:
        Object.assign(def, { failKind: FailKind.Ruin, failBase: def.id.startsWith("smelt_") ? 0.25 : 0.15, failSpan: 30 });
        break;
      case SkillId.Fletching:
      case SkillId.Sigilcraft:
        Object.assign(def, { failKind: FailKind.Ruin, failBase: 0.15, failSpan: 30 });
        break;
      case SkillId.Crafting:
      case SkillId.Herblore:
        Object.assign(def, { failKind: FailKind.Ruin, failBase: 0.2, failSpan: 30 });
        break;
      case SkillId.Firemaking:
        Object.assign(def, { failKind: FailKind.Fizzle, failBase: 0.4, failSpan: 30 });
        break;
      case SkillId.Thieving:
        Object.assign(def, { failKind: FailKind.Caught, failBase: 0.45, failSpan: 40 });
        break;
      case SkillId.Agility:
        Object.assign(def, { failKind: FailKind.Fall, failBase: 0.3, failSpan: 40 });
        break;
      default:
        break;
    }
  }
}

/** The slayer store's trinkets: gear you need to wear or wield (or consumables you need) to fight certain creatures. */
function addSlayerTrinkets(c: GameContent): void {
  for (const t of SlayerTrinkets) {
    const gear = t.slot !== EquipSlot.None;
    const weapon = t.slot === EquipSlot.MainHand;
    c.items.add(new ItemDef({
      id: t.id, name: t.name, icon: t.icon, stackable: !gear,
      type: weapon ? ItemType.Weapon : gear ? ItemType.Armour : ItemType.Tool,
      value: Math.max(1, Math.floor(t.price / t.pack)),
      slot: t.slot, defense: t.defense ?? 0, attack: t.attack ?? 0,
      style: weapon ? CombatStyle.Melee : CombatStyle.None, diceCount: t.dice?.[0] ?? 0, diceSides: t.dice?.[1] ?? 0,
      abilityBonus: t.ability ? bonus(t.ability[0], t.ability[1]) : null,
      hasSkillRequirement: gear, requiredSkill: SkillId.Slayer, requiredSkillLevel: t.slayerLevel,
      description: `${t.description} Slayer store${gear ? `; needs Slayer ${t.slayerLevel} to ${weapon ? "wield" : "wear"}` : ", used up one per kill"}.`,
    }));
  }
}

const SlotNouns: Partial<Record<EquipSlot, string>> = {
  [EquipSlot.Head]: "helm", [EquipSlot.Neck]: "amulet", [EquipSlot.Body]: "armour", [EquipSlot.Legs]: "leggings", [EquipSlot.Hands]: "gloves",
  [EquipSlot.Feet]: "boots", [EquipSlot.MainHand]: "weapon", [EquipSlot.OffHand]: "shield", [EquipSlot.Ring]: "ring", [EquipSlot.Cape]: "cloak",
  [EquipSlot.Pocket]: "trinket",
};

/** Boss and dungeon uniques drop unidentified; once identified, some turn out to be cursed. */
function addMagicItemVariants(c: GameContent): void {
  const uniques = c.items.all.filter(d => isUniqueText(d.description) && !d.imbueOf && d.isEquippable);
  for (const d of uniques) {
    c.items.add(new ItemDef({
      id: UnidentifiedPrefix + d.id, name: `Unidentified ${SlotNouns[d.slot] ?? "item"}`, icon: "???", type: ItemType.Material,
      tier: d.tier, value: Math.max(1, Math.floor(d.value / 4)),
      description: "A magic item you haven't identified yet. Study it (Intelligence check) or pay a sage, from the bank. Some magic items are cursed.",
    }));
    const bonusOf = (a: number) => (d.abilityBonus?.[a] ?? 0) + (d.abilityBonus?.[a] ? 1 : 0);
    const abilityBonus = Array.from({ length: 10 }, (_, a) => bonusOf(a));
    abilityBonus[Ability.Luck] -= 3;
    c.items.add(new ItemDef({
      ...d, id: CursedPrefix + d.id, name: `${d.name} (cursed)`, abilityBonus,
      attack: Math.round(d.attack * 1.25), defense: Math.round(d.defense * 1.25), value: Math.floor(d.value / 2),
      description: `${d.description} CURSED: stronger than usual (+25% attack and defence, +1 to its ability bonuses) but -3 Luck, and once worn it can't be taken off until the curse is lifted (Remove curse, 40 prayer points).`,
    }));
  }
}

/** Summoning: charms dropped by monsters, spirit shards, pouches and the infusing recipes. */
function addSummoning(c: GameContent): void {
  for (const ch of Charms) c.items.add(new ItemDef({ id: ch.id, name: ch.name, icon: "Chm", type: ItemType.Material, stackable: true, value: ch.value,
    description: `A charm that holds a spirit's spark. Dropped by monsters from level ${ch.minLevel}; used to infuse Summoning pouches.` }));
  c.items.add(new ItemDef({ id: "spirit_shard", name: "Spirit shard", icon: "Shd", type: ItemType.Material, stackable: true, value: 2,
    description: "A sliver of crystallised spirit. Sold at markets; every Summoning pouch needs some." }));
  for (const f of Familiars) {
    c.items.add(new ItemDef({ id: pouchId(f.id), name: `${f.name} pouch`, icon: "Pch", type: ItemType.Material, stackable: true,
      value: Math.round(f.shards * 2 + f.xp), description: `Summons a ${f.name.toLowerCase()} for ${f.minutes} minutes (Summoning ${f.level}). ${f.description}` }));
    c.activity("infuse_" + f.id, `Infuse ${f.name.toLowerCase()} pouch`, SkillId.Summoning, f.level, 2.4, f.xp,
      [a(f.charm, 1), a("spirit_shard", f.shards), a(f.secondary, 1)], [a(pouchId(f.id), 1)]);
    c.activities.get("infuse_" + f.id)!.group = f.role === "skill" ? "Skilling familiars" : "Combat familiars";
  }
  // Charms drop from every normal monster: the rarer the charm, the deeper you have to go.
  for (const m of c.monsters.all) {
    if (m.isBoss || m.eliteOf) continue;
    for (const ch of Charms) if (m.level >= ch.minLevel) {
      const d = drop(ch.id, 1, m.level >= ch.minLevel + 30 ? 2 : 1, ch.chance);
      d.table = "tertiary";
      m.drops.push(d);
    }
  }
}
