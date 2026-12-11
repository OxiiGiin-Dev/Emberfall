import {
  Ability, AbilityCount, AbilityInfo, ActivityDatabase, ActivityDef, AllSkills, ArmourWeight, CombatStyle, EquipSlot,
  ItemAmount, ItemDatabase, ItemDef, ItemType, MaxLevel, SkillId, SkillInfo, ToolType, toolName,
} from "./basics";
import { DamageType } from "./dnd";
import {
  Dice, DropDef, MonsterAbility, MonsterAbilityKind, MonsterDatabase, MonsterDef, QuestDatabase, QuestDef,
  QuestObjective, QuestObjectiveKind, SpellBook, SpellDef,
} from "./combat";
import { FeatDatabase } from "./feats";
import { GuildDef, RegionDatabase } from "./regions";
import { BlessingDef, PotionDef, SeedDef, addExpansion } from "./expansion";
import { ChallengeDef, buildChallenges } from "./challenges";

/**
 * All items, recipes, spells, monsters, bosses and quests. Kept in code so it's easy to read and balance.
 *
 * Progression chain: Mining ore -> Smithing ingots -> tools, weapons and armour -> better tools unlock better
 * rocks, trees and fish. Woodcutting logs -> Fletching bows and rods. Fishing -> Cooking food.
 */
export class GameContent {
  readonly items = new ItemDatabase();
  readonly activities = new ActivityDatabase();
  readonly starterItems: ItemAmount[] = [];
  readonly starterBank: ItemAmount[] = [];
  readonly starterToolbelt: string[] = [];
  readonly monsters = new MonsterDatabase();
  readonly spells = new SpellBook();
  readonly quests = new QuestDatabase();
  readonly feats = new FeatDatabase();
  readonly regions = new RegionDatabase();
  readonly potions: PotionDef[] = [];
  readonly blessings: BlessingDef[] = [];
  readonly seeds: SeedDef[] = [];
  readonly guilds: GuildDef[] = [];
  challenges: ChallengeDef[] = [];

  static create(): GameContent {
    const c = new GameContent();
    c.addResources();
    c.addMining();
    c.addWoodcutting();
    c.addFishing();
    c.addCooking();
    c.addSmithing();
    c.addFletching();
    c.addCrafting();
    c.addArmourSets();
    c.addBossUniques();
    c.addRareFinds();
    c.addSkillcapes();
    c.addSpells();
    c.addMonsters();
    c.addMonsterAbilities();
    c.addBosses();
    c.addQuests();
    c.addRegions();
    addExpansion(c);
    c.challenges = buildChallenges(c);
    // Challenges were most of the early gold: a quarter of what they first paid.
    for (const ch of c.challenges) if (ch.reward.gold > 0) ch.reward.gold = Math.max(50, Math.round(ch.reward.gold / 4 / 50) * 50);

    c.starterToolbelt.push("bronze_pickaxe", "bronze_hatchet", "small_net");
    c.starterBank.push({ itemId: "cooked_minnow", count: 10 });
    return c;
  }

  /** Combat skill level needed per gear tier (Attack for weapons, Archery for bows, Magic for staffs, Defense for armour). */
  static combatLevelForTier(tier: number): number {
    return [80, 1, 10, 20, 35, 50, 65][tier] ?? 80;
  }

  toolTierName(tool: ToolType, tier: number): string {
    for (const def of this.items.all) if (def.tool === tool && def.toolTier === tier) return "a " + def.name.toLowerCase();
    return "a tier " + tier + " " + toolName(tool);
  }

  // ------------------------------------------------------------------ helpers

  resource(id: string, name: string, icon: string, value: number, description: string, type = ItemType.Resource, tier = 0): ItemDef {
    return this.items.add(new ItemDef({ id, name, icon, type, tier, value, description }));
  }

  activity(id: string, name: string, skill: SkillId, level: number, seconds: number, xp: number,
    inputs: ItemAmount[] | null, outputs: ItemAmount[] | null, tool = ToolType.None, toolTier = 0): void {
    this.activities.add(new ActivityDef({ id, name, skill, level, seconds, xp, inputs: inputs ?? [], outputs: outputs ?? [], tool, toolTier }));
  }

  // ------------------------------------------------------------------ resources and gathering

  private addResources(): void {
    this.resource("copper_ore", "Copper ore", "Cu", 3, "Smelt with tin to make bronze.");
    this.resource("tin_ore", "Tin ore", "Sn", 3, "Smelt with copper to make bronze.");
    this.resource("iron_ore", "Iron ore", "Fe", 8, "Smelts into iron, or cindersteel with coal.");
    this.resource("coal", "Coal", "C", 12, "Fuel for the hotter forges: cindersteel and beyond.");
    this.resource("gold_ore", "Gold ore", "Au", 40, "Smelts into gold ingots for jewellery.");
    this.resource("moonsilver_ore", "Moonsilver ore", "Ms", 30, "Pale ore that glows faintly at night.");
    this.resource("starmetal_ore", "Starmetal ore", "Sm", 80, "Fragments of a fallen star, still warm.");
    this.resource("emberheart_ore", "Emberheart ore", "Eh", 200, "A deep-red ore that never quite cools. Found only near Emberfall's old vents.");

    this.resource("birch_logs", "Birch logs", "Bir", 2, "Pale, papery birch.");
    this.resource("ash_logs", "Ash logs", "Ash", 6, "Tough, springy ash.");
    this.resource("cedar_logs", "Cedar logs", "Ced", 12, "Fragrant cedar.");
    this.resource("ironwood_logs", "Ironwood logs", "Irw", 25, "Dense enough to blunt a cheap hatchet.");
    this.resource("duskwood_logs", "Duskwood logs", "Dsk", 60, "Dark wood prized by bowyers.");
    this.resource("glimmerwood_logs", "Glimmerwood logs", "Glm", 150, "The grain shimmers with tiny sparks.");

    this.resource("raw_minnow", "Raw minnows", "Min", 2, "Needs cooking.");
    this.resource("raw_perch", "Raw perch", "Per", 6, "Needs cooking.");
    this.resource("raw_pike", "Raw pike", "Pik", 10, "Needs cooking.");
    this.resource("raw_glowfin", "Raw glowfin", "Glw", 20, "A cave fish with luminous fins. Needs cooking.");
    this.resource("raw_sailfish", "Raw sailfish", "Sai", 40, "Needs cooking.");
    this.resource("raw_ember_eel", "Raw ember eel", "Eel", 90, "Lives in the hot springs below Emberfall. Needs cooking.");

    this.items.add(new ItemDef({
      id: "arrow_shafts", name: "Arrow shafts", icon: "/", type: ItemType.Material, stackable: true, value: 1,
      description: "Combine with ingots in Fletching to make arrows.",
    }));
    this.items.add(new ItemDef({
      id: "small_net", name: "Small fishing net", icon: "Net", type: ItemType.Tool, value: 5,
      tool: ToolType.FishingGear, toolTier: 1, description: "Catches minnows in shallow water.",
    }));
    this.items.add(new ItemDef({
      id: "fishing_rod", name: "Ash fishing rod", icon: "Rod", type: ItemType.Tool, tier: 2, value: 40,
      tool: ToolType.FishingGear, toolTier: 2,
      hasSkillRequirement: true, requiredSkill: SkillId.Fishing, requiredSkillLevel: 18,
      description: "Reaches perch and pike.",
    }));
    this.items.add(new ItemDef({
      id: "cindersteel_harpoon", name: "Cindersteel harpoon", icon: "Hrp", type: ItemType.Tool, tier: 3, value: 120,
      tool: ToolType.FishingGear, toolTier: 3,
      hasSkillRequirement: true, requiredSkill: SkillId.Fishing, requiredSkillLevel: 35,
      description: "Heavy enough for glowfin and sailfish.",
    }));
    this.items.add(new ItemDef({
      id: "moonsilver_harpoon", name: "Moonsilver harpoon", icon: "Hrp", type: ItemType.Tool, tier: 4, value: 400,
      tool: ToolType.FishingGear, toolTier: 4,
      hasSkillRequirement: true, requiredSkill: SkillId.Fishing, requiredSkillLevel: 65,
      description: "Light and strong enough to spear ember eels.",
    }));
  }

  private addMining(): void {
    const m = (id: string, name: string, level: number, seconds: number, xp: number, ore: string, toolTier: number) =>
      this.activity(id, name, SkillId.Mining, level, seconds, xp, null, [a(ore, 1)], ToolType.Pickaxe, toolTier);
    m("mine_copper", "Mine copper", 1, 3.0, 15, "copper_ore", 1);
    m("mine_tin", "Mine tin", 1, 3.0, 15, "tin_ore", 1);
    m("mine_iron", "Mine iron", 12, 3.6, 32, "iron_ore", 1);
    m("mine_coal", "Mine coal", 22, 4.2, 45, "coal", 2);
    m("mine_gold", "Mine gold", 28, 5.0, 60, "gold_ore", 2);
    m("mine_moonsilver", "Mine moonsilver", 35, 5.0, 75, "moonsilver_ore", 3);
    m("mine_starmetal", "Mine starmetal", 55, 6.0, 100, "starmetal_ore", 4);
    m("mine_emberheart", "Mine emberheart", 75, 7.5, 135, "emberheart_ore", 5);
  }

  private addWoodcutting(): void {
    const w = (id: string, name: string, level: number, seconds: number, xp: number, logs: string, toolTier: number) =>
      this.activity(id, name, SkillId.Woodcutting, level, seconds, xp, null, [a(logs, 1)], ToolType.Hatchet, toolTier);
    w("chop_birch", "Chop birches", 1, 3.0, 22, "birch_logs", 1);
    w("chop_ash", "Chop ash trees", 12, 3.8, 36, "ash_logs", 1);
    w("chop_cedar", "Chop cedars", 28, 4.4, 62, "cedar_logs", 2);
    w("chop_ironwood", "Chop ironwoods", 44, 5.0, 95, "ironwood_logs", 3);
    w("chop_duskwood", "Chop duskwoods", 60, 6.0, 160, "duskwood_logs", 4);
    w("chop_glimmerwood", "Chop glimmerwoods", 78, 7.0, 240, "glimmerwood_logs", 5);
  }

  private addFishing(): void {
    const f = (id: string, name: string, level: number, seconds: number, xp: number, fish: string, toolTier: number) =>
      this.activity(id, name, SkillId.Fishing, level, seconds, xp, null, [a(fish, 1)], ToolType.FishingGear, toolTier);
    f("fish_minnow", "Net minnows", 1, 3.0, 10, "raw_minnow", 1);
    f("fish_perch", "Fish for perch", 18, 3.6, 45, "raw_perch", 2);
    f("fish_pike", "Fish for pike", 30, 4.0, 65, "raw_pike", 2);
    f("fish_glowfin", "Harpoon glowfin", 42, 4.8, 85, "raw_glowfin", 3);
    f("fish_sailfish", "Harpoon sailfish", 55, 5.4, 105, "raw_sailfish", 3);
    f("fish_ember_eel", "Spear ember eels", 72, 6.0, 120, "raw_ember_eel", 4);
  }

  private addCooking(): void {
    this.addFood("minnow", "Minnows", "Min", 1, 28, 12, 5);
    this.addFood("perch", "Perch", "Per", 12, 65, 24, 15);
    this.addFood("pike", "Pike", "Pik", 24, 85, 36, 25);
    this.addFood("glowfin", "Glowfin", "Glw", 38, 115, 55, 50);
    this.addFood("sailfish", "Sailfish", "Sai", 50, 140, 75, 90);
    this.addFood("ember_eel", "Ember eel", "Eel", 72, 200, 100, 180);
  }

  addFood(key: string, name: string, icon: string, level: number, xp: number, heals: number, value: number): void {
    this.items.add(new ItemDef({
      id: "cooked_" + key, name, icon, type: ItemType.Food, value, heals,
      description: "Heals " + heals + " hit points. Eaten automatically in combat when your health runs low.",
    }));
    this.activity("cook_" + key, "Cook " + name.toLowerCase(), SkillId.Cooking, level, 2.4, xp, [a("raw_" + key, 1)], [a("cooked_" + key, 1)]);
  }

  // ------------------------------------------------------------------ smithing

  private addSmithing(): void {
    this.resource("bronze_ingot", "Bronze ingot", "Ing", 8, "Copper and tin, smelted together.", ItemType.Material, 1);
    this.resource("iron_ingot", "Iron ingot", "Ing", 20, "An ingot of iron.", ItemType.Material, 2);
    this.resource("cindersteel_ingot", "Cindersteel ingot", "Ing", 50, "Iron folded in a coal fire until it glows ember-red.", ItemType.Material, 3);
    this.resource("moonsilver_ingot", "Moonsilver ingot", "Ing", 120, "Light, bright and very hard to tarnish.", ItemType.Material, 4);
    this.resource("gold_ingot", "Gold ingot", "Ing", 100, "Soft, gleaming gold for jewellery.", ItemType.Material, 3);
    this.resource("starmetal_ingot", "Starmetal ingot", "Ing", 300, "Starmetal smelted with plenty of coal.", ItemType.Material, 5);
    this.resource("emberheart_ingot", "Emberheart ingot", "Ing", 800, "Warm to the touch, forever.", ItemType.Material, 6);

    const s = SkillId.Smithing;
    this.activity("smelt_bronze", "Smelt bronze ingot", s, 1, 2.4, 6, [a("copper_ore", 1), a("tin_ore", 1)], [a("bronze_ingot", 1)]);
    this.activity("smelt_iron", "Smelt iron ingot", s, 14, 2.4, 12, [a("iron_ore", 1)], [a("iron_ingot", 1)]);
    this.activity("smelt_cindersteel", "Smelt cindersteel ingot", s, 30, 2.4, 18, [a("iron_ore", 1), a("coal", 2)], [a("cindersteel_ingot", 1)]);
    this.activity("smelt_gold", "Smelt gold ingot", s, 28, 2.4, 22, [a("gold_ore", 1)], [a("gold_ingot", 1)]);
    this.activity("smelt_moonsilver", "Smelt moonsilver ingot", s, 48, 2.4, 30, [a("moonsilver_ore", 1), a("coal", 3)], [a("moonsilver_ingot", 1)]);
    this.activity("smelt_starmetal", "Smelt starmetal ingot", s, 66, 2.4, 40, [a("starmetal_ore", 1), a("coal", 5)], [a("starmetal_ingot", 1)]);
    this.activity("smelt_emberheart", "Smelt emberheart ingot", s, 82, 2.4, 52, [a("emberheart_ore", 1), a("coal", 7)], [a("emberheart_ingot", 1)]);

    for (const m of Metals) this.addMetalGear(m);

    this.activity("smith_cindersteel_harpoon", "Forge cindersteel harpoon", s, 34, 3.0, 2 * 36, [a("cindersteel_ingot", 2)], [a("cindersteel_harpoon", 1)]);
    this.activity("smith_moonsilver_harpoon", "Forge moonsilver harpoon", s, 58, 3.0, 2 * 50, [a("moonsilver_ingot", 2)], [a("moonsilver_harpoon", 1)]);
  }

  private addMetalGear(m: Metal): void {
    this.addForged(m, "hatchet", "hatchet", "Hx", EquipSlot.MainHand, 1, 0, 2 * m.tier, 0, ToolType.Hatchet);
    this.addForged(m, "pickaxe", "pickaxe", "Pk", EquipSlot.MainHand, 2, 1, 2 * m.tier, 0, ToolType.Pickaxe);
    this.addForged(m, "boots", "boots", "Bt", EquipSlot.Feet, 1, 2, 0, 1 * m.tier, ToolType.None);
    this.addForged(m, "gauntlets", "gauntlets", "Gl", EquipSlot.Hands, 1, 3, 0, 1 * m.tier, ToolType.None);
    this.addForged(m, "sword", "sword", "Sw", EquipSlot.MainHand, 2, 4, 6 * m.tier, 0, ToolType.None);
    this.addForged(m, "helm", "helm", "Hm", EquipSlot.Head, 2, 6, 0, 2 * m.tier, ToolType.None);
    this.addForged(m, "shield", "shield", "Sh", EquipSlot.OffHand, 3, 8, 0, 3 * m.tier, ToolType.None);
    this.addForged(m, "greaves", "greaves", "Gv", EquipSlot.Legs, 3, 10, 0, 4 * m.tier, ToolType.None);
    this.addForged(m, "breastplate", "breastplate", "Bp", EquipSlot.Body, 5, 12, 0, 5 * m.tier, ToolType.None);
  }

  addForged(m: Metal, key: string, name: string, icon: string, slot: EquipSlot, bars: number, levelOffset: number,
    attack: number, defense: number, tool: ToolType): void {
    const def = new ItemDef({
      id: m.key + "_" + key,
      name: m.name + " " + name,
      icon,
      type: tool !== ToolType.None ? ItemType.Tool : attack > 0 ? ItemType.Weapon : ItemType.Armour,
      tier: m.tier,
      value: bars * 10 * m.tier,
      slot, attack, defense, tool,
      toolTier: tool !== ToolType.None ? m.tier : 0,
    });

    if (tool === ToolType.Pickaxe || tool === ToolType.Hatchet) {
      def.hasSkillRequirement = true;
      def.requiredSkill = tool === ToolType.Pickaxe ? SkillId.Mining : SkillId.Woodcutting;
      def.requiredSkillLevel = m.toolLevel;
      def.style = CombatStyle.Melee;
      def.diceCount = m.tier >= 5 ? 2 : 1;
      def.diceSides = m.tier >= 5 ? 2 * m.tier - 4 : 2 + 2 * m.tier;
      def.attackSeconds = 3.0;
      def.description = "Better " + toolName(tool) + "s work faster and reach better resources. Works as a clumsy weapon in a pinch.";
    } else if (attack > 0) {
      def.hasSkillRequirement = true;
      def.requiredSkill = SkillId.Attack;
      def.requiredSkillLevel = GameContent.combatLevelForTier(m.tier);
      def.style = CombatStyle.Melee;
      [def.diceCount, def.diceSides] = weaponDice(m.tier);
      def.description = "A one-handed blade. Deals " + Dice.text(def.diceCount, def.diceSides) + " + STR.";
    } else {
      def.hasSkillRequirement = true;
      def.requiredSkill = SkillId.Defense;
      def.requiredSkillLevel = GameContent.combatLevelForTier(m.tier);
      def.weight = ArmourWeight.Heavy;
      def.description = "Heavy metal armour. Big Armor Class, but no DEX bonus to AC and -1 to spells per piece.";
    }

    // Higher tiers carry small ability bonuses, D&D magic-item style.
    if (m.tier >= 3 && (key === "breastplate" || key === "sword"))
      def.abilityBonus = bonus(key === "sword" ? Ability.Strength : Ability.Constitution, m.tier - 2);

    this.items.add(def);
    this.activity("smith_" + def.id, "Forge " + def.name.toLowerCase(), SkillId.Smithing, m.smithLevel + levelOffset, 3.0,
      bars * m.xpPerBar, [a(m.key + "_ingot", bars)], [a(def.id, 1)]);
  }

  // ------------------------------------------------------------------ fletching

  private addFletching(): void {
    this.activity("fletch_shafts", "Carve arrow shafts", SkillId.Fletching, 1, 2.4, 5, [a("birch_logs", 1)], [a("arrow_shafts", 15)]);

    this.addBow("birch_shortbow", "Birch shortbow", "Bow", "birch_logs", 5, 10, 1, 6, 0);
    this.addBow("ash_shortbow", "Ash shortbow", "Bow", "ash_logs", 18, 32, 2, 12, 1);
    this.addBow("cedar_shortbow", "Cedar shortbow", "Bow", "cedar_logs", 33, 62, 3, 18, 2);
    this.addBow("ironwood_shortbow", "Ironwood shortbow", "Bow", "ironwood_logs", 48, 95, 4, 24, 2);
    this.addBow("duskwood_shortbow", "Duskwood shortbow", "Bow", "duskwood_logs", 64, 130, 5, 30, 3);
    this.addBow("glimmerwood_shortbow", "Glimmerwood shortbow", "Bow", "glimmerwood_logs", 82, 170, 6, 38, 4);

    this.activity("fletch_fishing_rod", "Carve ash fishing rod", SkillId.Fletching, 18, 3.0, 30, [a("ash_logs", 2)], [a("fishing_rod", 1)]);

    for (const m of Metals) this.addArrows(m);
  }

  private addArrows(m: Metal): void {
    const id = m.key + "_arrows";
    this.items.add(new ItemDef({
      id, name: m.name + " arrows", icon: ">>", type: ItemType.Weapon, tier: m.tier, value: 2 * m.tier,
      stackable: true, slot: EquipSlot.Ammo, ranged: true, attack: 2 * m.tier,
      hasSkillRequirement: true, requiredSkill: SkillId.Archery, requiredSkillLevel: GameContent.combatLevelForTier(m.tier),
      description: "Arrows for the ammo slot. The whole stack is worn at once. About 1 in 4 is recovered after each shot.",
    }));
    const level = m.tier === 1 ? 7 : m.smithLevel + 7;
    this.activity("fletch_" + id, "Fletch " + m.name.toLowerCase() + " arrows", SkillId.Fletching, level, 3.0, 20 * m.tier,
      [a("arrow_shafts", 15), a(m.key + "_ingot", 1)], [a(id, 15)]);
  }

  private addBow(id: string, name: string, icon: string, logs: string, level: number, xp: number, tier: number, attack: number, dexBonus: number): void {
    const def = new ItemDef({
      id, name, icon, type: ItemType.Weapon, tier, value: 15 * tier,
      slot: EquipSlot.MainHand, twoHanded: true, ranged: true, attack,
      style: CombatStyle.Ranged, attackSeconds: 2.0,
      hasSkillRequirement: true, requiredSkill: SkillId.Archery, requiredSkillLevel: GameContent.combatLevelForTier(tier),
      description: "A two-handed bow. Needs arrows in the ammo slot.",
    });
    [def.diceCount, def.diceSides] = weaponDice(tier);
    if (dexBonus > 0) def.abilityBonus = bonus(Ability.Dexterity, dexBonus);
    this.items.add(def);
    this.activity("fletch_" + id, "Fletch " + name.toLowerCase(), SkillId.Fletching, level, 2.4, xp, [a(logs, 1)], [a(id, 1)]);
  }

  // ------------------------------------------------------------------ crafting: gems, jewellery, staffs

  /** Uncut gem ids with their relative weights, for gem finds while mining. */
  gemTable(): { itemId: string; weight: number }[] {
    return Gems.map(g => ({ itemId: "uncut_" + g.key, weight: g.weight }));
  }

  private addCrafting(): void {
    this.addJewellery("gold_ring", "Gold ring", "Rg", EquipSlot.Ring, 2, 5, 15, "gold_ingot", null, 1, Ability.Charisma, 1, Ability.Charisma, 0, 0);
    this.addJewellery("gold_amulet", "Gold amulet", "Am", EquipSlot.Neck, 2, 8, 25, "gold_ingot", null, 1, Ability.Constitution, 1, Ability.Constitution, 0, 1);

    this.addStaff("birch_staff", "Birch staff", "birch_logs", null, 1, 3, 20, 4, Ability.Intelligence, 0);
    this.addStaff("lapis_staff", "Lapis staff", "ash_logs", "lapis", 2, 15, 60, 8, Ability.Intelligence, 1);
    this.addStaff("jade_staff", "Jade staff", "cedar_logs", "jade", 3, 28, 90, 12, Ability.Wisdom, 1);
    this.addStaff("garnet_staff", "Garnet staff", "ironwood_logs", "garnet", 4, 42, 125, 16, Ability.Intelligence, 1);
    this.addStaff("opal_staff", "Opal staff", "duskwood_logs", "opal", 5, 56, 165, 20, Ability.Intelligence, 2);
    this.addStaff("sunstone_staff", "Sunstone staff", "glimmerwood_logs", "sunstone", 6, 70, 210, 26, Ability.Intelligence, 3);

    for (const g of Gems) {
      this.resource("uncut_" + g.key, "Uncut " + g.name.toLowerCase(), "u" + g.name.substring(0, 2), Math.floor(g.value / 2),
        "A rough gem found while mining. Cut it with Crafting.", ItemType.Resource, g.tier);
      this.resource(g.key, g.name, g.name.substring(0, 3), g.value, "A cut gem, ready to set in gold.", ItemType.Material, g.tier);
      this.activity("cut_" + g.key, "Cut " + g.name.toLowerCase(), SkillId.Crafting, g.cutLevel, 2.4, g.cutXp, [a("uncut_" + g.key, 1)], [a(g.key, 1)]);

      const wear = 10 * (g.tier - 2);
      this.addJewellery(g.key + "_ring", g.name + " ring", "Rg", EquipSlot.Ring, g.tier, g.cutLevel + 5, g.cutXp + 15,
        "gold_ingot", g.key, wear, g.ringAbility, g.ringBonus, g.ringAbility, 0, 0);
      this.addJewellery(g.key + "_amulet", g.name + " amulet", "Am", EquipSlot.Neck, g.tier, g.cutLevel + 10, g.cutXp + 30,
        "gold_ingot", g.key, wear, g.amuletAbilityA, 1, g.amuletAbilityB, 1, g.tier - 2);
    }
  }

  private addStaff(id: string, name: string, logs: string, gem: string | null, tier: number, craftLevel: number, xp: number,
    power: number, bonusAbility: Ability, bonusValue: number): void {
    const def = new ItemDef({
      id, name, icon: "Stf", type: ItemType.Weapon, tier, value: 30 * tier * tier,
      slot: EquipSlot.MainHand, twoHanded: true, attack: power, style: CombatStyle.Magic, attackSeconds: 3.0,
      hasSkillRequirement: true, requiredSkill: SkillId.Magic, requiredSkillLevel: GameContent.combatLevelForTier(tier),
      description: "A two-handed spell focus. Wielding it makes you fight with magic.",
    });
    if (bonusValue > 0) def.abilityBonus = bonus(bonusAbility, bonusValue);
    this.items.add(def);
    const inputs = gem ? [a(logs, 3), a(gem, 1)] : [a(logs, 3)];
    this.activity("craft_" + id, "Craft " + name.toLowerCase(), SkillId.Crafting, craftLevel, 3.0, xp, inputs, [a(id, 1)]);
  }

  private addJewellery(id: string, name: string, icon: string, slot: EquipSlot, tier: number, level: number, xp: number,
    bar: string, gem: string | null, wearLevel: number, first: Ability, firstBonus: number, second: Ability, secondBonus: number, defense: number): void {
    const def = new ItemDef({
      id, name, icon, type: ItemType.Armour, tier, slot, defense,
      value: 40 * tier * tier, requiredCharacterLevel: Math.max(1, wearLevel),
      abilityBonus: bonus(first, firstBonus, second, secondBonus),
      description: slot === EquipSlot.Ring ? "A ring with a small enchantment." : "An amulet with a gentle enchantment.",
    });
    this.items.add(def);
    const inputs = gem ? [a(bar, 1), a(gem, 1)] : [a(bar, 1)];
    this.activity("craft_" + id, "Craft " + name.toLowerCase(), SkillId.Crafting, level, 3.0, xp, inputs, [a(id, 1)]);
  }

  // ------------------------------------------------------------------ rare finds and mastery cloaks

  /** The trinket a gathering skill can rarely turn up (chance rises with Perception). */
  rareFind(skill: SkillId): string | null {
    switch (skill) {
      case SkillId.Mining: return "lucky_nugget";
      case SkillId.Woodcutting: return "woodland_cloak";
      case SkillId.Fishing: return "pearl_charm";
      default: return null;
    }
  }

  private addRareFinds(): void {
    const trinket = (id: string, name: string, icon: string, slot: EquipSlot, ability: Ability, defense: number, description: string) =>
      this.items.add(new ItemDef({ id, name, icon, type: ItemType.Armour, tier: 4, value: 200, slot, defense, description, abilityBonus: bonus(ability, 1) }));
    trinket("lucky_nugget", "Lucky nugget", "Nug", EquipSlot.Pocket, Ability.Luck, 0, "A gold nugget that seems to bring good fortune. Rarely found while mining.");
    trinket("woodland_cloak", "Woodland cloak", "Clk", EquipSlot.Cape, Ability.Agility, 2, "A light cloak woven from bark and moss. Rarely found while woodcutting.");
    trinket("pearl_charm", "Pearl charm", "Prl", EquipSlot.Pocket, Ability.Perception, 0, "A lustrous pearl on a cord. Rarely found while fishing.");
  }

  static skillcapeId(skill: SkillId): string {
    return "cape_" + SkillInfo.name(skill).toLowerCase();
  }

  private addSkillcapes(): void {
    for (const skill of AllSkills) {
      const ability = SkillInfo.governingAbility(skill);
      this.items.add(new ItemDef({
        id: GameContent.skillcapeId(skill), name: SkillInfo.name(skill) + " mastery cloak", icon: "Cp", type: ItemType.Armour,
        tier: 7, value: 9900, slot: EquipSlot.Cape, defense: 6,
        hasSkillRequirement: true, requiredSkill: skill, requiredSkillLevel: MaxLevel,
        abilityBonus: bonus(ability, 2),
        description: "Woven for those who reach 99 " + SkillInfo.name(skill) + ". +2 " + AbilityInfo.shortName(ability) + ".",
      }));
    }
  }

  // ------------------------------------------------------------------ spells and monsters

  private addSpells(): void {
    // The first spell is the cantrip: free, and cast whenever you lack mana for your chosen spell.
    const sp = (init: Partial<SpellDef>) => this.spells.add(new SpellDef(init));
    sp({ id: "ember_bolt", name: "Ember Bolt", level: 1, mana: 0, diceCount: 1, diceSides: 10, description: "Cantrip. A spark of flame (spell attack). Free to cast." });
    sp({ id: "arcane_darts", name: "Arcane Darts", level: 10, mana: 4, diceCount: 1, diceSides: 4, perHitBonus: 1, hits: 3, autoHit: true, description: "Three darts of force that never miss." });
    sp({ id: "frost_lance", name: "Frost Lance", level: 22, mana: 6, diceCount: 2, diceSides: 10, description: "A spear of ice (spell attack)." });
    sp({ id: "searing_rays", name: "Searing Rays", level: 35, mana: 10, diceCount: 2, diceSides: 6, hits: 3, description: "Three rays of fire, each with its own spell attack." });
    sp({ id: "thunderburst", name: "Thunderburst", level: 48, mana: 16, diceCount: 6, diceSides: 8, saveForHalf: true, description: "A crack of thunder. The target makes a save for half damage." });
    sp({ id: "firestorm", name: "Firestorm", level: 62, mana: 24, diceCount: 9, diceSides: 8, saveForHalf: true, description: "A roaring column of flame. Save for half." });
    sp({ id: "starfall", name: "Starfall", level: 80, mana: 36, diceCount: 12, diceSides: 10, saveForHalf: true, description: "Calls down burning starmetal. Save for half." });
  }

  monster(area: string, id: string, name: string, level: number, hitpoints: number, armorClass: number, toHit: number,
    diceCount: number, diceSides: number, damageBonus: number, attackSeconds: number, saveBonus: number,
    _weakness: CombatStyle, _resistance: CombatStyle, goldMin: number, goldMax: number, description: string, ...drops: DropDef[]): MonsterDef {
    // The two style arguments are from before the bestiary (bestiary.ts sets damage-type affinities now); ignored.
    return this.monsters.add(new MonsterDef({
      id, name, area, level, hitpoints, armorClass, toHit, diceCount, diceSides, damageBonus, attackSeconds, saveBonus,
      goldMin, goldMax, description, drops,
    }));
  }

  private addMonsters(): void {
    const none = CombatStyle.None, melee = CombatStyle.Melee, ranged = CombatStyle.Ranged, magic = CombatStyle.Magic;

    const ashfield = Regions.Ashfield;
    this.monster(ashfield, "field_rat", "Field rat", 2, 12, 8, 0, 1, 2, 0, 2.4, 0, none, none, 1, 6,
      "A fat rat that's been at the grain stores.", drop("birch_logs", 1, 2, 0.15));
    this.monster(ashfield, "goblin_skulker", "Goblin skulker", 5, 22, 11, 3, 1, 6, 0, 2.4, 1, magic, none, 3, 12,
      "Sneaky, cowardly and armed with a rusty knife.",
      drop("bronze_arrows", 5, 15, 0.2), drop("bronze_sword", 1, 1, 0.03), drop("uncut_lapis", 1, 1, 0.02));
    this.monster(ashfield, "hedge_spider", "Hedge spider", 7, 26, 11, 3, 1, 6, 0, 2.2, 1, melee, none, 3, 10,
      "As big as a dog, and it lives in the hedgerows.",
      drop("bronze_arrows", 3, 8, 0.15), drop("flax", 2, 4, 0.2));
    this.monster(ashfield, "ash_wolf", "Ash wolf", 9, 35, 12, 4, 1, 8, 0, 2.0, 2, ranged, none, 5, 15,
      "Grey-furred and fast. Keep your distance.",
      drop("cooked_minnow", 1, 3, 0.15), drop("iron_ore", 1, 1, 0.1));
    this.monster(ashfield, "scarecrow_husk", "Scarecrow husk", 12, 45, 12, 4, 1, 8, 1, 2.6, 2, magic, ranged, 6, 18,
      "Straw, sackcloth and something that shouldn't be awake. It burns nicely.",
      drop("flax", 3, 8, 0.4), drop("ash_logs", 1, 2, 0.15), drop("linen", 1, 2, 0.1));

    const cinderwood = Regions.Cinderwood;
    this.monster(cinderwood, "bandit_cutthroat", "Bandit cutthroat", 15, 60, 13, 5, 1, 10, 1, 2.4, 2, magic, melee, 15, 40,
      "Wears stolen leathers and parries well.",
      drop("iron_ingot", 1, 2, 0.1), drop("iron_arrows", 10, 20, 0.15), drop("uncut_jade", 1, 1, 0.03), drop("iron_sword", 1, 1, 0.03));
    this.monster(cinderwood, "briar_stalker", "Briar stalker", 18, 70, 13, 5, 1, 6, 1, 2.4, 3, magic, none, 12, 32,
      "A thorn-backed cat that hunts from the brambles.",
      drop("wolf_pelt", 1, 2, 0.25), drop("ash_logs", 1, 3, 0.15));
    this.monster(cinderwood, "thornback_boar", "Thornback boar", 22, 90, 14, 6, 2, 6, 1, 2.8, 3, melee, ranged, 10, 30,
      "Its spiny hide turns arrows aside.",
      drop("cooked_perch", 1, 3, 0.25), drop("ash_logs", 2, 4, 0.15));
    this.monster(cinderwood, "cinder_bear", "Cinderwood bear", 25, 110, 13, 6, 2, 6, 2, 3.0, 3, ranged, melee, 10, 30,
      "Soot-black fur and a terrible temper.",
      drop("boar_hide", 1, 1, 0.2), drop("cooked_perch", 1, 3, 0.2));
    this.monster(cinderwood, "ember_sprite", "Ember sprite", 28, 80, 15, 7, 2, 6, 2, 2.0, 4, ranged, magic, 20, 50,
      "A flickering fire spirit. Spells only feed it.",
      drop("coal", 2, 5, 0.2), drop("uncut_garnet", 1, 1, 0.04));

    const duskmire = Regions.Duskmire;
    this.monster(duskmire, "mire_leech", "Mire leech", 33, 140, 13, 7, 2, 6, 2, 2.2, 3, melee, magic, 25, 60,
      "Long as a man and always thirsty.",
      drop("raw_pike", 1, 3, 0.25), drop("uncut_garnet", 1, 1, 0.03));
    this.monster(duskmire, "bog_troll", "Bog troll", 38, 180, 15, 8, 2, 8, 3, 3.0, 4, magic, melee, 40, 100,
      "Shrugs off blades. Hates fire.",
      drop("cindersteel_ingot", 1, 2, 0.1), drop("cooked_pike", 1, 2, 0.2));
    this.monster(duskmire, "will_o_wisp", "Will-o'-wisp", 41, 150, 16, 8, 2, 8, 2, 2.4, 5, melee, ranged, 40, 90,
      "A drifting light that leads travellers into the bog.",
      drop("uncut_opal", 1, 1, 0.02), drop("linen", 2, 4, 0.2), drop("moonsilver_ore", 1, 2, 0.1));
    this.monster(duskmire, "duskmire_witch", "Duskmire witch", 45, 150, 14, 9, 3, 6, 3, 2.6, 6, melee, magic, 50, 120,
      "Wards herself against magic, but not against steel.",
      drop("uncut_opal", 1, 1, 0.03), drop("moonsilver_ore", 1, 3, 0.15), drop("duskwood_logs", 1, 2, 0.1));

    const greyspire = Regions.Greyspire;
    this.monster(greyspire, "hill_ogre", "Hill ogre", 48, 260, 14, 9, 2, 10, 3, 3.2, 4, magic, none, 50, 130,
      "Big, dim and very hard to knock down.",
      drop("cindersteel_ingot", 1, 2, 0.15), drop("troll_hide", 1, 1, 0.15), drop("cooked_glowfin", 1, 2, 0.2));
    this.monster(greyspire, "ironhide_golem", "Ironhide golem", 55, 300, 18, 10, 2, 10, 4, 3.2, 5, magic, ranged, 60, 150,
      "Arrows plink off its plating.",
      drop("moonsilver_ingot", 1, 2, 0.15), drop("starmetal_ore", 1, 1, 0.08));
    this.monster(greyspire, "highland_griffon", "Highland griffon", 58, 320, 17, 11, 2, 6, 3, 2.4, 6, ranged, melee, 70, 170,
      "It nests on the high crags and guards them fiercely.",
      drop("ironwood_logs", 1, 3, 0.15), drop("raw_sailfish", 1, 2, 0.2), drop("uncut_opal", 1, 1, 0.03));
    this.monster(greyspire, "stone_giant", "Stone giant", 63, 480, 17, 11, 3, 10, 4, 3.4, 7, magic, ranged, 100, 260,
      "Grey as the mountain, and about as patient.",
      drop("starmetal_ore", 1, 3, 0.2), drop("coal", 4, 10, 0.3), drop("uncut_sunstone", 1, 1, 0.015));

    const wastes = Regions.AshenWastes;
    this.monster(wastes, "dust_wraith", "Dust wraith", 62, 340, 16, 11, 2, 8, 4, 2.4, 6, magic, melee, 80, 200,
      "A whirl of ash wearing the shape of a person.",
      drop("uncut_opal", 1, 1, 0.03), drop("starmetal_arrows", 5, 15, 0.12));
    this.monster(wastes, "sand_basilisk", "Sand basilisk", 67, 430, 17, 12, 3, 8, 4, 3.0, 6, ranged, magic, 100, 240,
      "Don't meet its eyes.",
      drop("drake_scale", 1, 1, 0.15), drop("uncut_sunstone", 1, 1, 0.02));
    this.monster(wastes, "ash_ghoul", "Ash ghoul", 71, 460, 17, 12, 2, 10, 5, 2.2, 6, melee, ranged, 120, 280,
      "It digs up the old battlefields, looking for something.",
      drop("emberheart_ore", 1, 1, 0.06), drop("starmetal_ingot", 1, 1, 0.12), drop("raw_ember_eel", 1, 2, 0.2));
    this.monster(wastes, "cinder_giant", "Cinder giant", 75, 620, 18, 13, 4, 8, 5, 3.4, 8, ranged, magic, 150, 380,
      "Its footsteps leave glowing craters.",
      drop("emberheart_ore", 1, 2, 0.12), drop("coal", 6, 12, 0.3), drop("drake_scale", 1, 2, 0.2));

    const vents = Regions.Vents;
    this.monster(vents, "magma_drake", "Magma drake", 68, 420, 18, 12, 3, 10, 4, 3.0, 7, ranged, magic, 120, 300,
      "A young drake that bathes in lava.",
      drop("starmetal_ingot", 1, 1, 0.1), drop("emberheart_ore", 1, 1, 0.05), drop("uncut_sunstone", 1, 1, 0.02));
    this.monster(vents, "obsidian_sentinel", "Obsidian sentinel", 76, 640, 20, 13, 3, 10, 5, 3.2, 7, melee, ranged, 160, 400,
      "A guardian of black glass. A heavy blow shatters it.",
      drop("emberheart_ore", 1, 2, 0.12), drop("starmetal_ingot", 1, 2, 0.15));
    this.monster(vents, "ashen_revenant", "Ashen revenant", 80, 520, 19, 13, 4, 8, 5, 2.8, 8, magic, ranged, 150, 400,
      "A fallen knight of old Emberfall, still burning.",
      drop("emberheart_ore", 1, 2, 0.1), drop("starmetal_arrows", 10, 25, 0.15));
    this.monster(vents, "flamebound_archmage", "Flamebound archmage", 86, 600, 18, 14, 4, 8, 6, 2.6, 9, melee, magic, 220, 520,
      "A wizard who went looking for the wyrm's power, and found it.",
      drop("uncut_sunstone", 1, 1, 0.04), drop("linen", 4, 8, 0.3), drop("emberheart_ingot", 1, 1, 0.06));
    this.monster(vents, "cinder_wyrm", "The Cinder Wyrm", 95, 900, 21, 15, 4, 12, 6, 3.2, 10, ranged, melee, 400, 1000,
      "The ancient dragon beneath Emberfall.",
      drop("emberheart_ingot", 1, 2, 0.15), drop("uncut_sunstone", 1, 1, 0.06));
  }

  // ------------------------------------------------------------------ robes and leathers

  private addArmourSets(): void {
    // Hides drop from beasts; flax is gathered with Woodcutting and spun into linen with Crafting.
    this.resource("rough_hide", "Rough hide", "Hd1", 4, "A scrappy hide. Craft it into rough leather armour.", ItemType.Material, 1);
    this.resource("wolf_pelt", "Wolf pelt", "Hd2", 12, "Thick grey fur. Ash wolves and goblin chiefs carry them.", ItemType.Material, 2);
    this.resource("boar_hide", "Thornback hide", "Hd3", 30, "Spiny and tough. Dropped by thornback boars.", ItemType.Material, 3);
    this.resource("troll_hide", "Troll hide", "Hd4", 70, "It still twitches now and then.", ItemType.Material, 4);
    this.resource("drake_scale", "Drake scales", "Hd5", 160, "Heat-proof scales from magma drakes.", ItemType.Material, 5);
    this.resource("wyrm_scale", "Wyrm scales", "Hd6", 500, "Scales from the Cinder Wyrm itself.", ItemType.Material, 6);
    this.resource("flax", "Flax", "Flx", 2, "Pull it in the fields with Woodcutting. Spin it into linen.");
    this.resource("linen", "Linen", "Lin", 6, "Cloth for robes.", ItemType.Material, 1);

    this.activity("gather_flax", "Pull flax", SkillId.Woodcutting, 1, 2.6, 12, null, [a("flax", 1)]);
    this.activity("spin_linen", "Spin linen", SkillId.Crafting, 1, 2.0, 8, [a("flax", 2)], [a("linen", 1)]);

    for (const set of LeatherSets) for (const piece of LeatherPieces) this.addArmourPiece(set, piece, ArmourWeight.Medium);
    for (const set of RobeSets) for (const piece of RobePieces) this.addArmourPiece(set, piece, ArmourWeight.Light);
  }

  private addArmourPiece(set: ArmourSet, piece: ArmourPiece, weight: ArmourWeight): void {
    const robe = weight === ArmourWeight.Light;
    const t = set.tier;
    const def = new ItemDef({
      id: set.key + "_" + piece.key,
      name: set.name + " " + piece.name,
      icon: piece.icon,
      type: ItemType.Armour,
      tier: t,
      slot: piece.slot,
      weight,
      defense: piece.defensePerTier * t,
      attack: piece.powerPerTier * t,
      value: 8 * piece.count * t * t,
      hasSkillRequirement: true,
      requiredSkill: robe ? SkillId.Magic : SkillId.Archery,
      requiredSkillLevel: GameContent.combatLevelForTier(t),
      requiredDefenseLevel: GameContent.combatLevelForTier(t),
      description: robe
        ? "Light robes. Keep your full DEX bonus to AC and add spell power."
        : "Medium leather armour. DEX bonus to AC is capped at +2; adds archery power.",
    });
    if (robe) def.style = CombatStyle.Magic;
    else def.ranged = true;

    // D&D magic-item style bonuses on the better pieces.
    if (piece.slot === EquipSlot.Body && t >= 3) def.abilityBonus = bonus(robe ? Ability.Intelligence : Ability.Dexterity, t - 2);
    if (piece.slot === EquipSlot.Head && t >= 4) def.abilityBonus = bonus(robe ? Ability.Wisdom : Ability.Perception, 1);
    this.items.add(def);

    const count = robe ? piece.count + (t - 1) : piece.count;
    const inputs = robe && piece.needsGem && set.gem ? [a(set.material, count), a(set.gem, 1)] : [a(set.material, count)];
    this.activity("craft_" + def.id, (robe ? "Sew " : "Stitch ") + def.name.toLowerCase(), SkillId.Crafting,
      set.craftLevel + piece.levelOffset, 3.0, count * (8 + 10 * t), inputs, [a(def.id, 1)]);
  }

  // ------------------------------------------------------------------ boss uniques

  private addBossUniques(): void {
    const add = (init: Partial<ItemDef>) => this.items.add(new ItemDef(init));
    add({
      id: "skarnhammer", name: "Skarnhammer", icon: "SkH", type: ItemType.Weapon, tier: 6, value: 15000,
      slot: EquipSlot.MainHand, twoHanded: true, attack: 40, style: CombatStyle.Melee, diceCount: 2, diceSides: 12, attackSeconds: 3.0,
      hasSkillRequirement: true, requiredSkill: SkillId.Attack, requiredSkillLevel: 60,
      abilityBonus: bonus(Ability.Strength, 2, Ability.Constitution, 1),
      description: "Boss unique. A giant's hammer cut down to size, barely: 2d12, two-handed.",
    });
    add({
      id: "stoneheart_ring", name: "Stoneheart ring", icon: "SRg", type: ItemType.Armour, tier: 6, value: 12000,
      slot: EquipSlot.Ring, defense: 4, abilityBonus: bonus(Ability.Constitution, 2),
      requiredCharacterLevel: 35, description: "Boss unique. A band of living granite.",
    });
    add({
      id: "ashen_scepter", name: "Ashen scepter", icon: "ASc", type: ItemType.Weapon, tier: 6, value: 20000,
      slot: EquipSlot.MainHand, twoHanded: true, attack: 34, style: CombatStyle.Magic, attackSeconds: 2.8,
      hasSkillRequirement: true, requiredSkill: SkillId.Magic, requiredSkillLevel: 65,
      abilityBonus: bonus(Ability.Intelligence, 3),
      description: "Boss unique. The tyrant's sceptre still remembers how to command.",
    });
    add({
      id: "tyrants_crown", name: "Tyrant's crown", icon: "Crn", type: ItemType.Armour, tier: 6, value: 20000,
      slot: EquipSlot.Head, defense: 10, abilityBonus: bonus(Ability.Charisma, 2, Ability.Wisdom, 2),
      requiredCharacterLevel: 50, description: "Boss unique. Heavy, blackened gold.",
    });
    add({
      id: "grimtooth_cleaver", name: "Grimtooth's cleaver", icon: "Clv", type: ItemType.Weapon, tier: 3, value: 600,
      slot: EquipSlot.MainHand, attack: 16, style: CombatStyle.Melee, diceCount: 1, diceSides: 12, attackSeconds: 2.8,
      hasSkillRequirement: true, requiredSkill: SkillId.Attack, requiredSkillLevel: 15,
      abilityBonus: bonus(Ability.Strength, 1),
      description: "Boss unique. A notched goblin cleaver: 1d12, slow but heavy.",
    });
    add({
      id: "thornweave_longbow", name: "Thornweave longbow", icon: "LBw", type: ItemType.Weapon, tier: 4, value: 2000,
      slot: EquipSlot.MainHand, twoHanded: true, ranged: true, attack: 26, style: CombatStyle.Ranged,
      diceCount: 2, diceSides: 6, attackSeconds: 2.2,
      hasSkillRequirement: true, requiredSkill: SkillId.Archery, requiredSkillLevel: 30,
      abilityBonus: bonus(Ability.Dexterity, 1, Ability.Agility, 1),
      description: "Boss unique. Living wood that still flowers. Needs arrows.",
    });
    add({
      id: "bramble_cloak", name: "Bramble cloak", icon: "Brm", type: ItemType.Armour, tier: 4, value: 1500,
      slot: EquipSlot.Cape, defense: 4, abilityBonus: bonus(Ability.Agility, 1, Ability.Constitution, 1),
      requiredCharacterLevel: 15, description: "Boss unique. Thorns that only prick your enemies.",
    });
    add({
      id: "gloamwood_staff", name: "Gloamwood staff", icon: "GSt", type: ItemType.Weapon, tier: 5, value: 5000,
      slot: EquipSlot.MainHand, twoHanded: true, attack: 24, style: CombatStyle.Magic, attackSeconds: 2.8,
      hasSkillRequirement: true, requiredSkill: SkillId.Magic, requiredSkillLevel: 45,
      abilityBonus: bonus(Ability.Intelligence, 2, Ability.Wisdom, 1),
      description: "Boss unique. The hag's own staff. Casts a little faster than most.",
    });
    add({
      id: "hag_eye_amulet", name: "Hag-eye amulet", icon: "Eye", type: ItemType.Armour, tier: 5, value: 4000,
      slot: EquipSlot.Neck, defense: 3, abilityBonus: bonus(Ability.Perception, 2),
      requiredCharacterLevel: 20, description: "Boss unique. It blinks when nobody is looking.",
    });
    add({
      id: "wyrmfang", name: "Wyrmfang", icon: "WFg", type: ItemType.Weapon, tier: 7, value: 40000,
      slot: EquipSlot.MainHand, attack: 48, style: CombatStyle.Melee, diceCount: 3, diceSides: 8,
      hasSkillRequirement: true, requiredSkill: SkillId.Attack, requiredSkillLevel: 75,
      abilityBonus: bonus(Ability.Strength, 3),
      description: "Boss unique. A blade ground from the Cinder Wyrm's tooth: 3d8.",
    });
    add({
      id: "wyrmheart_amulet", name: "Wyrmheart amulet", icon: "WHt", type: ItemType.Armour, tier: 7, value: 40000,
      slot: EquipSlot.Neck, defense: 8, abilityBonus: bonus(Ability.Constitution, 2, Ability.Endurance, 2),
      requiredCharacterLevel: 40, description: "Boss unique. Still beating, faintly.",
    });
  }

  // ------------------------------------------------------------------ monster abilities and bosses

  private addMonsterAbilities(): void {
    this.give("field_rat", null, drop("rough_hide", 1, 1, 0.3));
    this.give("goblin_skulker", null, drop("rough_hide", 1, 1, 0.2), drop("flax", 2, 5, 0.25));
    this.give("ash_wolf", stun("Trip", 0.2, 11, Ability.Dexterity, 1.5), drop("wolf_pelt", 1, 2, 0.35));
    this.give("bandit_cutthroat", poison("Poisoned blade", 0.3, 12, 1, 4, 8), drop("wolf_pelt", 1, 2, 0.2), drop("linen", 2, 4, 0.2));
    this.give("thornback_boar", enrage("Gore", 0.3), drop("boar_hide", 1, 2, 0.4));
    this.give("ember_sprite", breath("Flare", 10, 13, Ability.Dexterity, 2, 6));
    this.give("bog_troll", regenerate("Troll blood", 2, DamageType.Fire, 6), drop("troll_hide", 1, 2, 0.35));
    this.give("duskmire_witch", stun("Hex", 0.25, 15, Ability.Wisdom, 2), drop("linen", 3, 6, 0.25));
    this.give("ironhide_golem", enrage("Overheat", 0.3));
    this.give("magma_drake", breath("Lava spit", 12, 16, Ability.Dexterity, 4, 8), drop("drake_scale", 1, 2, 0.35));
    this.give("ashen_revenant", drain("Soul burn", 0.5));
    this.give("hedge_spider", poison("Venomous bite", 0.25, 10, 1, 3, 6));
    this.give("briar_stalker", multiattack("Claw and bite", 2));
    this.give("cinder_bear", enrage("Maul", 0.3), drop("wolf_pelt", 1, 1, 0.2));
    this.give("mire_leech", drain("Blood drain", 0.5));
    this.give("will_o_wisp", stun("Bewildering glow", 0.2, 14, Ability.Wisdom, 1.5));
    this.give("hill_ogre", enrage("Bellow", 0.3));
    this.give("highland_griffon", multiattack("Beak and talons", 2), drop("drake_scale", 1, 1, 0.08));
    this.give("stone_giant", breath("Hurled boulder", 12, 16, Ability.Dexterity, 4, 10));
    this.give("dust_wraith", drain("Life drain", 0.4));
    this.give("sand_basilisk", stun("Petrifying gaze", 0.25, 17, Ability.Constitution, 2));
    this.give("ash_ghoul", poison("Paralytic claws", 0.3, 17, 2, 6, 8));
    this.give("cinder_giant", breath("Fire burst", 12, 18, Ability.Dexterity, 6, 8));
    this.give("obsidian_sentinel", enrage("Overheat", 0.3));
    this.give("flamebound_archmage", breath("Fireball", 10, 19, Ability.Dexterity, 8, 6));
    this.give("flamebound_archmage", stun("Hold person", 0.15, 18, Ability.Wisdom, 2));
  }

  private give(monsterId: string, ability: MonsterAbility | null, ...drops: DropDef[]): void {
    const m = this.monsters.get(monsterId);
    if (!m) return;
    if (ability) m.abilities.push(ability);
    m.drops.push(...drops);
  }

  private addBosses(): void {
    const none = CombatStyle.None, melee = CombatStyle.Melee, ranged = CombatStyle.Ranged, magic = CombatStyle.Magic;

    const grimtooth = this.monster(Regions.Ashfield, "grimtooth", "Grimtooth, Goblin Chief", 14, 140, 13, 4, 1, 6, 1, 2.4, 2,
      magic, none, 40, 90, "BOSS. The goblins' chief, twice their size and twice as mean.",
      drop("grimtooth_cleaver", 1, 1, 0.12), drop("wolf_pelt", 2, 4, 1.0), drop("iron_ingot", 2, 4, 0.5), drop("uncut_lapis", 1, 1, 0.25));
    grimtooth.abilities.push(multiattack("Frenzied chops", 2), enrage("Blood rage", 0.3));
    makeBoss(grimtooth, "goblin_trouble", 20);

    const thornmother = this.monster(Regions.Cinderwood, "thornmother", "The Thornmother", 34, 380, 15, 7, 2, 6, 2, 2.6, 4,
      magic, ranged, 120, 260, "BOSS. The heart of the Cinderwood brambles. Fire stops her healing.",
      drop("thornweave_longbow", 1, 1, 0.12), drop("bramble_cloak", 1, 1, 0.1), drop("boar_hide", 3, 6, 1.0),
      drop("cedar_logs", 10, 20, 0.5), drop("uncut_jade", 1, 1, 0.25));
    thornmother.abilities.push(regenerate("Rootmend", 3, DamageType.Fire, 5), poison("Barbed thorns", 0.4, 13, 1, 6, 8));
    makeBoss(thornmother, "embers_in_the_wood", 25);

    const gloam = this.monster(Regions.Duskmire, "old_mother_gloam", "Old Mother Gloam", 58, 650, 16, 10, 3, 6, 4, 2.6, 7,
      melee, magic, 300, 600, "BOSS. The hag who rules the mire. Wards against spells; steel bites deep.",
      drop("gloamwood_staff", 1, 1, 0.12), drop("hag_eye_amulet", 1, 1, 0.1), drop("troll_hide", 3, 6, 1.0), drop("uncut_opal", 1, 1, 0.2));
    gloam.abilities.push(stun("Hex", 0.3, 16, Ability.Wisdom, 2), drain("Siphon", 0.5), breath("Bog gas", 14, 16, Ability.Constitution, 6, 6));
    makeBoss(gloam, "mire_lights", 30);

    const skarn = this.monster(Regions.Greyspire, "skarn", "Skarn, the Stone King", 66, 800, 18, 12, 3, 10, 5, 3.2, 8,
      magic, ranged, 500, 1000, "BOSS. The oldest of the stone giants. The mountain shakes when he walks.",
      drop("skarnhammer", 1, 1, 0.1), drop("stoneheart_ring", 1, 1, 0.1), drop("starmetal_ingot", 3, 6, 1.0), drop("uncut_sunstone", 1, 1, 0.2));
    skarn.abilities.push(breath("Avalanche", 14, 17, Ability.Dexterity, 6, 10), stun("Earthshaker", 0.25, 17, Ability.Strength, 2));
    makeBoss(skarn, "giants_of_greyspire", 30);

    const malgrith = this.monster(Regions.AshenWastes, "malgrith", "Malgrith, the Ashen Tyrant", 78, 1000, 19, 14, 3, 12, 5, 3.0, 9,
      melee, magic, 700, 1400, "BOSS. A tyrant king who refused to die when his kingdom burned.",
      drop("ashen_scepter", 1, 1, 0.1), drop("tyrants_crown", 1, 1, 0.1), drop("drake_scale", 3, 6, 1.0), drop("emberheart_ore", 2, 4, 0.5));
    malgrith.abilities.push(drain("Soul harvest", 0.2), breath("Ash storm", 12, 18, Ability.Constitution, 8, 8), enrage("Tyrant's wrath", 0.3));
    makeBoss(malgrith, "ash_and_bone", 30);

    const wyrm = this.monsters.get("cinder_wyrm")!;
    wyrm.description = "BOSS. The ancient dragon beneath Emberfall.";
    wyrm.abilities.push(breath("Fire breath", 12, 19, Ability.Dexterity, 10, 8), enrage("Wrath of the deep", 0.25));
    wyrm.drops.push(drop("wyrmfang", 1, 1, 0.08), drop("wyrmheart_amulet", 1, 1, 0.08), drop("wyrm_scale", 3, 6, 1.0));
    makeBoss(wyrm, "into_the_vents", 30);
  }

  // ------------------------------------------------------------------ quests

  quest(id: string, name: string, area: string, giver: string, description: string, requires: string[],
    objectives: QuestObjective[], rewardGold: number, rewardCombatXp: number, rewardFeats: number, questPoints: number): QuestDef {
    return this.quests.add(new QuestDef({ id, name, area, giver, description, requires, objectives, rewardGold, rewardCombatXp, rewardFeats, questPoints }));
  }

  private addQuests(): void {
    const ash = Regions.Ashfield, wood = Regions.Cinderwood, mire = Regions.Duskmire, vents = Regions.Vents;

    let q = this.quest("rats_in_the_grain", "Rats in the Grain", ash, "Captain Hale",
      "The grain stores are crawling with rats. Clear some out and the watch will pay.",
      [], [kill("field_rat", 10)], 60, 400, 0, 1);
    q.rewardItems.push(a("cooked_perch", 5));

    q = this.quest("arming_the_watch", "Arming the Watch", ash, "Smith Brenna",
      "The watch needs bronze and firewood before the goblins get bolder.",
      [], [deliver("bronze_ingot", 5), deliver("birch_logs", 10)], 80, 0, 0, 1);
    q.rewardXp.push({ skill: SkillId.Smithing, xp: 300 }, { skill: SkillId.Mining, xp: 200 });
    q.rewardItems.push(a("bronze_sword", 1));

    q = this.quest("threads_and_thimbles", "Threads and Thimbles", ash, "Weaver Ilsa",
      "Ilsa will teach you to sew robes and stitch leather, if you bring her some linen. (Pull flax with Woodcutting, spin it with Crafting.)",
      [], [deliver("linen", 6)], 50, 0, 0, 1);
    q.rewardXp.push({ skill: SkillId.Crafting, xp: 400 });
    q.rewardItems.push(a("linen_gloves", 1), a("rough_leather_vambraces", 1));

    q = this.quest("a_fishers_favour", "A Fisher's Favour", ash, "Old Pell",
      "Pell's hands shake too much to fish these days. Bring him a proper meal.",
      [], [reach(SkillId.Fishing, 20), deliver("cooked_perch", 15)], 200, 0, 0, 1);
    q.rewardXp.push({ skill: SkillId.Fishing, xp: 2000 }, { skill: SkillId.Cooking, xp: 1000 });

    q = this.quest("goblin_trouble", "Goblin Trouble", ash, "Captain Hale",
      "Goblins and wolves have been raiding the farms. Thin them out and find out who leads them.",
      ["rats_in_the_grain"], [kill("goblin_skulker", 15), kill("ash_wolf", 5)], 150, 1500, 1, 2);
    q.unlocks = "Boss: Grimtooth, Goblin Chief";

    this.quest("grimtooths_end", "Grimtooth's End", ash, "Captain Hale",
      "Grimtooth leads the raids. End him.",
      ["goblin_trouble"], [kill("grimtooth", 1)], 400, 3000, 1, 3)
      .rewardXp.push({ skill: SkillId.Defense, xp: 1000 });

    q = this.quest("deep_veins", "Deep Veins", ash, "Foreman Dagny",
      "The old gold seam is open again. Prove you can work it.",
      [], [reach(SkillId.Mining, 30), deliver("gold_ingot", 5)], 500, 0, 1, 2);
    q.rewardXp.push({ skill: SkillId.Mining, xp: 8000 });
    q.rewardItems.push(a("uncut_jade", 2));

    q = this.quest("bandit_bounty", "Bandit Bounty", wood, "Ranger Coll",
      "Cutthroats are ambushing travellers on the Cinderwood road.",
      ["goblin_trouble"], [kill("bandit_cutthroat", 20)], 400, 4000, 0, 2);
    q.rewardItems.push(a("iron_arrows", 100));

    q = this.quest("embers_in_the_wood", "Embers in the Wood", wood, "Ranger Coll",
      "Something is waking deep in the brambles. The sprites and boars are only the start.",
      ["bandit_bounty"], [kill("ember_sprite", 15), kill("thornback_boar", 10)], 600, 6000, 1, 2);
    q.unlocks = "Boss: The Thornmother";

    this.quest("the_thornmother", "The Thornmother", wood, "Ranger Coll",
      "Burn out the heart of the brambles. She heals fast, so bring fire.",
      ["embers_in_the_wood"], [kill("thornmother", 1)], 1200, 12000, 1, 3)
      .rewardXp.push({ skill: SkillId.Woodcutting, xp: 5000 });

    q = this.quest("mire_lights", "Lights in the Mire", mire, "Sister Maren",
      "Lights dance over the Duskmire at night. Maren needs the trolls and witches dealt with, and food for the refugees.",
      ["the_thornmother"], [kill("bog_troll", 15), kill("duskmire_witch", 10), deliver("cooked_pike", 20)], 2000, 25000, 1, 2);
    q.unlocks = "Boss: Old Mother Gloam";

    this.quest("old_mother_gloam", "Old Mother Gloam", mire, "Sister Maren",
      "The hag behind it all. Her wards turn spells, so steel works best.",
      ["mire_lights"], [kill("old_mother_gloam", 1)], 4000, 40000, 2, 3)
      .rewardXp.push({ skill: SkillId.Defense, xp: 15000 });

    q = this.quest("giants_of_greyspire", "Giants of Greyspire", Regions.Greyspire, "Warden Holt",
      "The giants have come down from the peaks and the passes are closed. Drive them back.",
      ["old_mother_gloam"], [kill("hill_ogre", 15), kill("stone_giant", 10)], 5000, 50000, 0, 2);
    q.unlocks = "Boss: Skarn, the Stone King";

    this.quest("the_stone_king", "The Stone King", Regions.Greyspire, "Warden Holt",
      "Skarn leads them. Bring him down and the giants will scatter.",
      ["giants_of_greyspire"], [kill("skarn", 1)], 8000, 80000, 0, 3)
      .rewardXp.push({ skill: SkillId.Mining, xp: 20000 });

    q = this.quest("ash_and_bone", "Ash and Bone", Regions.AshenWastes, "Pilgrim Sefa",
      "Something stirs the dead of the old kingdom. Clear the road to the ruined throne.",
      ["the_stone_king"], [kill("dust_wraith", 15), kill("sand_basilisk", 10), kill("ash_ghoul", 10)], 10000, 100000, 0, 2);
    q.unlocks = "Boss: Malgrith, the Ashen Tyrant";

    this.quest("the_ashen_tyrant", "The Ashen Tyrant", Regions.AshenWastes, "Pilgrim Sefa",
      "Malgrith sits on his ash throne still. Unseat him.",
      ["ash_and_bone"], [kill("malgrith", 1)], 15000, 150000, 0, 4)
      .rewardXp.push({ skill: SkillId.Defense, xp: 40000 });

    q = this.quest("into_the_vents", "Into the Vents", vents, "Archivist Orren",
      "The old records speak of a wyrm beneath Emberfall. Reach it, and bring starmetal for the wards.",
      ["the_ashen_tyrant"],
      [kill("magma_drake", 20), kill("ashen_revenant", 15), deliver("starmetal_ingot", 10), reach(SkillId.Defense, 60)],
      8000, 80000, 2, 3);
    q.unlocks = "Boss: The Cinder Wyrm";

    this.quest("wyrmslayer", "Wyrmslayer", vents, "Archivist Orren",
      "Slay the Cinder Wyrm and end the burning.",
      ["into_the_vents"], [kill("cinder_wyrm", 1)], 25000, 200000, 3, 5);

    // Every boss quest grants a bonus feat; nothing else does.
    for (const quest of this.quests.all) quest.rewardFeats = 0;
    for (const id of ["grimtooths_end", "the_thornmother", "old_mother_gloam", "the_stone_king", "the_ashen_tyrant", "wyrmslayer"])
      this.quests.get(id)!.rewardFeats = 1;
  }

  // ------------------------------------------------------------------ regions

  private addRegions(): void {
    const r = this.regions;
    r.add({
      id: "ashfield", name: Regions.Ashfield, minCharacterLevel: 1, levels: "1-15",
      description: "Farmland around the town of Emberfall. Copper, tin and iron in the old quarry, birch and ash in the hedgerows, minnows in the millpond.",
      activities: ["mine_copper", "mine_tin", "mine_iron", "chop_birch", "chop_ash", "gather_flax", "fish_minnow"],
    });
    r.add({
      id: "cinderwood", name: Regions.Cinderwood, minCharacterLevel: 8, levels: "15-35",
      description: "A smouldering forest of cedar and bramble. Coal and gold seams in the hills, perch in the streams.",
      activities: ["mine_iron", "mine_coal", "mine_gold", "chop_ash", "chop_cedar", "gather_flax", "fish_perch"],
    });
    r.add({
      id: "duskmire", name: Regions.Duskmire, minCharacterLevel: 20, levels: "30-58",
      description: "A drowned marsh under a permanent dusk. Moonsilver in the sunken mines, ironwood on the islands, pike and glowfin in the pools.",
      activities: ["mine_coal", "mine_moonsilver", "chop_cedar", "chop_ironwood", "fish_pike", "fish_glowfin"],
    });
    r.add({
      id: "greyspire", name: Regions.Greyspire, minCharacterLevel: 32, levels: "48-66",
      description: "High, cold moorland under the giants' peaks. Starmetal in the crags, gold and coal in the passes, sailfish in the mountain lakes.",
      activities: ["mine_coal", "mine_gold", "mine_starmetal", "chop_ironwood", "fish_glowfin", "fish_sailfish"],
    });
    r.add({
      id: "ashen_wastes", name: Regions.AshenWastes, minCharacterLevel: 45, levels: "60-78",
      description: "The burnt ruin of an old kingdom. Duskwood in the dead groves, starmetal in the slag, ember eels in the hot springs.",
      activities: ["mine_coal", "mine_starmetal", "chop_duskwood", "fish_sailfish", "fish_ember_eel"],
    });
    r.add({
      id: "emberdeep", name: Regions.Vents, minCharacterLevel: 58, levels: "68-95",
      description: "Volcanic caverns under Emberfall, where the Cinder Wyrm sleeps. Emberheart ore, glimmerwood and the hottest fishing spots.",
      activities: ["mine_coal", "mine_emberheart", "chop_duskwood", "chop_glimmerwood", "fish_ember_eel"],
    });
  }

}

// ---------------------------------------------------------------------------- data tables and helpers

/** Region display names, as monsters and quests refer to them. */
export const Regions = {
  Ashfield: "Ashfield Outskirts",
  Cinderwood: "Cinderwood",
  Duskmire: "Duskmire",
  Greyspire: "Greyspire Highlands",
  AshenWastes: "Ashen Wastes",
  Vents: "Emberdeep Vents",
} as const;

export function makeBoss(m: MonsterDef, questId: string, respawn: number): void {
  m.isBoss = true;
  m.unlockedByQuest = questId;
  m.respawnSeconds = respawn;
}

export const poison = (name: string, chance: number, dc: number, diceCount: number, diceSides: number, seconds: number) =>
  new MonsterAbility({ kind: MonsterAbilityKind.Poison, name, chance, dc, save: Ability.Constitution, diceCount, diceSides, seconds });
export const regenerate = (name: string, perSecond: number, stopType: DamageType | null, seconds: number) =>
  new MonsterAbility({ kind: MonsterAbilityKind.Regenerate, name, value: perSecond, stopType, seconds });
export const enrage = (name: string, belowShare: number) => new MonsterAbility({ kind: MonsterAbilityKind.Enrage, name, value: belowShare });
export const breath = (name: string, seconds: number, dc: number, save: Ability, diceCount: number, diceSides: number) =>
  new MonsterAbility({ kind: MonsterAbilityKind.Breath, name, seconds, dc, save, diceCount, diceSides });
export const stun = (name: string, chance: number, dc: number, save: Ability, seconds: number) =>
  new MonsterAbility({ kind: MonsterAbilityKind.Stun, name, chance, dc, save, seconds });
export const drain = (name: string, share: number) => new MonsterAbility({ kind: MonsterAbilityKind.Drain, name, value: share });
export const multiattack = (name: string, attacks: number) => new MonsterAbility({ kind: MonsterAbilityKind.Multiattack, name, value: attacks });

export const kill = (target: string, amount: number): QuestObjective => ({ kind: QuestObjectiveKind.Kill, target, skill: SkillId.Mining, amount });
export const deliver = (target: string, amount: number): QuestObjective => ({ kind: QuestObjectiveKind.Deliver, target, skill: SkillId.Mining, amount });
export const reach = (skill: SkillId, level: number): QuestObjective => ({ kind: QuestObjectiveKind.ReachLevel, target: "", skill, amount: level });

interface ArmourSet {
  key: string;
  name: string;
  tier: number;
  craftLevel: number;
  /** Hide or linen. */
  material: string;
  /** Robes from tier 2 also need a gem in the big pieces. */
  gem?: string;
}

interface ArmourPiece {
  key: string;
  name: string;
  icon: string;
  slot: EquipSlot;
  count: number;
  levelOffset: number;
  defensePerTier: number;
  powerPerTier: number;
  needsGem?: boolean;
}

const LeatherSets: readonly ArmourSet[] = [
  { key: "rough_leather", name: "Rough leather", tier: 1, craftLevel: 1, material: "rough_hide" },
  { key: "wolfhide", name: "Wolfhide", tier: 2, craftLevel: 12, material: "wolf_pelt" },
  { key: "boarhide", name: "Boarhide", tier: 3, craftLevel: 25, material: "boar_hide" },
  { key: "trollhide", name: "Trollhide", tier: 4, craftLevel: 40, material: "troll_hide" },
  { key: "drakescale", name: "Drakescale", tier: 5, craftLevel: 55, material: "drake_scale" },
  { key: "wyrmscale", name: "Wyrmscale", tier: 6, craftLevel: 70, material: "wyrm_scale" },
];

const LeatherPieces: readonly ArmourPiece[] = [
  { key: "vambraces", name: "vambraces", icon: "Vb", slot: EquipSlot.Hands, count: 1, levelOffset: 0, defensePerTier: 1, powerPerTier: 1 },
  { key: "boots", name: "boots", icon: "Bt", slot: EquipSlot.Feet, count: 2, levelOffset: 1, defensePerTier: 1, powerPerTier: 0 },
  { key: "coif", name: "coif", icon: "Cf", slot: EquipSlot.Head, count: 2, levelOffset: 3, defensePerTier: 1, powerPerTier: 1 },
  { key: "chaps", name: "chaps", icon: "Ch", slot: EquipSlot.Legs, count: 4, levelOffset: 5, defensePerTier: 3, powerPerTier: 0 },
  { key: "jerkin", name: "jerkin", icon: "Jk", slot: EquipSlot.Body, count: 5, levelOffset: 7, defensePerTier: 4, powerPerTier: 2 },
];

const RobeSets: readonly ArmourSet[] = [
  { key: "linen", name: "Linen", tier: 1, craftLevel: 1, material: "linen" },
  { key: "lapis", name: "Lapis", tier: 2, craftLevel: 12, material: "linen", gem: "lapis" },
  { key: "jade", name: "Jade", tier: 3, craftLevel: 26, material: "linen", gem: "jade" },
  { key: "garnet", name: "Garnet", tier: 4, craftLevel: 40, material: "linen", gem: "garnet" },
  { key: "opal", name: "Opal", tier: 5, craftLevel: 55, material: "linen", gem: "opal" },
  { key: "sunstone", name: "Sunstone", tier: 6, craftLevel: 70, material: "linen", gem: "sunstone" },
];

const RobePieces: readonly ArmourPiece[] = [
  { key: "gloves", name: "gloves", icon: "Gv", slot: EquipSlot.Hands, count: 1, levelOffset: 0, defensePerTier: 0, powerPerTier: 1 },
  { key: "slippers", name: "slippers", icon: "Sl", slot: EquipSlot.Feet, count: 2, levelOffset: 1, defensePerTier: 1, powerPerTier: 0 },
  { key: "hood", name: "hood", icon: "Hd", slot: EquipSlot.Head, count: 2, levelOffset: 3, defensePerTier: 1, powerPerTier: 1, needsGem: true },
  { key: "robe_skirt", name: "robe skirt", icon: "Rs", slot: EquipSlot.Legs, count: 4, levelOffset: 5, defensePerTier: 1, powerPerTier: 1, needsGem: true },
  { key: "robe_top", name: "robe top", icon: "Rb", slot: EquipSlot.Body, count: 5, levelOffset: 7, defensePerTier: 2, powerPerTier: 2, needsGem: true },
];

export function drop(itemId: string, min: number, max: number, chance: number): DropDef {
  return { itemId, min, max, chance };
}

export function a(itemId: string, count: number): ItemAmount {
  return { itemId, count };
}

export function bonus(first: Ability, firstValue: number, second = Ability.Strength, secondValue = 0): number[] {
  const b = new Array<number>(AbilityCount).fill(0);
  b[first] += firstValue;
  b[second] += secondValue;
  return b;
}

/** Weapon damage dice per tier: 1d6, 1d8, 1d10, 2d6, 2d8, 2d10. */
export function weaponDice(tier: number): [number, number] {
  switch (tier) {
    case 1: return [1, 6];
    case 2: return [1, 8];
    case 3: return [1, 10];
    case 4: return [2, 6];
    case 5: return [2, 8];
    default: return [2, 10];
  }
}

export interface Metal {
  key: string;
  name: string;
  icon: string;
  tier: number;
  /** Smithing level for the ingot and the first items. */
  smithLevel: number;
  /** Gathering level to use the pickaxe/hatchet. */
  toolLevel: number;
  xpPerBar: number;
}

export interface Gem {
  key: string;
  name: string;
  tier: number;
  cutLevel: number;
  cutXp: number;
  value: number;
  /** Relative chance of finding it while mining. */
  weight: number;
  ringAbility: Ability;
  ringBonus: number;
  amuletAbilityA: Ability;
  amuletAbilityB: Ability;
}

export const Gems: readonly Gem[] = [
  { key: "lapis", name: "Lapis", tier: 3, cutLevel: 1, cutXp: 48, value: 60, weight: 50, ringAbility: Ability.Wisdom, ringBonus: 1, amuletAbilityA: Ability.Intelligence, amuletAbilityB: Ability.Wisdom },
  { key: "jade", name: "Jade", tier: 4, cutLevel: 20, cutXp: 66, value: 120, weight: 30, ringAbility: Ability.Perception, ringBonus: 1, amuletAbilityA: Ability.Dexterity, amuletAbilityB: Ability.Agility },
  { key: "garnet", name: "Garnet", tier: 5, cutLevel: 35, cutXp: 84, value: 250, weight: 15, ringAbility: Ability.Strength, ringBonus: 1, amuletAbilityA: Ability.Strength, amuletAbilityB: Ability.Endurance },
  { key: "opal", name: "Opal", tier: 6, cutLevel: 50, cutXp: 105, value: 600, weight: 5, ringAbility: Ability.Luck, ringBonus: 2, amuletAbilityA: Ability.Constitution, amuletAbilityB: Ability.Luck },
  { key: "sunstone", name: "Sunstone", tier: 7, cutLevel: 65, cutXp: 135, value: 1500, weight: 2, ringAbility: Ability.Strength, ringBonus: 2, amuletAbilityA: Ability.Agility, amuletAbilityB: Ability.Perception },
];

/** Item ids from saves made before Emberfall got its own names (v1-v3). */
const LegacyItemIds: Record<string, string> = {
  // Slayer trinkets from before they became gear.
  cold_iron_charm: "cold_iron_dagger", unmaking_chisel: "runebreaker_gauntlets", grounding_rod: "grounding_boots",
  mithril_ore: "moonsilver_ore", adamantite_ore: "starmetal_ore", runite_ore: "emberheart_ore",
  logs: "birch_logs", oak_logs: "ash_logs", willow_logs: "cedar_logs",
  maple_logs: "ironwood_logs", yew_logs: "duskwood_logs", magic_logs: "glimmerwood_logs",
  raw_shrimp: "raw_minnow", raw_trout: "raw_perch", raw_salmon: "raw_pike",
  raw_lobster: "raw_glowfin", raw_swordfish: "raw_sailfish", raw_shark: "raw_ember_eel",
  cooked_shrimp: "cooked_minnow", cooked_trout: "cooked_perch", cooked_salmon: "cooked_pike",
  cooked_lobster: "cooked_glowfin", cooked_swordfish: "cooked_sailfish", cooked_shark: "cooked_ember_eel",
  fly_rod: "fishing_rod", steel_harpoon: "cindersteel_harpoon", mithril_harpoon: "moonsilver_harpoon",
  shortbow: "birch_shortbow", oak_shortbow: "ash_shortbow", willow_shortbow: "cedar_shortbow",
  maple_shortbow: "ironwood_shortbow", yew_shortbow: "duskwood_shortbow", magic_shortbow: "glimmerwood_shortbow",
  uncut_sapphire: "uncut_lapis", uncut_emerald: "uncut_jade", uncut_ruby: "uncut_garnet",
  uncut_diamond: "uncut_opal", uncut_dragonstone: "uncut_sunstone",
  sapphire: "lapis", emerald: "jade", ruby: "garnet", diamond: "opal", dragonstone: "sunstone",
};

/** Maps an old item id to its current one, including metal, ingot and gear renames. */
export function migrateItemId(id: string): string {
  if (!id) return id;
  if (Object.prototype.hasOwnProperty.call(LegacyItemIds, id)) return LegacyItemIds[id];
  for (const g of ["sapphire", "emerald", "ruby", "diamond", "dragonstone"])
    if (id.startsWith(g + "_")) return LegacyItemIds[g] + id.substring(g.length);
  const oldMetals = ["steel", "mithril", "adamant", "rune"];
  const newMetals = ["cindersteel", "moonsilver", "starmetal", "emberheart"];
  let result = id;
  for (let i = 0; i < oldMetals.length; i++) {
    if (!result.startsWith(oldMetals[i] + "_")) continue;
    result = newMetals[i] + result.substring(oldMetals[i].length);
    break;
  }
  if (result.endsWith("_bar")) result = result.substring(0, result.length - 4) + "_ingot";
  return result.replace("_full_helm", "_helm").replace("_kiteshield", "_shield").replace("_platelegs", "_greaves").replace("_platebody", "_breastplate");
}

/** Every old id that migrateItemId knows (for tests). */
export function legacyItemIds(): Record<string, string> {
  return { ...LegacyItemIds };
}

export const Metals: readonly Metal[] = [
  { key: "bronze", name: "Bronze", icon: "Br", tier: 1, smithLevel: 1, toolLevel: 1, xpPerBar: 12 },
  { key: "iron", name: "Iron", icon: "Fe", tier: 2, smithLevel: 14, toolLevel: 10, xpPerBar: 24 },
  { key: "cindersteel", name: "Cindersteel", icon: "Cs", tier: 3, smithLevel: 30, toolLevel: 22, xpPerBar: 36 },
  { key: "moonsilver", name: "Moonsilver", icon: "Ms", tier: 4, smithLevel: 48, toolLevel: 35, xpPerBar: 50 },
  { key: "starmetal", name: "Starmetal", icon: "Sm", tier: 5, smithLevel: 66, toolLevel: 52, xpPerBar: 64 },
  { key: "emberheart", name: "Emberheart", icon: "Eh", tier: 6, smithLevel: 82, toolLevel: 70, xpPerBar: 80 },
];
