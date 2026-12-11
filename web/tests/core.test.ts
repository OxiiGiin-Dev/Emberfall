// Ported from the Unity EditMode tests (Assets/Emberfall/Tests/Editor/CoreTests.cs).
import { describe, expect, test } from "bun:test";
import {
  Ability, AbilityInfo, ArmourWeight, CombatStyle, EquipSlot, Rng, SkillCount, SkillId, ToolType, XpTable,
} from "../src/core/basics";
import { CharacterSheet } from "../src/core/character";
import { QuestObjectiveKind, QuestStatus, TrainingStances } from "../src/core/combat";
import { GameContent, legacyItemIds, migrateItemId } from "../src/core/content";
import { EmberfallGame } from "../src/core/game";
import { ActiveSkills, PassiveStat } from "../src/core/feats";
import { PatchType } from "../src/core/expansion";
import { DotKind } from "../src/core/dots";
import { BossTaskKills, SlayerTrinkets, familyOf } from "../src/core/slayer";
import { Condition } from "../src/core/dnd";

const content = GameContent.create();

/** Slayer 99 and one of every slayer store trinket, for tests that fight slayer-locked creatures. */
function slayerReady(game: EmberfallGame): void {
  game.skills.addXp(SkillId.Slayer, XpTable.xpForLevel(99) - game.skills.getXp(SkillId.Slayer));
  for (const t of SlayerTrinkets) game.bank.add(t.id, t.consumed ? 1000 : 1);
}

function newGame(seed = 12345): EmberfallGame {
  const game = new EmberfallGame(content, seed);
  game.newGame();
  game.confirmAbilities();
  game.tutorialDismissed = true; // its rewards would throw off the numbers
  return game;
}

function wield(game: EmberfallGame, itemId: string, count = 1): void {
  game.bank.add(itemId, count);
  const ok = game.equipItem(itemId);
  if (!ok) throw new Error("could not equip " + itemId);
}

function box(game: EmberfallGame, skill: SkillId) {
  return game.getContainer(skill)!;
}

/** Puts the player in a region instantly (tests skip the walk). */
function placeIn(game: EmberfallGame, regionId: string): void {
  game.region = content.regions.get(regionId)!;
}

/** Puts the player where a monster lives. */
function placeAt(game: EmberfallGame, monsterId: string): void {
  game.region = content.regions.byDisplayName(content.monsters.get(monsterId)!.area)!;
}

/** Raises the character to a level and takes the feat (abilities are pushed to 20 so prerequisites pass). */
function giveFeat(game: EmberfallGame, featId: string, level = 40): void {
  if (game.character.level < level) game.character.addXp(XpTable.xpForLevel(level) - game.character.xp);
  const f = content.feats.get(featId)!;
  for (const [a, v] of f.prereqs.abilities ?? []) while (game.character.baseScore(a) < v) {
    game.increaseAbility(a);
    game.confirmAbilities();
  }
  for (const [sk, v] of f.prereqs.skills ?? []) if (game.skills.level(sk) < v) game.skills.addXp(sk, XpTable.xpForLevel(v) - game.skills.getXp(sk));
  for (const id of f.prereqs.feats ?? []) if (!game.feats.hasFeat(id)) giveFeat(game, id, level);
  if (!game.takeFeat(featId)) throw new Error("could not take " + featId + ": " + game.featProblem(featId));
}

function collectLog(game: EmberfallGame): string[] {
  const lines: string[] = [];
  game.onCombatLog.on(l => lines.push(l));
  return lines;
}

/** JSON round trip, like a real save to localStorage. */
function roundTrip(game: EmberfallGame, seed = 1): EmberfallGame {
  const save = JSON.parse(JSON.stringify(game.toSave()));
  const loaded = new EmberfallGame(content, seed);
  loaded.load(save);
  return loaded;
}

describe("character and skills", () => {
  test("XP curve matches the classic curve", () => {
    expect(XpTable.xpForLevel(2)).toBe(83);
    expect(XpTable.xpForLevel(10)).toBe(1154);
    expect(XpTable.xpForLevel(99)).toBe(13034431);
    expect(XpTable.levelForXp(82)).toBe(1);
    expect(XpTable.levelForXp(83)).toBe(2);
  });

  test("point-buy starts humble: 6 points across ten abilities", () => {
    const c = new CharacterSheet();
    expect(c.creationPointsRemaining).toBe(6);
    for (let i = 0; i < 7; i++) c.increase(Ability.Strength);
    expect(c.baseScore(Ability.Strength)).toBe(13); // 14 would cost 7
    expect(c.creationPointsRemaining).toBe(1);
    expect(c.increase(Ability.Dexterity)).toBe(true);
    expect(c.creationPointsRemaining).toBe(0);
    expect(c.canIncrease(Ability.Wisdom)).toBe(false);
    expect(c.increase(Ability.Strength)).toBe(false);
  });

  test("level-ups grant pending points that confirm", () => {
    const c = new CharacterSheet();
    c.confirm();
    c.addXp(XpTable.xpForLevel(3));
    expect(c.level).toBe(3);
    expect(c.availablePoints).toBe(2);
    c.increase(Ability.Wisdom);
    expect(c.displayScore(Ability.Wisdom)).toBe(9);
    expect(c.baseScore(Ability.Wisdom)).toBe(8);
    c.confirm();
    expect(c.baseScore(Ability.Wisdom)).toBe(9);
    expect(c.availablePoints).toBe(1);
  });

  test("modifiers follow D&D rules", () => {
    expect(AbilityInfo.modifier(8)).toBe(-1);
    expect(AbilityInfo.modifier(10)).toBe(0);
    expect(AbilityInfo.modifier(11)).toBe(0);
    expect(AbilityInfo.modifier(15)).toBe(2);
  });

  test("governing ability speeds up its skill", () => {
    const game = new EmberfallGame(content, 3);
    game.newGame();
    const before = game.skillSpeed(SkillId.Mining);
    for (let i = 0; i < 7; i++) game.increaseAbility(Ability.Strength);
    game.confirmAbilities();
    expect(game.skillSpeed(SkillId.Mining)).toBeGreaterThan(before);
  });
});

describe("skilling", () => {
  test("mining produces ore and XP", () => {
    const game = newGame();
    expect(game.startActivity("mine_copper")).toBe(true);
    game.tick(60);
    expect(box(game, SkillId.Mining).count("copper_ore")).toBeGreaterThan(0);
    expect(game.bank.count("copper_ore")).toBe(0);
    expect(game.skills.getXp(SkillId.Mining)).toBeGreaterThan(0);
    expect(game.character.xp).toBeGreaterThan(0);
  });

  test("mining without a pickaxe fails", () => {
    const game = newGame();
    game.toolbelt.set(ToolType.Pickaxe, null);
    expect(game.startActivity("mine_copper")).toBe(false);
  });

  test("training requires a confirmed character", () => {
    const game = new EmberfallGame(content, 1);
    game.newGame();
    expect(game.startActivity("mine_copper")).toBe(false);
  });

  test("gathering fills the storage box, pauses when it's full, and carries on once banked", () => {
    const game = newGame();
    const rack = box(game, SkillId.Woodcutting);
    expect(rack.tier).toBe(1);
    expect(game.containerCapacity(rack)).toBe(100);
    expect(game.startActivity("chop_birch")).toBe(true);
    game.tick(3600);
    expect(rack.total).toBe(100); // logs, and maybe a bird's nest
    expect(game.bank.count("birch_logs")).toBe(0);
    expect(game.currentActivity?.id).toBe("chop_birch");
    expect(game.gatheringPaused).toBe(true);
    const xp = game.skills.getXp(SkillId.Woodcutting);
    game.tick(600);
    expect(game.skills.getXp(SkillId.Woodcutting)).toBe(xp);
    expect(game.emptyContainer(SkillId.Woodcutting)).toBe(true);
    expect(game.bank.count("birch_logs") + game.bank.count("birds_nest")).toBe(100);
    expect(game.gatheringPaused).toBe(false);
    game.tick(60);
    expect(rack.total).toBeGreaterThan(0);
    expect(game.skills.getXp(SkillId.Woodcutting)).toBeGreaterThan(xp);
  });

  test("you can't start gathering into a full box", () => {
    const game = newGame();
    box(game, SkillId.Mining).add("copper_ore", 100);
    expect(game.startActivity("mine_copper")).toBe(false);
    expect(game.runProblem(content.activities.get("mine_copper")!)).toContain("ore cart is full");
    game.depositAll();
    expect(game.startActivity("mine_copper")).toBe(true);
  });

  test("production can use what's in a box", () => {
    const game = newGame();
    box(game, SkillId.Mining).add("copper_ore", 2);
    box(game, SkillId.Mining).add("tin_ore", 2);
    expect(game.startActivity("smelt_bronze")).toBe(true);
    game.tick(60);
    expect(game.bank.count("bronze_ingot")).toBe(2);
    expect(box(game, SkillId.Mining).total).toBe(0);
  });

  test("smelting consumes ore from the bank", () => {
    const game = newGame();
    game.bank.add("copper_ore", 5);
    game.bank.add("tin_ore", 5);
    expect(game.startActivity("smelt_bronze")).toBe(true);
    game.tick(600);
    // Some smelts fail (the ore is ruined) at level 1.
    expect(game.bank.count("bronze_ingot") + game.sessionFails).toBe(5);
    expect(game.bank.count("bronze_ingot")).toBeGreaterThan(0);
    expect(game.bank.count("copper_ore")).toBe(0);
    expect(game.currentActivity).toBeNull();
  });

  test("offline progress returns a summary", () => {
    const game = newGame();
    game.startActivity("fish_minnow");
    const summary = game.applyOfflineProgress(600);
    expect(summary).not.toBeNull();
    expect(summary!).toContain("Fishing");
  });

  test("every activity references real items", () => {
    for (const a of content.activities.all) {
      for (const i of a.inputs) expect(content.items.contains(i.itemId)).toBe(true);
      for (const o of a.outputs) expect(content.items.contains(o.itemId)).toBe(true);
    }
  });

  test("mining sometimes finds gems", () => {
    const game = newGame();
    box(game, SkillId.Mining).tier = 10;
    game.startActivity("mine_copper");
    game.tick(3600);
    const gems = ["uncut_lapis", "uncut_jade", "uncut_garnet", "uncut_opal", "uncut_sunstone"].reduce((n, g) => n + game.countAnywhere(g), 0);
    expect(gems).toBeGreaterThan(0);
  });

  test("crafting cuts gems and makes jewellery", () => {
    const game = newGame();
    game.bank.add("uncut_lapis", 2);
    game.bank.add("gold_ingot", 1);
    game.skills.addXp(SkillId.Crafting, XpTable.xpForLevel(60)); // high enough never to ruin anything
    expect(game.startActivity("cut_lapis")).toBe(true);
    game.tick(10);
    expect(game.countAnywhere("lapis")).toBeGreaterThan(0);
    expect(game.startActivity("craft_lapis_ring")).toBe(true);
    game.tick(10);
    expect(game.countAnywhere("lapis_ring")).toBe(1);
  });

  test("every non-combat skill has content near the max level", () => {
    for (const skill of [SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing, SkillId.Smithing, SkillId.Fletching, SkillId.Cooking, SkillId.Crafting]) {
      const top = Math.max(...content.activities.forSkill(skill).map(a => a.level));
      expect(top).toBeGreaterThanOrEqual(70);
    }
  });

  test("flax spins into linen", () => {
    const game = newGame();
    expect(game.startActivity("gather_flax")).toBe(true);
    game.tick(120);
    expect(game.countAnywhere("flax")).toBeGreaterThan(1);
    expect(game.startActivity("spin_linen")).toBe(true);
    game.tick(30);
    expect(game.countAnywhere("linen")).toBeGreaterThan(0);
  });
});

describe("items and equipment", () => {
  test("equipping from the bank swaps gear back into it", () => {
    const game = newGame();
    wield(game, "bronze_sword");
    expect(game.equipment.get(EquipSlot.MainHand)).toBe("bronze_sword");
    expect(game.bank.count("bronze_sword")).toBe(0);
    expect(game.toHit(CombatStyle.Melee)).toBeGreaterThan(0);
    game.skills.addXp(SkillId.Attack, XpTable.xpForLevel(10));
    wield(game, "iron_sword");
    expect(game.bank.count("bronze_sword")).toBe(1);
    expect(game.unequip(EquipSlot.MainHand)).toBe(true);
    expect(game.bank.count("iron_sword")).toBe(1);
  });

  test("equipping respects requirements", () => {
    const game = newGame();
    game.bank.add("moonsilver_breastplate", 1);
    expect(game.equipItem("moonsilver_breastplate")).toBe(false);
  });

  test("starter tools are on the toolbelt", () => {
    const game = newGame();
    expect(game.toolbelt.get(ToolType.Pickaxe)).toBe("bronze_pickaxe");
    expect(game.toolbelt.get(ToolType.Hatchet)).toBe("bronze_hatchet");
    expect(game.toolbelt.get(ToolType.FishingGear)).toBe("small_net");
  });

  test("the toolbelt only accepts better tools", () => {
    const game = newGame();
    game.bank.add("bronze_pickaxe", 1);
    expect(game.addToToolbeltFromBank(game.bank.indexOf("bronze_pickaxe"))).toBe(false);
    game.bank.add("iron_pickaxe", 1);
    game.skills.addXp(SkillId.Mining, XpTable.xpForLevel(10));
    expect(game.addToToolbeltFromBank(game.bank.indexOf("iron_pickaxe"))).toBe(true);
    expect(game.toolbelt.get(ToolType.Pickaxe)).toBe("iron_pickaxe");
    expect(game.bank.count("bronze_pickaxe")).toBe(2);
    expect(game.takeFromToolbelt(ToolType.Pickaxe)).toBe(true);
    expect(game.bank.count("iron_pickaxe")).toBe(1);
  });

  test("a two-handed bow removes the shield", () => {
    const game = newGame();
    wield(game, "bronze_shield");
    expect(game.equipment.get(EquipSlot.OffHand)).toBe("bronze_shield");
    wield(game, "birch_shortbow");
    expect(game.equipment.get(EquipSlot.MainHand)).toBe("birch_shortbow");
    expect(game.equipment.isEmpty(EquipSlot.OffHand)).toBe(true);
    expect(game.bank.count("bronze_shield")).toBe(1);
  });

  test("arrows equip as a whole stack", () => {
    const game = newGame();
    wield(game, "bronze_arrows", 50);
    expect(game.equipment.getStack(EquipSlot.Ammo).count).toBe(50);
    wield(game, "bronze_arrows", 25);
    expect(game.equipment.getStack(EquipSlot.Ammo).count).toBe(75);
  });

  test("heavy armour removes DEX from AC and hinders spells", () => {
    const game = new EmberfallGame(content, 4);
    game.newGame();
    for (let i = 0; i < 5; i++) game.increaseAbility(Ability.Dexterity);
    game.confirmAbilities();
    game.character.addXp(XpTable.xpForLevel(3));
    game.increaseAbility(Ability.Dexterity);
    game.confirmAbilities();
    expect(game.mod(Ability.Dexterity)).toBe(2);
    const ac = game.armorClass;
    const spell = game.toHit(CombatStyle.Magic);
    wield(game, "bronze_breastplate");
    expect(game.heaviestArmour).toBe(ArmourWeight.Heavy);
    expect(game.armorClass).toBe(ac - 2);
    expect(game.toHit(CombatStyle.Magic)).toBe(spell - 1);
  });

  test("robes and leathers equip and count as their armour types", () => {
    const game = newGame();
    const magic = game.damageBonus(CombatStyle.Magic);
    const archery = game.damageBonus(CombatStyle.Ranged);
    wield(game, "linen_robe_top");
    wield(game, "rough_leather_vambraces");
    wield(game, "rough_leather_coif");
    wield(game, "linen_gloves");
    expect(game.damageBonus(CombatStyle.Magic)).toBeGreaterThanOrEqual(magic);
    expect(game.damageBonus(CombatStyle.Ranged)).toBeGreaterThanOrEqual(archery);
    expect(game.heaviestArmour).toBe(ArmourWeight.Medium);
  });

  test("robes and leathers also need Defense", () => {
    const game = newGame();
    const hood = content.items.get("jade_hood")!;
    expect(hood.requiredSkill).toBe(SkillId.Magic);
    expect(hood.requiredDefenseLevel).toBe(20);
    game.skills.addXp(SkillId.Magic, XpTable.xpForLevel(20));
    expect(game.requirementProblem(hood)).toContain("Defense");
    game.skills.addXp(SkillId.Defense, XpTable.xpForLevel(20));
    expect(game.requirementProblem(hood)).toBeNull();
  });
});

describe("saves and migrations", () => {
  test("save and load round trip", () => {
    const game = newGame();
    game.startActivity("mine_copper");
    game.tick(120);
    const loaded = roundTrip(game);
    expect(loaded.skills.getXp(SkillId.Mining)).toBe(game.skills.getXp(SkillId.Mining));
    expect(box(loaded, SkillId.Mining).count("copper_ore")).toBe(box(game, SkillId.Mining).count("copper_ore"));
    expect(loaded.currentActivity?.id).toBe("mine_copper");
    expect(loaded.character.creationComplete).toBe(true);
  });

  test("save and load keeps the economy", () => {
    const game = newGame();
    game.gold = 2000;
    box(game, SkillId.Fishing).tier = 3;
    expect(game.hireWorker("ashfield", SkillId.Woodcutting)).toBe(true);
    expect(game.takeFeat("tough")).toBe(true);
    const loaded = roundTrip(game);
    expect(loaded.gold).toBeCloseTo(game.gold, 3);
    expect(loaded.getContainer(SkillId.Fishing)!.tier).toBe(3);
    expect(loaded.getWorker("ashfield", SkillId.Woodcutting)!.hired).toBe(true);
    expect(loaded.feats.hasFeat("tough")).toBe(true);
    expect(loaded.featPicksLeft).toBe(0);
  });

  test("an old save reopens point-buy for the new abilities", () => {
    const game = new EmberfallGame(content, 1);
    game.load({ version: 2, creationComplete: true, characterName: "Old", baseScores: [8, 15, 12, 14, 14, 8], bank: [{ itemId: "bronze_pickaxe", count: 1 }] });
    // The old six scores already cost more than today's 6-point budget, so they keep them and get the old 18 extra points.
    expect(game.character.creationComplete).toBe(true);
    expect(game.character.baseScore(Ability.Dexterity)).toBe(15);
    expect(game.character.baseScore(Ability.Luck)).toBe(8);
    expect(game.character.unspentPoints).toBe(18);
    expect(game.loadNotice).not.toBeNull();
    expect(game.toolbelt.get(ToolType.Pickaxe)).toBe("bronze_pickaxe");
  });

  test("old item ids migrate to Emberfall names", () => {
    expect(migrateItemId("mithril_bar")).toBe("moonsilver_ingot");
    expect(migrateItemId("rune_platebody")).toBe("emberheart_breastplate");
    expect(migrateItemId("steel_full_helm")).toBe("cindersteel_helm");
    expect(migrateItemId("bronze_bar")).toBe("bronze_ingot");
    expect(migrateItemId("logs")).toBe("birch_logs");
    expect(migrateItemId("ruby_amulet")).toBe("garnet_amulet");
    expect(migrateItemId("iron_pickaxe")).toBe("iron_pickaxe");
    for (const id of Object.values(legacyItemIds())) expect(content.items.contains(id)).toBe(true);

    const game = new EmberfallGame(content, 1);
    game.load({
      version: 3, creationComplete: true, baseScores: new Array(10).fill(10),
      backpack: [{ itemId: "bronze_bar", count: 1 }],
      bank: [{ itemId: "cooked_shrimp", count: 4 }, { itemId: "mithril_ore", count: 2 }],
      toolbelt: [null, "bronze_pickaxe", "bronze_hatchet", "small_net"],
    });
    expect(game.bank.count("bronze_ingot")).toBe(1);
    expect(game.bank.count("cooked_minnow")).toBe(4);
    expect(game.bank.count("moonsilver_ore")).toBe(2);
  });

  test("a save from the skill-tree era drops the tree and offers feats", () => {
    const save = newGame().toSave() as ReturnType<EmberfallGame["toSave"]> & { passiveNodes?: string[]; skillPoints?: number };
    save.version = 6;
    save.passiveNodes = ["warrior_1", "warrior_2"];
    save.skillPoints = 12;
    delete save.feats;
    delete save.region;
    save.characterXp = XpTable.xpForLevel(12);
    save.activityId = "mine_coal";
    save.skillXp = new Array(13).fill(0);
    save.skillXp[SkillId.Mining] = XpTable.xpForLevel(30);
    const loaded = new EmberfallGame(content, 3);
    loaded.load(JSON.parse(JSON.stringify(save)));
    expect(loaded.feats.count).toBe(0);
    expect(loaded.featPicksLeft).toBe(1 + 2);
    expect(loaded.loadNotice).toContain("feats");
    // They were mining coal, so they start in Cinderwood, still mining.
    expect(loaded.region.id).toBe("cinderwood");
    expect(loaded.currentActivity?.id).toBe("mine_coal");
  });

  test("an old save splits Melee into Attack and Strength", () => {
    const save = newGame().toSave();
    save.version = 5;
    save.skillXp = new Array(11).fill(0);
    save.skillXp[7] = XpTable.xpForLevel(20);
    save.skillXp[10] = XpTable.xpForLevel(15);
    save.skillPoints = 0;
    const loaded = new EmberfallGame(content, 7);
    loaded.load(save);
    expect(loaded.skills.level(SkillId.Attack)).toBe(20);
    expect(loaded.skills.level(SkillId.Strength)).toBe(20);
    expect(loaded.skills.level(SkillId.Vitality)).toBe(15);
  });

  test("a Unity save file (savedUtcTicks) loads", () => {
    const save = newGame().toSave();
    delete save.savedAtMs;
    save.savedUtcTicks = 621355968000000000 + 1700000000000 * 10000;
    const game = new EmberfallGame(content, 1);
    game.load(JSON.parse(JSON.stringify(save)));
    expect(game.character.creationComplete).toBe(true);
  });
});

describe("economy, containers and workers", () => {
  test("selling adds gold", () => {
    const game = newGame();
    game.bank.add("copper_ore", 10);
    const earned = game.sell(game.bank.indexOf("copper_ore"), 10);
    expect(earned).toBeGreaterThan(0);
    expect(Math.floor(game.gold)).toBe(earned);
    expect(game.bank.count("copper_ore")).toBe(0);
  });

  test("an old save's backpack moves to the bank and box tiers map onto the new ten", () => {
    const save = newGame().toSave() as ReturnType<EmberfallGame["toSave"]> & { backpack?: { itemId: string; count: number }[] };
    save.version = 7;
    save.backpack = [{ itemId: "copper_ore", count: 5 }, { itemId: "bronze_sword", count: 1 }];
    save.containers = [{ skill: SkillId.Mining, tier: 0, items: [] }, { skill: SkillId.Woodcutting, tier: 2, items: [] }, { skill: SkillId.Fishing, tier: 4, items: [] }];
    const loaded = new EmberfallGame(content, 2);
    loaded.load(JSON.parse(JSON.stringify(save)));
    expect(loaded.bank.count("copper_ore")).toBe(5);
    expect(loaded.bank.count("bronze_sword")).toBe(1);
    expect(box(loaded, SkillId.Mining).tier).toBe(1);
    expect(box(loaded, SkillId.Woodcutting).tier).toBe(4);
    expect(box(loaded, SkillId.Fishing).tier).toBe(8);
    expect(loaded.loadNotice).toContain("backpack is gone");
  });

  test("boxes upgrade through ten crafted tiers and can't be bought", () => {
    const game = newGame();
    expect("buyContainer" in game).toBe(false);
    const cart = box(game, SkillId.Mining);
    let last = game.containerCapacity(cart);
    for (let t = 2; t <= 10; t++) {
      const next = game.nextContainerTier(cart)!;
      expect(next.tier).toBe(t);
      expect(game.craftContainer(SkillId.Mining)).toBe(false);
      game.skills.addXp(SkillId.Smithing, Math.max(0, XpTable.xpForLevel(next.smithingLevel) - game.skills.getXp(SkillId.Smithing)));
      game.skills.addXp(SkillId.Woodcutting, Math.max(0, XpTable.xpForLevel(next.woodcuttingLevel) - game.skills.getXp(SkillId.Woodcutting)));
      for (const m of next.materials) {
        expect(content.items.contains(m.itemId)).toBe(true);
        game.bank.add(m.itemId, m.count);
      }
      expect(game.craftContainer(SkillId.Mining)).toBe(true);
      expect(cart.tier).toBe(t);
      expect(game.containerCapacity(cart)).toBeGreaterThan(last);
      last = game.containerCapacity(cart);
    }
    expect(game.nextContainerTier(cart)).toBeNull();
    expect(last).toBe(1000);
  });

  test("containers craft from materials", () => {
    const game = newGame();
    game.skills.addXp(SkillId.Smithing, XpTable.xpForLevel(5));
    game.skills.addXp(SkillId.Woodcutting, XpTable.xpForLevel(5));
    game.bank.add("birch_logs", 10);
    game.bank.add("bronze_ingot", 3);
    expect(game.craftContainer(SkillId.Woodcutting)).toBe(true);
    expect(game.getContainer(SkillId.Woodcutting)!.tier).toBe(2);
    expect(game.bank.count("birch_logs")).toBe(0);
  });

  test("workers gather into the bank and charge wages", () => {
    const game = newGame();
    game.gold = 1000;
    expect(game.hireWorker("ashfield", SkillId.Mining)).toBe(true);
    game.tick(600);
    expect(game.bank.count("copper_ore") + game.bank.count("tin_ore")).toBeGreaterThan(0);
    expect(game.gold).toBeLessThan(1000);
  });

  test("workers stop when gold runs out", () => {
    const game = newGame();
    game.gold = 2000;
    expect(game.hireWorker("ashfield", SkillId.Mining)).toBe(true);
    game.tick(3 * 3600);
    expect(game.gold).toBeCloseTo(0, 3);
    expect(game.getWorker("ashfield", SkillId.Mining)!.paused).toBe(true);
  });

  test("every region has workers, and later ones are faster and dearer", () => {
    const game = newGame();
    for (const r of content.regions.all) if (r.activities.length) expect(game.workers.filter(w => w.regionId === r.id).length).toBeGreaterThanOrEqual(3);
    const ash = game.getWorker("ashfield", SkillId.Mining)!, ember = game.getWorker("emberdeep", SkillId.Mining)!;
    expect(game.workerWagePerHour(ember)).toBeGreaterThan(game.workerWagePerHour(ash) * 10);
    const coal = content.activities.get("mine_coal")!;
    expect(game.workerCycleSeconds(ember, coal)).toBeLessThan(game.workerCycleSeconds(ash, coal));
    game.gold = 100000;
    expect(game.hireProblem(ember)).toContain("character level");
    expect(game.workerProblem(ash, content.activities.get("mine_coal"))).toContain("region");
  });

});

describe("feats and abilities", () => {
  test("you get a feat at creation and every 5 character levels", () => {
    const game = newGame();
    expect(game.featPicksLeft).toBe(1);
    expect(game.nextFeatLevel).toBe(5);
    expect(game.takeFeat("tough")).toBe(true);
    expect(game.featPicksLeft).toBe(0);
    expect(game.takeFeat("alert")).toBe(false);
    game.character.addXp(XpTable.xpForLevel(10) - game.character.xp);
    expect(game.featPicksLeft).toBe(2);
  });

  test("feats check their prerequisites", () => {
    const game = newGame();
    expect(game.featProblem("great_weapon_master")).toContain("STR 13");
    expect(game.featProblem("reckless_attack")).toContain("Rage");
    expect(game.featProblem("action_surge")).toContain("Character level 10");
    giveFeat(game, "reckless_attack");
    expect(game.feats.hasFeat("rage")).toBe(true);
    game.gold = 100000;
    expect(game.retrainFeat("rage")).toBe(false);
    expect(game.retrainFeat("reckless_attack")).toBe(true);
    expect(game.retrainFeat("rage")).toBe(true);
    expect(game.feats.count).toBe(0);
  });

  test("passive feats change stats", () => {
    const game = newGame();
    const hp = game.maxHitpoints, str = game.effectiveScore(Ability.Strength);
    giveFeat(game, "tough");
    expect(game.maxHitpoints).toBeGreaterThan(hp);
    giveFeat(game, "tavern_brawler");
    expect(game.effectiveScore(Ability.Strength)).toBe(str + 1);
  });

  test("Berserker trades HP for damage", () => {
    const game = newGame();
    game.character.addXp(XpTable.xpForLevel(40));
    for (let i = 0; i < 7; i++) game.increaseAbility(Ability.Strength);
    game.confirmAbilities();
    const hp = game.maxHitpoints;
    giveFeat(game, "berserker");
    expect(game.feats.has(PassiveStat.KsGlassCannon)).toBe(true);
    expect(game.maxHitpoints).toBeLessThan(hp * 0.9);
    expect(game.damageMultiplier).toBeGreaterThan(1.3);
  });

  test("every ability has exactly one feat and every feat is described", () => {
    for (const id of ActiveSkills.ids) {
      expect(ActiveSkills.get(id)).not.toBeNull();
      expect(content.feats.all.filter(f => f.activeSkillId === id).length).toBe(1);
    }
    expect(content.feats.all.length).toBeGreaterThan(55);
    for (const f of content.feats.all) {
      for (const id of f.prereqs.feats ?? []) expect(content.feats.get(id)).not.toBeNull();
      expect(f.mods.length > 0 || f.activeSkillId !== null).toBe(true);
    }
  });

  test("Brutal Strike fires automatically", () => {
    const game = newGame();
    wield(game, "bronze_sword");
    giveFeat(game, "brutal_strike");
    expect(game.hasActiveSkill(ActiveSkills.BrutalStrike)).toBe(true);
    const lines = collectLog(game);
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(30);
    expect(lines.some(l => l.includes("Brutal Strike"))).toBe(true);
  });

  test("Second Wind heals when low", () => {
    const game = newGame();
    giveFeat(game, "second_wind", 1);
    const lines = collectLog(game);
    game.bank.clear();
    placeAt(game, "bandit_cutthroat");
    expect(game.startCombat("bandit_cutthroat")).toBe(true);
    game.tick(300);
    expect(lines.some(l => l.includes("Second Wind"))).toBe(true);
  });

  test("melee abilities: Divine Smite, Stunning Strike, Rage and Action Surge", () => {
    const game = newGame(77);
    wield(game, "bronze_sword");
    for (const f of ["divine_smite", "stunning_strike", "rage", "action_surge"]) giveFeat(game, f);
    const lines = collectLog(game);
    placeAt(game, "bandit_cutthroat");
    game.bank.add("cooked_perch", 20);
    expect(game.startCombat("bandit_cutthroat")).toBe(true);
    game.tick(400);
    expect(lines.some(l => l.includes("smite (radiant) +"))).toBe(true);
    expect(lines.some(l => l.includes("Stunning Strike"))).toBe(true);
    expect(lines.some(l => l.startsWith("Rage!"))).toBe(true);
    expect(lines.some(l => l.startsWith("Action Surge"))).toBe(true);
  });

  test("support abilities: Bless, Hex, Shield, Misty Step and Spiritual Weapon", () => {
    const game = newGame(78);
    wield(game, "birch_staff");
    for (const f of ["bless", "hex", "shield", "misty_step", "spiritual_weapon", "healing_word"]) giveFeat(game, f);
    const lines = collectLog(game);
    placeAt(game, "ash_wolf");
    expect(game.startCombat("ash_wolf")).toBe(true);
    game.tick(300);
    expect(lines.some(l => l.startsWith("Bless!"))).toBe(true);
    expect(lines.some(l => l.includes("hex +"))).toBe(true);
    expect(lines.some(l => l.includes("spiritual weapon strikes"))).toBe(true);
    expect(lines.some(l => l.startsWith("Misty Step!"))).toBe(true);
  });

  test("a boss quest grants a bonus feat", () => {
    const game = newGame();
    const save = game.toSave();
    save.quests!.push({ id: "grimtooths_end", status: 3, baselines: [] });
    game.load(save);
    expect(game.questFeats).toBe(1);
    expect(game.featPicksLeft).toBe(2);
  });
});

describe("regions and travel", () => {
  test("every region is valid and every gathering spot is somewhere", () => {
    expect(content.regions.all.length).toBe(7);
    const regional = (s: SkillId) => [SkillId.Thieving, SkillId.Agility, SkillId.Prayer].includes(s);
    for (const r of content.regions.all) for (const id of r.activities) {
      const def = content.activities.get(id)!;
      expect(def.isGathering || regional(def.skill)).toBe(true);
    }
    for (const a of content.activities.all) if (a.isGathering) expect(content.regions.regionsFor(a.id).length).toBeGreaterThan(0);
    for (const m of content.monsters.all) expect(content.regions.byDisplayName(m.area)).not.toBeNull();
    for (const q of content.quests.all) expect(content.regions.byDisplayName(q.area)).not.toBeNull();
    for (const r of content.regions.all) expect(content.monsters.all.filter(m => m.area === r.name).length).toBeGreaterThanOrEqual(4);
  });

  test("you can only gather and fight where you are", () => {
    const game = newGame();
    expect(game.region.id).toBe("ashfield");
    game.skills.addXp(SkillId.Mining, XpTable.xpForLevel(30));
    game.toolbelt.set(ToolType.Pickaxe, "iron_pickaxe");
    expect(game.startActivity("mine_coal")).toBe(false);
    expect(game.runProblem(content.activities.get("mine_coal")!)).toContain("Cinderwood");
    expect(game.startCombat("bandit_cutthroat")).toBe(false);
    // Production works anywhere.
    game.bank.add("copper_ore", 1);
    game.bank.add("tin_ore", 1);
    expect(game.startActivity("smelt_bronze")).toBe(true);
  });

  test("regions need a character level", () => {
    const game = newGame();
    expect(game.travelTo("duskmire")).toBe(false);
    game.character.addXp(XpTable.xpForLevel(20) - game.character.xp);
    expect(game.travelTo("duskmire")).toBe(true);
  });

  test("travelling takes time, then starts what you asked for", () => {
    const game = newGame();
    game.character.addXp(XpTable.xpForLevel(10) - game.character.xp);
    game.skills.addXp(SkillId.Mining, XpTable.xpForLevel(30));
    game.toolbelt.set(ToolType.Pickaxe, "iron_pickaxe");
    expect(game.goAndStartActivity("mine_coal")).toBe(true);
    expect(game.isTraveling).toBe(true);
    expect(game.travelTarget!.id).toBe("cinderwood");
    expect(game.travelLeft).toBe(10);
    game.tick(5);
    expect(game.region.id).toBe("ashfield");
    expect(game.currentActivity).toBeNull();
    game.tick(30);
    expect(game.region.id).toBe("cinderwood");
    expect(game.currentActivity?.id).toBe("mine_coal");
    expect(box(game, SkillId.Mining).count("coal")).toBeGreaterThan(0);
  });

  test("travel to a monster, fight on arrival, and save mid-journey", () => {
    const game = newGame();
    wield(game, "bronze_sword");
    game.character.addXp(XpTable.xpForLevel(10) - game.character.xp);
    expect(game.goAndFight("bandit_cutthroat")).toBe(true);
    game.tick(4);
    const loaded = roundTrip(game, 4);
    expect(loaded.isTraveling).toBe(true);
    expect(loaded.travelLeft).toBeCloseTo(6, 6);
    game.tick(10);
    expect(game.inCombat).toBe(true);
    expect(game.combatTarget!.id).toBe("bandit_cutthroat");
    expect(roundTrip(game, 5).region.id).toBe("cinderwood");
  });
});

describe("combat", () => {
  test("melee kills rats for XP and gold", () => {
    const game = newGame();
    wield(game, "bronze_sword");
    expect(game.style).toBe(CombatStyle.Melee);
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(600);
    expect(game.killCount("field_rat")).toBeGreaterThan(0);
    expect(game.skills.getXp(SkillId.Attack)).toBeGreaterThan(0);
    expect(game.skills.getXp(SkillId.Vitality)).toBeGreaterThan(0);
    expect(game.skills.getXp(SkillId.Defense)).toBe(0);
    expect(game.gold).toBeGreaterThan(0);
    expect(game.inCombat).toBe(true);
  });

  test("archery uses up arrows", () => {
    const game = newGame();
    wield(game, "birch_shortbow");
    expect(game.startCombat("field_rat")).toBe(false);
    wield(game, "bronze_arrows", 200);
    expect(game.style).toBe(CombatStyle.Ranged);
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(120);
    expect(game.equipment.getStack(EquipSlot.Ammo).count).toBeLessThan(200);
    expect(game.skills.getXp(SkillId.Archery)).toBeGreaterThan(0);
  });

  test("magic falls back to the free cantrip", () => {
    const game = newGame();
    wield(game, "birch_staff");
    expect(game.style).toBe(CombatStyle.Magic);
    expect(game.selectSpell("starfall")).toBe(false);
    expect(game.activeSpell!.id).toBe("ember_bolt");
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(300);
    expect(game.skills.getXp(SkillId.Magic)).toBeGreaterThan(0);
    expect(game.killCount("field_rat")).toBeGreaterThan(0);
  });

  test("losing retreats without losing items", () => {
    const game = newGame();
    game.bank.clear();
    placeAt(game, "ashen_revenant");
    slayerReady(game);
    expect(game.startCombat("ashen_revenant")).toBe(true);
    game.tick(600);
    expect(game.inCombat).toBe(false);
    expect(game.playerHp).toBe(game.maxHitpoints);
  });

  test("auto-eat uses food from the bank", () => {
    const game = newGame();
    game.bank.clear();
    game.bank.add("cooked_minnow", 10);
    game.setAutoEat(0.7);
    expect(game.startCombat("ash_wolf")).toBe(true);
    game.tick(300);
    expect(game.bank.count("cooked_minnow")).toBeLessThan(10);
  });

  test("crit range widens with Perception", () => {
    const game = new EmberfallGame(content, 5);
    game.newGame();
    expect(game.critRange).toBe(1);
    for (let i = 0; i < 7; i++) game.increaseAbility(Ability.Perception);
    game.confirmAbilities();
    expect(game.critRange).toBe(2); // 13 Perception: +1
    game.character.addXp(XpTable.xpForLevel(6));
    for (let i = 0; i < 5; i++) game.increaseAbility(Ability.Perception);
    game.confirmAbilities();
    expect(game.critRange).toBe(5); // 18 Perception: +4, so crits on 16-20
  });

  test("every monster drop references real items", () => {
    expect(content.monsters.all.length).toBeGreaterThan(0);
    for (const m of content.monsters.all) for (const d of m.drops) expect(content.items.contains(d.itemId)).toBe(true);
  });

  test("save and load resumes combat", () => {
    const game = newGame();
    wield(game, "bronze_sword");
    expect(game.startCombat("field_rat")).toBe(true);
    game.setAutoEat(0.3);
    game.tick(30);
    const loaded = roundTrip(game, 2);
    expect(loaded.inCombat).toBe(true);
    expect(loaded.combatTarget!.id).toBe("field_rat");
    expect(loaded.autoEatThreshold).toBeCloseTo(0.3, 9);
    expect(loaded.killCount("field_rat")).toBe(game.killCount("field_rat"));
  });

  test("breath weapons force a saving throw", () => {
    const game = newGame();
    const lines = collectLog(game);
    game.bank.add("cooked_ember_eel", 20);
    game.setAutoEat(0.6);
    placeAt(game, "ember_sprite");
    slayerReady(game);
    expect(game.startCombat("ember_sprite")).toBe(true);
    game.tick(60);
    expect(lines.some(l => l.includes("Flare") && l.includes("DEX save"))).toBe(true);
  });

  test("Controlled stance splits XP evenly and Vitality gets a quarter", () => {
    const game = newGame();
    wield(game, "bronze_sword");
    game.setStance(CombatStyle.Melee, 3);
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(300);
    const att = game.skills.getXp(SkillId.Attack), str = game.skills.getXp(SkillId.Strength);
    const def = game.skills.getXp(SkillId.Defense), vit = game.skills.getXp(SkillId.Vitality);
    expect(att).toBeGreaterThan(0);
    expect(str).toBeCloseTo(att, 6);
    expect(def).toBeCloseTo(att, 6);
    expect(vit / (att + str + def + vit)).toBeCloseTo(0.25, 6);
  });

  test("Warded stance trains Magic and Defense", () => {
    const game = newGame();
    wield(game, "birch_staff");
    game.setStance(CombatStyle.Magic, 2);
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(300);
    expect(game.skills.getXp(SkillId.Magic)).toBeGreaterThan(0);
    expect(game.skills.getXp(SkillId.Defense)).toBeCloseTo(game.skills.getXp(SkillId.Magic), 6);
    expect(game.skills.getXp(SkillId.Attack)).toBe(0);
    expect(roundTrip(game, 6).stance(CombatStyle.Magic)).toBe(2);
  });
});

describe("quests and bosses", () => {
  test("bosses are locked until their quest is done", () => {
    const game = newGame();
    expect(game.startCombat("grimtooth")).toBe(false);
    expect(game.startCombat("cinder_wyrm")).toBe(false);
    expect(game.questState("goblin_trouble")).toBe(QuestStatus.Locked);
  });

  test("kill quests count kills after accepting, and pay out", () => {
    const game = newGame();
    wield(game, "bronze_sword");
    expect(game.questState("rats_in_the_grain")).toBe(QuestStatus.Available);
    expect(game.acceptQuest("rats_in_the_grain")).toBe(true);
    expect(game.canHandIn("rats_in_the_grain")).toBe(false);
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(900);
    expect(game.killCount("field_rat")).toBeGreaterThanOrEqual(10);
    const gold = game.gold;
    expect(game.handInQuest("rats_in_the_grain")).toBe(true);
    expect(game.questState("rats_in_the_grain")).toBe(QuestStatus.Complete);
    expect(game.gold).toBeCloseTo(gold + 60, 3);
    expect(game.questState("goblin_trouble")).toBe(QuestStatus.Available);
  });

  test("delivery quests take the items and survive saving", () => {
    const game = newGame();
    game.bank.add("linen", 10);
    expect(game.acceptQuest("threads_and_thimbles")).toBe(true);
    expect(game.handInQuest("threads_and_thimbles")).toBe(true);
    expect(game.countAnywhere("linen")).toBe(4);
    expect(game.countAnywhere("linen_gloves")).toBe(1);
    const loaded = roundTrip(game, 9);
    expect(loaded.questState("threads_and_thimbles")).toBe(QuestStatus.Complete);
    expect(loaded.questPoints).toBe(1);
  });

  test("Grimtooth unlocks after Goblin Trouble", () => {
    const game = newGame();
    const save = game.toSave();
    save.quests!.push({ id: "rats_in_the_grain", status: 3, baselines: [] }, { id: "goblin_trouble", status: 3, baselines: [] });
    game.load(save);
    expect(game.isUnlocked(content.monsters.get("grimtooth"))).toBe(true);
    expect(game.questFeats).toBe(0);
    expect(game.startCombat("grimtooth")).toBe(true);
  });

  test("every quest references real things", () => {
    for (const q of content.quests.all) {
      for (const r of q.requires) expect(content.quests.get(r)).not.toBeNull();
      for (const o of q.objectives) {
        if (o.kind === QuestObjectiveKind.Kill) expect(content.monsters.get(o.target)).not.toBeNull();
        if (o.kind === QuestObjectiveKind.Deliver) expect(content.items.contains(o.target)).toBe(true);
      }
      for (const item of q.rewardItems) expect(content.items.contains(item.itemId)).toBe(true);
    }
    for (const m of content.monsters.all) if (m.isBoss && !m.dungeon) expect(content.quests.get(m.unlockedByQuest)).not.toBeNull();
  });
});

describe("expansion: skills, failures, elites", () => {
  test("there are 24 skills and every new one has training", () => {
    expect(SkillCount).toBe(24);
    for (const s of [SkillId.Thieving, SkillId.Agility, SkillId.Hunter, SkillId.Herblore, SkillId.Firemaking, SkillId.Sigilcraft, SkillId.Prayer, SkillId.Construction, SkillId.Summoning])
      expect(content.activities.forSkill(s).length).toBeGreaterThanOrEqual(5);
    expect(content.seeds.length).toBeGreaterThan(20);
    for (const a of content.activities.all) {
      for (const x of [...a.inputs, ...a.outputs, ...a.extras]) expect(content.items.contains(x.itemId)).toBe(true);
    }
    for (const sd of content.seeds) expect(content.items.contains(sd.product)).toBe(true);
  });

  test("every monster is in the bestiary, and every normal monster has an elite", async () => {
    const { Bestiary } = await import("../src/core/bestiary");
    for (const m of content.monsters.all) expect(Bestiary[m.eliteOf ?? m.id]).toBeTruthy();
    const normal = content.monsters.all.filter(m => !m.isBoss && !m.eliteOf);
    expect(normal.length).toBeGreaterThanOrEqual(40);
    for (const m of normal) {
      const e = content.monsters.get(m.eliteId)!;
      expect(e.eliteOf).toBe(m.id);
      expect(e.hitpoints).toBeGreaterThan(m.hitpoints * 2);
      expect(e.abilities.length).toBe(m.abilities.length + 1);
    }
    expect(content.monsters.all.filter(m => m.isBoss && !m.dungeon).length).toBe(13);
  });

  test("failure chances fall as you level, to nothing", () => {
    const game = newGame();
    const cook = content.activities.get("cook_minnow")!;
    const at1 = game.failChance(cook);
    expect(at1).toBeGreaterThan(0.3);
    game.skills.addXp(SkillId.Cooking, XpTable.xpForLevel(20));
    expect(game.failChance(cook)).toBeLessThan(at1);
    game.skills.addXp(SkillId.Cooking, XpTable.xpForLevel(40));
    expect(game.failChance(cook)).toBe(0);
  });

  test("burnt food ruins the fish; fires that won't light keep the log", () => {
    const game = newGame(3);
    game.bank.add("raw_minnow", 200);
    expect(game.startActivity("cook_minnow")).toBe(true);
    game.tick(60 * 10);
    const cooked = game.bank.count("cooked_minnow") - 10;
    expect(game.sessionFails).toBeGreaterThan(0);
    // Mastery sometimes keeps the fish, so a few cooks can cost nothing.
    expect(cooked + game.sessionFails).toBeGreaterThanOrEqual(200 - game.bank.count("raw_minnow"));

    game.bank.add("birch_logs", 100);
    expect(game.startActivity("burn_birch_logs")).toBe(true);
    game.tick(60);
    expect(game.sessionFails).toBeGreaterThan(0);
    expect(100 - game.bank.count("birch_logs")).toBeLessThanOrEqual(game.sessionAttempts - game.sessionFails);
    expect(game.bonfireLeft).toBeGreaterThan(0);
  });

  test("thieving pays gold, and getting caught stuns and hurts", () => {
    const game = newGame(9);
    game.bank.clear();
    expect(game.startActivity("thieve_farmer")).toBe(true);
    game.tick(600);
    expect(game.gold).toBeGreaterThan(0);
    expect(game.sessionFails).toBeGreaterThan(0);
    expect(game.skills.getXp(SkillId.Thieving)).toBeGreaterThan(0);
  });

  test("agility makes skilling faster", () => {
    const game = newGame();
    const before = game.skillSpeed(SkillId.Mining);
    game.skills.addXp(SkillId.Agility, XpTable.xpForLevel(99));
    expect(game.skillSpeed(SkillId.Mining)).toBeCloseTo(before + 0.0015 * 98, 6);
    expect(game.startActivity("agility_ashfield")).toBe(true);
  });

  test("hunter catches go in the trapper's sack", () => {
    const game = newGame();
    expect(game.startActivity("hunt_rabbits")).toBe(true);
    game.tick(120);
    expect(box(game, SkillId.Hunter).count("raw_rabbit")).toBeGreaterThan(0);
    expect(game.bank.count("raw_rabbit")).toBe(0);
  });

  test("farming: plant, grow in real time, harvest, auto-replant", () => {
    const game = newGame(4);
    game.gold = 100;
    expect(game.buySeeds("potato_seed", 3)).toBe(true);
    expect(game.plantProblem(2, "potato_seed")).toContain("opens at Farming");
    expect(game.patches.filter(p => game.isPatchUnlocked(p)).length).toBe(2);
    expect(game.plant(0, "potato_seed")).toBe(true);
    expect(game.bank.count("potato_seed")).toBe(2);
    expect(game.isPatchReady(game.patches[0])).toBe(false);
    game.tick(10 * 60);
    // It harvested itself and replanted.
    expect(game.patches[0].seedId).toBe("potato_seed");
    expect(game.bank.count("potato_seed")).toBe(1);
    expect(game.skills.getXp(SkillId.Farming)).toBeGreaterThan(8);
    const loaded = roundTrip(game, 8);
    expect(loaded.patches[0].seedId).toBe("potato_seed");
    expect(loaded.patches[0].growLeft).toBeCloseTo(game.patches[0].growLeft, 6);
  });

  test("potions: brew, drink, and their effects run out", () => {
    const game = newGame();
    game.bank.add("mossleaf", 5);
    game.bank.add("vial", 5);
    game.skills.addXp(SkillId.Herblore, XpTable.xpForLevel(40));
    expect(game.startActivity("brew_tonic_accuracy")).toBe(true);
    game.tick(60);
    expect(game.bank.count("tonic_accuracy")).toBeGreaterThan(0);
    const hit = game.toHit(CombatStyle.Melee);
    expect(game.drinkPotion("tonic_accuracy")).toBe(true);
    expect(game.toHit(CombatStyle.Melee)).toBe(hit + 1);
    game.stopActivity(null);
    game.tick(301);
    expect(game.toHit(CombatStyle.Melee)).toBe(hit);
  });

  test("spells use sigils, fall back to your best cantrip, and stop when there are none", () => {
    const game = newGame();
    wield(game, "birch_staff");
    game.skills.addXp(SkillId.Magic, XpTable.xpForLevel(22));
    expect(game.selectSpell("frost_lance")).toBe(true);
    expect(game.activeSpell!.id).toBe("shocking_grasp"); // no frost sigils: the best cantrip you know
    game.bank.add("frost_sigil", 3);
    expect(game.activeSpell!.id).toBe("frost_lance");
    // New characters start with arcane sigils for Ember Bolt.
    expect(game.bank.count("arcane_sigil")).toBe(200);
    // A brand-new mage with no sigils at all has nothing to cast.
    const fresh = newGame(7);
    wield(fresh, "birch_staff");
    fresh.bank.remove("arcane_sigil", fresh.bank.count("arcane_sigil") - 5);
    expect(fresh.startCombat("field_rat")).toBe(true);
    fresh.tick(600);
    expect(fresh.bank.count("arcane_sigil")).toBe(0);
    expect(fresh.inCombat).toBe(false);
    expect(fresh.activeSpell).toBeNull();
    expect(fresh.startCombat("field_rat")).toBe(false);
  });

  test("quivers and sigil mantles save ammo; the mastery cloaks save more", () => {
    const quiver = content.items.get("drakescale_quiver")!;
    expect(quiver.slot).toBe(EquipSlot.Cape);
    expect(quiver.ammoSave).toBe(0.5);
    expect(content.items.get("cape_magic")!.ammoSave).toBe(0.6);
    expect(content.activities.get("weave_arcane_mantle")!.skill).toBe(SkillId.Sigilcraft);
    expect(content.activities.get("fletch_hide_quiver")!.group).toBe("Quivers");

    const shoot = (cape: string | null) => {
      const game = newGame(7);
      game.skills.addXp(SkillId.Archery, XpTable.xpForLevel(99));
      game.skills.addXp(SkillId.Vitality, XpTable.xpForLevel(60));
      game.bank.add("cooked_perch", 200);
      wield(game, "birch_shortbow");
      wield(game, "bronze_arrows", 1000);
      if (cape) wield(game, cape);
      expect(game.startCombat("field_rat")).toBe(true);
      game.tick(600);
      return { used: 1000 - game.equipment.getStack(EquipSlot.Ammo).count, saved: game.ammoSaved };
    };
    const plain = shoot(null);
    expect(plain.saved).toBe(0);
    const caped = shoot("cape_archery");
    expect(caped.saved / (caped.saved + caped.used)).toBeGreaterThan(0.5);
    expect(caped.saved / (caped.saved + caped.used)).toBeLessThan(0.7);
  });

  test("prayer: bones drop, bury for XP, and blessings drain points in combat", () => {
    const game = newGame();
    wield(game, "bronze_sword");
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(120);
    expect(game.lootBag.get("bones") ?? 0).toBeGreaterThan(0); // in the loot bag until you leave
    game.stopCombat(null);
    expect(game.bank.count("bones")).toBeGreaterThan(0);
    expect(game.startActivity("bury_bones")).toBe(true);
    game.tick(30);
    expect(game.skills.getXp(SkillId.Prayer)).toBeGreaterThan(0);
    const ac = game.armorClass;
    expect(game.toggleBlessing("thick_skin")).toBe(true);
    expect(game.armorClass).toBe(ac + 1);
    expect(game.toggleBlessing("avatar_of_light")).toBe(false);
    const points = game.prayerPoints;
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(20);
    expect(game.prayerPoints).toBeLessThan(points);
  });

  test("elites spawn at random, count as their monster, and can be hunted after 50 kills", () => {
    const game = newGame(21);
    wield(game, "bronze_sword");
    game.skills.addXp(SkillId.Attack, XpTable.xpForLevel(30));
    game.skills.addXp(SkillId.Strength, XpTable.xpForLevel(30));
    game.skills.addXp(SkillId.Vitality, XpTable.xpForLevel(30));
    game.bank.add("cooked_perch", 100);
    expect(game.startCombat("elite_field_rat")).toBe(false);
    const lines = collectLog(game);
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(3 * 3600);
    expect(lines.some(l => l.includes("elite field rat appears"))).toBe(true);
    expect(game.killCount("elite_field_rat")).toBeGreaterThan(0);
    expect(game.killCount("field_rat")).toBeGreaterThanOrEqual(50);
    game.stopCombat(null);
    expect(game.startCombat("elite_field_rat")).toBe(true);
    expect(game.combatTarget!.id).toBe("elite_field_rat");
  });
});

describe("bank, limits, guilds, recipes, challenges", () => {
  test("the bank has 100 slots, stacks cap at 1,000 and spill, and space can be bought", () => {
    const game = newGame();
    game.bank.clear();
    expect(game.bank.capacity).toBe(100);
    expect(game.bank.add("copper_ore", 2500)).toBe(true);
    expect(game.bank.usedSlots).toBe(3);
    expect(game.bank.count("copper_ore")).toBe(2500);
    expect(game.bank.get(0).count).toBe(1000);
    expect(game.bank.remove("copper_ore", 600)).toBe(600);
    expect(game.bank.usedSlots).toBe(2);
    expect(game.bank.spaceFor("tin_ore")).toBe(98 * 1000);
    expect(game.bank.add("tin_ore", 98 * 1000 + 1)).toBe(false);
    game.gold = 300;
    expect(game.buyBankSpace()).toBe(true);
    expect(game.bank.capacity).toBe(110);
    expect(game.bankSpaceCost).toBeGreaterThan(250);
  });

  test("an old save with huge stacks keeps everything", () => {
    const save = newGame().toSave();
    save.version = 9;
    delete save.bankSlots;
    save.bank = Array.from({ length: 150 }, (_, i) => ({ itemId: i % 2 ? "copper_ore" : "tin_ore", count: 10 }));
    save.bank.push({ itemId: "coal", count: 5500 });
    const loaded = new EmberfallGame(content, 2);
    loaded.load(JSON.parse(JSON.stringify(save)));
    expect(loaded.bank.count("coal")).toBe(5500);
    expect(loaded.bank.count("copper_ore")).toBe(750);
    expect(loaded.bank.capacity).toBeGreaterThanOrEqual(100);
  });

  test("gathering stops at the limit and refills over 20 minutes", () => {
    const game = newGame(5);
    box(game, SkillId.Mining).tier = 10;
    const limit = game.gatherLimit(SkillId.Mining);
    expect(limit).toBe(603); // 10 minutes + 3 seconds per level, in seconds
    expect(game.startActivity("mine_copper")).toBe(true);
    game.tick(3600);
    expect(game.poolLeft(SkillId.Mining)).toBeLessThanOrEqual(0);
    expect(game.gatheringPaused).toBe(true);
    expect(game.pauseReason).toContain("gathered all you can");
    const mined = box(game, SkillId.Mining).total;
    const nowLimit = game.gatherLimit(SkillId.Mining);
    const cycle = game.cycleSeconds(content.activities.get("mine_copper")!);
    game.tick(200);
    expect(box(game, SkillId.Mining).total).toBeGreaterThan(mined);
    // A sixth of the 20-minute window refills a sixth of the gathering time (double hauls can add a little more).
    expect(box(game, SkillId.Mining).total - mined).toBeLessThanOrEqual(Math.ceil(nowLimit / 6 / cycle) * 1.5 + 1);
  });

  test("guilds need levels (and sometimes quests), and give a bigger limit and more XP", () => {
    const game = newGame();
    game.character.addXp(XpTable.xpForLevel(10));
    const guild = content.guilds.find(g => g.id === "miners_guild")!;
    expect(game.guildProblem(guild)).toContain("Mining 40");
    game.skills.addXp(SkillId.Mining, XpTable.xpForLevel(40));
    expect(game.guildProblem(guild)).toBeNull();
    expect(game.enterGuild("miners_guild")).toBe(true);
    expect(game.isTraveling).toBe(true);
    game.tick(15);
    expect(game.guild?.id).toBe("miners_guild");
    expect(game.gatherLimit(SkillId.Mining)).toBe(1.5 * (600 + 3 * 40));
    // Every mining spot works in the guild, even ones from other regions.
    expect(game.availableHere(content.activities.get("mine_copper")!)).toBe(true);
    expect(roundTrip(game, 3).guild?.id).toBe("miners_guild");
    game.travelTo("ashfield");
    expect(game.guild).toBeNull();
    const deep = content.guilds.find(g => g.id === "deep_mine")!;
    game.skills.addXp(SkillId.Mining, XpTable.xpForLevel(80));
    expect(game.guildProblem(deep)).toContain("Deep Veins");
  });

  test("production recipes are sorted into tabs", () => {
    const smithing = content.activities.forSkill(SkillId.Smithing);
    expect(new Set(smithing.map(a => a.group))).toEqual(new Set(["Smelting", "Fishing tools", "Nails", ...["Bronze", "Iron", "Cindersteel", "Moonsilver", "Starmetal", "Emberheart"].map(m => m + " equipment")]));
    expect(content.activities.get("smith_bronze_sword")!.group).toBe("Bronze equipment");
    for (const skill of [SkillId.Fletching, SkillId.Crafting, SkillId.Cooking, SkillId.Herblore, SkillId.Prayer, SkillId.Construction])
      for (const a of content.activities.forSkill(skill)) expect(a.group).not.toBe("");
  });

  test("farm patches unlock with level and are named by type", () => {
    const game = newGame();
    const open = () => game.patches.filter(p => game.isPatchUnlocked(p)).map(p => p.type);
    expect(open().length).toBe(2);
    game.skills.addXp(SkillId.Farming, XpTable.xpForLevel(25));
    expect(open().length).toBe(8);
    game.skills.addXp(SkillId.Farming, XpTable.xpForLevel(70));
    expect(open().length).toBe(game.patches.length);
    const seed = content.seeds.find(x => x.id === "strawberry_seed")!;
    expect(seed.type).not.toBe(content.seeds.find(x => x.id === "potato_seed")!.type);
  });

  test("challenges complete, pay out once, and survive saving", () => {
    const game = newGame();
    expect(content.challenges.length).toBeGreaterThan(150);
    expect(new Set(content.challenges.map(c => c.id)).size).toBe(content.challenges.length);
    expect(game.claimChallenge("level_mining_10")).toBe(false);
    game.skills.addXp(SkillId.Mining, XpTable.xpForLevel(10));
    expect(game.challengesReady).toBeGreaterThan(0);
    const gold = game.gold;
    expect(game.claimChallenge("level_mining_10")).toBe(true);
    expect(game.gold).toBe(gold + 50);
    expect(game.claimChallenge("level_mining_10")).toBe(false);
    expect(roundTrip(game, 3).claimedChallenges.has("level_mining_10")).toBe(true);

    wield(game, "bronze_sword");
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(1200);
    const progress = game.challengeProgressAll();
    expect(progress.get("kills_100")).toBeGreaterThan(0);
  });

  test("the new quests are all valid", () => {
    expect(content.quests.all.length).toBeGreaterThanOrEqual(30);
    for (const q of content.quests.all) expect(content.regions.byDisplayName(q.area)).not.toBeNull();
  });
});

describe("jewellery, imbuing and prayer devotion", () => {
  test("farming has no gathering limit", () => {
    const game = newGame();
    expect(game.hasGatherLimit(SkillId.Farming)).toBe(false);
    expect(game.hasGatherLimit(SkillId.Mining)).toBe(true);
  });

  test("there are charms and moonsilver and emberheart settings, in their own recipe tabs", () => {
    for (const id of ["gold_charm", "lapis_charm", "moonsilver_ring", "moonsilver_garnet_amulet", "emberheart_sunstone_ring", "emberheart_opal_charm"])
      expect(content.items.get(id)).toBeTruthy();
    expect(content.activities.get("craft_moonsilver_garnet_amulet")!.group).toBe("Moonsilver jewellery");
    expect(content.activities.get("craft_lapis_charm")!.group).toBe("Gold jewellery");
    expect(content.items.get("emberheart_sunstone_ring")!.bonus(Ability.Strength)).toBe(4);
  });

  test("imbuing rolls a random effect, re-rolls to a different one, and the effect works when worn", () => {
    const game = newGame(3);
    game.gold = 100000;
    game.bank.add("garnet_ring", 1);
    const cost = game.imbueCostFor("garnet_ring")!;
    expect(cost.sigil).toBe("frost_sigil");
    game.bank.add("frost_sigil", 500);
    expect(game.imbueProblem("garnet_ring")).toContain("Sigilcraft");
    game.skills.addXp(SkillId.Sigilcraft, XpTable.xpForLevel(40));
    expect(game.imbueProblem("garnet_ring")).toBeNull();
    const first = game.imbue("garnet_ring")!;
    expect(first).toContain("garnet_ring__");
    expect(game.bank.count("garnet_ring")).toBe(0);
    expect(game.bank.count(first)).toBe(1);
    expect(game.bank.count("frost_sigil")).toBe(500 - cost.sigils);
    const second = game.imbue(first)!;
    expect(second).not.toBe(first);
    expect(game.def(second)!.imbueOf).toBe("garnet_ring");

    const swift = "garnet_ring__swift";
    game.character.addXp(XpTable.xpForLevel(40));
    game.bank.add(swift, 1);
    const before = game.passive(PassiveStat.AttackSpeed);
    expect(game.equipItem(swift)).toBe(true);
    expect(game.passive(PassiveStat.AttackSpeed)).toBeCloseTo(before + 0.05, 5);
    expect(game.unequip(EquipSlot.Ring)).toBe(true);
    expect(game.passive(PassiveStat.AttackSpeed)).toBeCloseTo(before, 5);
  });

  test("blessing slots grow with Prayer", () => {
    const game = newGame();
    expect(game.blessingSlots).toBe(1);
    expect(game.toggleBlessing("thick_skin")).toBe(true);
    game.skills.addXp(SkillId.Prayer, XpTable.xpForLevel(10));
    expect(game.toggleBlessing("steady_hands")).toBe(false);
    game.skills.addXp(SkillId.Prayer, XpTable.xpForLevel(40));
    expect(game.blessingSlots).toBe(3);
    expect(game.toggleBlessing("steady_hands")).toBe(true);
  });

  test("skilling blessings drain only while skilling, and bones are offered automatically", () => {
    const game = newGame();
    game.skills.addXp(SkillId.Prayer, XpTable.xpForLevel(20));
    expect(game.toggleBlessing("earthly_bounty")).toBe(true);
    game.prayerPoints = game.maxPrayer;
    const full = game.prayerPoints;
    game.tick(120);
    expect(game.prayerPoints).toBe(full);
    game.bank.add("bones", 50);
    const xp = game.skills.getXp(SkillId.Prayer);
    game.bank.add("birch_logs", 1000);
    expect(game.startActivity("fletch_shafts")).toBe(true);
    game.tick(1800);
    expect(game.bank.count("bones")).toBeLessThan(50);
    expect(game.bonesOffered).toBeGreaterThan(0);
    expect(game.skills.getXp(SkillId.Prayer)).toBeGreaterThan(xp);
    expect(game.prayerPoints).toBeGreaterThan(0);
  });
});

describe("construction and the house", () => {
  const give = (game: EmberfallGame, items: [string, number][]) => items.forEach(([id, n]) => game.bank.add(id, n));

  test("construction materials come from several skills", () => {
    expect(content.activities.get("smith_bronze_nails")!.group).toBe("Nails");
    expect(content.activities.get("craft_fired_brick")!.group).toBe("Building materials");
    expect(content.activities.get("mine_limestone")!.skill).toBe(SkillId.Mining);
    expect(content.activities.get("build_wooden_frame")!.inputs.map(i => i.itemId)).toEqual(["plank", "bronze_nails"]);
    expect(content.activities.get("saw_plank")!.group).toBe("Sawmill");
  });

  test("buy a shack, upgrade it, build rooms up to the slot limit", () => {
    const game = newGame();
    expect(game.hasHouse).toBe(false);
    expect(game.roomProblem("parlour")).toContain("Buy a house");
    expect(game.upgradeHouse()).toBe(false);
    game.gold = 1000;
    expect(game.upgradeHouse()).toBe(true);
    expect(game.houseTierDef!.name).toBe("Rundown shack");
    expect(game.roomSlots).toBe(2);
    game.gold = 100000;
    give(game, [["wooden_frame", 50], ["brick_wall", 20]]);
    expect(game.buildRoom("parlour")).toBe(true);
    expect(game.buildRoom("parlour")).toBe(false);
    expect(game.roomProblem("kitchen")).toContain("Construction 5");
    game.skills.addXp(SkillId.Construction, XpTable.xpForLevel(12));
    expect(game.buildRoom("kitchen")).toBe(true);
    expect(game.roomProblem("workshop")).toContain("No free room");
    expect(game.upgradeHouse()).toBe(true);
    expect(game.roomSlots).toBe(3);
    expect(game.buildRoom("workshop")).toBe(true);
  });

  test("builds give permanent bonuses and survive a save", () => {
    const game = newGame();
    game.gold = 1_000_000;
    game.skills.addXp(SkillId.Construction, XpTable.xpForLevel(40));
    give(game, [["wooden_frame", 50], ["brick_wall", 20], ["sturdy_frame", 20], ["cushion", 10]]);
    game.upgradeHouse();
    game.buildRoom("parlour");
    const xp = game.passive(PassiveStat.XpPct);
    expect(game.build(0, "bookshelf")).toBe(true);
    expect(game.passive(PassiveStat.XpPct)).toBeCloseTo(xp + 0.01, 5);
    expect(game.build(0, "bookshelf")).toBe(true);
    expect(game.builtTier(0, "bookshelf")).toBe(2);
    expect(game.passive(PassiveStat.XpPct)).toBeCloseTo(xp + 0.02, 5);

    const copy = new EmberfallGame(content, 1);
    copy.load(JSON.parse(JSON.stringify(game.toSave())));
    expect(copy.houseTier).toBe(0);
    expect(copy.builtTier(0, "bookshelf")).toBe(2);
    expect(copy.passive(PassiveStat.XpPct)).toBeCloseTo(xp + 0.02, 5);
  });

  test("the strongbox adds bank slots, and tearing the room down takes them away", () => {
    const game = newGame();
    game.gold = 10_000_000;
    game.skills.addXp(SkillId.Construction, XpTable.xpForLevel(99));
    give(game, [["wooden_frame", 50], ["brick_wall", 50], ["sturdy_frame", 50], ["ironwood_frame", 50], ["stone_wall", 50]]);
    game.upgradeHouse();
    expect(game.buildRoom("storeroom")).toBe(true);
    const before = game.bank.capacity;
    expect(game.build(0, "strongbox")).toBe(true);
    expect(game.bank.capacity).toBe(before + 10);
    expect(game.build(0, "strongbox")).toBe(true);
    expect(game.bank.capacity).toBe(before + 20);
    game.demolishRoom(0);
    expect(game.bank.capacity).toBe(before);
  });

  test("the altar refills prayer and strengthens blessings for a while", () => {
    const game = newGame();
    game.gold = 10_000_000;
    game.skills.addXp(SkillId.Construction, XpTable.xpForLevel(30));
    give(game, [["wooden_frame", 50], ["brick_wall", 50]]);
    game.upgradeHouse();
    expect(game.buildRoom("chapel")).toBe(true);
    expect(game.altarProblem()).toContain("altar");
    expect(game.build(0, "altar")).toBe(true);
    expect(game.altarTier).toBe(1);
    game.skills.addXp(SkillId.Prayer, XpTable.xpForLevel(20));
    game.toggleBlessing("rock_skin");
    const ac = game.armorClass;
    game.prayerPoints = 1;
    game.autoAltar = false;
    expect(game.prayAtAltar()).toBe(true);
    expect(game.prayerPoints).toBe(game.maxPrayer);
    expect(game.armorClass).toBeGreaterThanOrEqual(ac);
    expect(game.passive(PassiveStat.ArmorClass)).toBeCloseTo(2 * 1.1, 5);
    expect(game.prayAtAltar()).toBe(false);
    game.tick(20 * 60 + 1);
    expect(game.altarGraceLeft).toBe(0);
    expect(game.passive(PassiveStat.ArmorClass)).toBeCloseTo(2, 5);
    // Away from home you need a portal focus.
    game.region = content.regions.get("duskmire")!;
    expect(game.altarProblem()).toContain("Ashfield");
  });

  test("house bonuses speed skills, shorten travel and add skill XP", () => {
    const game = newGame();
    game.gold = 10_000_000;
    game.skills.addXp(SkillId.Construction, XpTable.xpForLevel(99));
    give(game, [["wooden_frame", 50], ["brick_wall", 50], ["sturdy_frame", 50], ["stone_wall", 50], ["cushion", 50]]);
    game.upgradeHouse();
    game.buildRoom("workshop");
    game.buildRoom("study");
    const smith = game.skillSpeed(SkillId.Smithing);
    game.build(0, "anvil");
    expect(game.skillSpeed(SkillId.Smithing)).toBeCloseTo(smith + 0.04, 5);
    const far = content.regions.get("emberdeep")!;
    const walk = game.travelSecondsTo(far);
    game.build(1, "map_table");
    expect(game.travelSecondsTo(far)).toBeCloseTo(walk * 0.94, 3);
  });
});

describe("unarmed combat", () => {
  test("without a weapon you strike, kick or block, training Attack, Strength or Defense", () => {
    const game = newGame(5);
    expect(game.isUnarmed).toBe(true);
    expect(game.stanceStyle).toBe(CombatStyle.None);
    expect(TrainingStances.name(CombatStyle.None, 1)).toBe("Kick");
    const ac = game.armorClass;
    const hit = game.toHit(CombatStyle.Melee);
    game.setStance(CombatStyle.None, 2);
    expect(game.armorClass).toBe(ac + 2);
    expect(game.toHit(CombatStyle.Melee)).toBe(hit - 2);
    const speed = game.playerAttackSeconds;
    game.setStance(CombatStyle.None, 1);
    expect(game.playerAttackSeconds).toBeCloseTo(speed * 1.15, 5);

    for (const [stance, skill] of [[0, SkillId.Attack], [1, SkillId.Strength], [2, SkillId.Defense]] as const) {
      const g = newGame(9);
      g.setStance(CombatStyle.None, stance);
      expect(g.startCombat("field_rat")).toBe(true);
      g.tick(300);
      for (const other of [SkillId.Attack, SkillId.Strength, SkillId.Defense])
        if (other === skill) expect(g.skills.getXp(other)).toBeGreaterThan(0);
        else expect(g.skills.getXp(other)).toBe(0);
    }

    // A weapon brings back the melee stances.
    wield(game, "bronze_sword");
    expect(game.isUnarmed).toBe(false);
    expect(game.stanceStyle).toBe(CombatStyle.Melee);
    expect(game.armorClass).toBe(ac);
  });
});

describe("trees, nests, crops, thieving and bones", () => {
  test("trees fall after a hidden number of logs, more at higher levels", () => {
    const game = newGame(4);
    const lines = collectLog(game);
    box(game, SkillId.Woodcutting).tier = 10;
    expect(game.startActivity("chop_birch")).toBe(true);
    game.tick(300);
    const falls = lines.filter(l => l.includes("tree falls")).length;
    const logs = box(game, SkillId.Woodcutting).count("birch_logs");
    expect(falls).toBeGreaterThan(0);
    expect(logs / falls).toBeLessThanOrEqual(7);
    const g99 = newGame(4);
    g99.skills.addXp(SkillId.Woodcutting, XpTable.xpForLevel(99));
    let total = 0;
    for (let i = 0; i < 200; i++) total += g99.treeLogs(1);
    expect(total / 200).toBeGreaterThan(14);
  });

  test("bird's nests hold seeds, gems or jewellery", () => {
    const game = newGame(8);
    game.bank.add("birds_nest", 200);
    expect(game.searchNests(200)).toBe(200);
    expect(game.bank.count("birds_nest")).toBe(0);
    const seeds = content.seeds.reduce((n, s) => n + game.bank.count(s.id), 0);
    const gems = ["uncut_lapis", "uncut_jade", "uncut_garnet", "uncut_opal", "uncut_sunstone"].reduce((n, id) => n + game.bank.count(id), 0);
    expect(seeds).toBeGreaterThan(100);
    expect(gems).toBeGreaterThan(5);
  });

  test("crops give more at higher Farming, and farm trees give Woodcutting XP", () => {
    const seed = content.seeds.find(s => s.id === "potato_seed")!;
    const low = newGame(2), high = newGame(2);
    high.skills.addXp(SkillId.Farming, XpTable.xpForLevel(50));
    let a = 0, b = 0;
    for (let i = 0; i < 300; i++) { a += low.harvestCount(seed); b += high.harvestCount(seed); }
    expect(b / a).toBeGreaterThan(1.8);

    const game = newGame(3);
    game.skills.addXp(SkillId.Farming, XpTable.xpForLevel(60)); // no disease
    const sapling = content.seeds.find(s => s.type === PatchType.Tree && s.level <= 20)!;
    game.bank.add(sapling.id, 1);
    const index = game.patches.findIndex(p => p.type === PatchType.Tree && game.isPatchUnlocked(p));
    expect(game.plant(index, sapling.id)).toBe(true);
    const wc = game.skills.getXp(SkillId.Woodcutting);
    game.tick(sapling.growSeconds * 2);
    if (game.patches[index].seedId) game.harvest(index);
    expect(game.skills.getXp(SkillId.Woodcutting)).toBeGreaterThan(wc);
  });

  test("thieving scrapes you even when it works, and you heal slowly while thieving", () => {
    const game = newGame(6);
    game.patches.forEach(p => (p.auto = false));
    const a = content.activities.forSkill(SkillId.Thieving)[0];
    expect(game.startActivity(a.id)).toBe(true);
    let lowest = game.playerHp;
    for (let i = 0; i < 120; i++) { game.tick(1); lowest = Math.min(lowest, game.playerHp); }
    expect(lowest).toBeLessThan(game.maxHitpoints);
  });

  test("monsters with bones always drop them, even with bad luck", () => {
    const game = newGame(9);
    wield(game, "bronze_sword");
    game.bank.add("cooked_perch", 50);
    expect(game.startCombat("field_rat")).toBe(true);
    game.tick(600);
    expect(game.bank.count("bones") + (game.lootBag.get("bones") ?? 0)).toBeGreaterThanOrEqual(game.killCount("field_rat")); // elites drop two
  });

  test("better bones need Prayer levels", () => {
    expect(content.activities.get("bury_wyrm_bones")!.level).toBe(70);
    const game = newGame();
    game.bank.add("big_bones", 5);
    expect(game.offerableBones).toEqual([]);
  });
});

describe("drop tables and boss mechanics", () => {
  test("drops are sorted into 100%, main and tertiary tables", () => {
    const wolf = content.monsters.get("ash_wolf")!;
    const always = wolf.drops.filter(d => d.table === "always").map(d => d.itemId);
    expect(always.includes("bones") && always.includes("wolf_pelt")).toBe(true);
    expect(wolf.drops.some(d => d.table === "main")).toBe(true);
    expect(wolf.drops.filter(d => d.itemId.endsWith("_seed")).every(d => d.table === "tertiary")).toBe(true);
    for (const m of content.monsters.all) expect(m.drops.some(d => d.table === "always")).toBe(true);
    const wisp = content.monsters.get("will_o_wisp")!;
    expect(wisp.drops.find(d => d.table === "always")!.itemId).toBe("ashes");
  });

  test("every higher boss has a mechanic", () => {
    for (const m of content.monsters.all.filter(x => x.isBoss && x.level >= 50)) expect(m.mechanics.length).toBeGreaterThan(0);
  });

  const bossFight = (id: string, weapon: string, setup: (g: EmberfallGame) => void = () => {}) => {
    const game = newGame(17);
    const m = content.monsters.get(id)!;
    for (const s of [SkillId.Attack, SkillId.Strength, SkillId.Defense, SkillId.Vitality, SkillId.Archery, SkillId.Magic, SkillId.Prayer, SkillId.Herblore])
      game.skills.addXp(s, XpTable.xpForLevel(Math.min(99, m.level + 5)));
    game.character.addXp(XpTable.xpForLevel(m.level));
    // A prepared character: level-up points spent and a full set of armour.
    for (let i = 0; game.character.availablePoints > 0 && i < 300; i++) game.increaseAbility([Ability.Strength, Ability.Constitution, Ability.Dexterity][i % 3]);
    game.confirmAbilities();
    for (const part of ["helm", "breastplate", "greaves", "boots", "gauntlets"]) {
      const id = ["emberheart", "starmetal", "moonsilver", "cindersteel"].map(x => `${x}_${part}`).find(x => {
        game.bank.add(x, 1);
        return game.equipItem(x);
      });
      expect(id).toBeTruthy();
    }
    wield(game, weapon);
    game.bank.add("cooked_ember_eel", 3000);
    game.setAutoEat(0.5);
    slayerReady(game);
    setup(game);
    for (const q of content.quests.all) (game as unknown as { quests: Map<string, { status: number; progress: number[] }> }).quests.set(q.id, { status: 3, progress: [] });
    game.region = game.monsterRegion(m)!;
    const lines = collectLog(game);
    expect(game.startCombat(id)).toBe(true);
    for (let t = 0; t < 1800; t += 10) { game.tick(10); if (!game.inCombat) game.startCombat(id); }
    return { kills: game.killCount(id), food: 3000 - game.bank.count("cooked_ember_eel"), lines };
  };

  test("Vyrnax flies out of melee reach; a bow keeps hitting", () => {
    const melee = bossFight("vyrnax", "starmetal_sword");
    expect(melee.lines.some(l => l.includes("out of reach"))).toBe(true);
    const bow = bossFight("vyrnax", "duskwood_shortbow", g => { g.bank.add("starmetal_arrows", 1000); g.equipItem("starmetal_arrows"); });
    expect(bow.lines.some(l => l.includes("out of reach"))).toBe(false);
    expect(bow.lines.some(l => l.includes("Lightning dive"))).toBe(true);
  });

  test("antifire and Ward against Flame cut the Cinder Wyrm's dragonfire", () => {
    const plain = bossFight("cinder_wyrm", "emberheart_sword");
    const warded = bossFight("cinder_wyrm", "emberheart_sword", g => {
      g.bank.add("antifire_draught", 50);
      g.setAutoPotion("antifire_draught", true);
      g.bank.add("ancient_bones", 500);
      g.toggleBlessing("fire_ward");
    });
    expect(plain.lines.some(l => l.startsWith("Dragonfire!"))).toBe(true);
    expect(warded.food).toBeLessThan(plain.food);
  });

  test("Skarn raises stone guards, and Gloam's curse is burned away by blessings", () => {
    const skarn = bossFight("skarn", "starmetal_sword");
    expect(skarn.lines.some(l => l.includes("raises a guard"))).toBe(true);
    const cursed = bossFight("old_mother_gloam", "moonsilver_sword");
    expect(cursed.lines.some(l => l.includes("Your Armor Class drops"))).toBe(true);
    const blessed = bossFight("old_mother_gloam", "moonsilver_sword", g => { g.bank.add("giant_bones", 500); g.toggleBlessing("thick_skin"); });
    expect(blessed.lines.some(l => l.includes("burn it away"))).toBe(true);
  });
});

describe("damage over time", () => {
  test("bleeding stacks to 5, poison keeps the stronger dose, and both tick", async () => {
    const { addDot, makeDot, tickDots, DotKind } = await import("../src/core/dots");
    const list: ReturnType<typeof makeDot>[] = [];
    for (let i = 0; i < 4; i++) addDot(list, makeDot(DotKind.Bleed, "x", 1, 4, 0, 10, 2));
    expect(list[0].stacks).toBe(5);
    addDot(list, makeDot(DotKind.Poison, "weak", 1, 4, 0, 10));
    addDot(list, makeDot(DotKind.Poison, "strong", 3, 6, 0, 10));
    expect(list.find(d => d.kind === DotKind.Poison)!.name).toBe("strong");
    let hits = 0;
    tickDots(list, 10, new Rng(1), () => hits++);
    expect(hits).toBe(10);
    expect(list.length).toBe(0);
  });

  test("Rend makes the target bleed, and fire spells can set it burning", () => {
    const game = newGame(12);
    game.skills.addXp(SkillId.Attack, XpTable.xpForLevel(40));
    game.skills.addXp(SkillId.Strength, XpTable.xpForLevel(40));
    wield(game, "iron_sword");
    game.bank.add("cooked_perch", 100);
    const lines = collectLog(game);
    expect(game.startCombat("goblin_skulker")).toBe(true);
    expect(game.inflictDot(DotKind.Bleed, "Rend", 1, 6, 0, 10, 2, CombatStyle.Melee)).toBe(true);
    expect(game.monsterDotStatus[0]).toContain("Bleeding x2");
    game.tick(30);
    expect(lines.some(l => l.startsWith("Bleeding (Rend)"))).toBe(true);
    expect(content.feats.get("rend")!.activeSkillId).toBe("rend");
    expect(content.feats.get("immolate")!.activeSkillId).toBe("immolate");
  });

  test("creatures make you bleed and burn, and antifire cuts burning", () => {
    const wyrm = content.monsters.get("cinder_wyrm")!;
    expect(wyrm.abilities.some(a => a.dot === DotKind.Burn)).toBe(true);
    expect(content.monsters.get("frost_wolf")!.abilities.some(a => a.dot === DotKind.Frostbite)).toBe(true);
    expect(content.monsters.get("cinder_bear")!.abilities.some(a => a.dot === DotKind.Bleed)).toBe(true);

    const game = newGame(13);
    for (const s of [SkillId.Attack, SkillId.Strength, SkillId.Defense, SkillId.Vitality]) game.skills.addXp(s, XpTable.xpForLevel(60));
    wield(game, "moonsilver_sword");
    game.bank.add("cooked_sailfish", 500);
    game.region = content.regions.get("emberdeep")!;
    expect(game.startCombat("lava_imp")).toBe(true);
    let burned = false;
    for (let i = 0; i < 600 && !burned; i++) { game.tick(1); burned = game.playerDotStatus.some(s => s.startsWith("Burning")); }
    expect(burned).toBe(true);
  });
});

describe("slayer", () => {
  const ready = (seed = 21) => {
    const game = newGame(seed);
    for (const s of [SkillId.Attack, SkillId.Strength, SkillId.Defense, SkillId.Vitality]) game.skills.addXp(s, XpTable.xpForLevel(30));
    wield(game, "iron_sword");
    game.bank.add("cooked_pike", 1000);
    game.setAutoEat(0.5);
    return game;
  };

  test("masters assign monsters in their band, and kills on task give Slayer XP", () => {
    const game = ready();
    expect(game.takeSlayerTask("vey")).toBe(false); // combat 40 needed
    expect(game.takeSlayerTask("hale")).toBe(true);
    const task = game.slayerTask!;
    const m = content.monsters.get(task.monsterId)!;
    expect(m.level).toBeLessThanOrEqual(22);
    expect(task.left).toBeGreaterThanOrEqual(15);
    expect(game.takeSlayerTask("hale")).toBe(false); // already on a task
    expect(game.fightSlayerTask()).toBe(true);
    game.tick(120);
    expect(game.skills.getXp(SkillId.Slayer)).toBeGreaterThan(0);
    expect(game.slayerTask!.left).toBeLessThan(task.total);
  });

  test("slayer-locked creatures need a Slayer level and their trinket; salt is used up per kill", () => {
    const game = ready(5);
    placeAt(game, "mire_leech");
    expect(game.startCombat("mire_leech")).toBe(false);
    expect(game.slayerFightProblem(content.monsters.get("mire_leech")!)).toContain("Slayer 15");
    game.skills.addXp(SkillId.Slayer, XpTable.xpForLevel(15));
    expect(game.slayerFightProblem(content.monsters.get("mire_leech")!)).toContain("pouch of salt");
    expect(game.buySlayerTrinket("salt_pouch")).toBe(false); // no tokens
    game.slayerTokens = 1000;
    expect(game.buySlayerTrinket("salt_pouch")).toBe(true);
    expect(game.slayerTokens).toBe(960);
    expect(game.bank.count("salt_pouch")).toBe(50);
    expect(game.buySlayerTrinket("spirit_lantern")).toBe(false); // Slayer 22
    expect(game.startCombat("mire_leech")).toBe(true);
    for (const s of [SkillId.Attack, SkillId.Strength, SkillId.Defense, SkillId.Vitality]) game.skills.addXp(s, XpTable.xpForLevel(60));
    game.tick(300);
    const killed = game.killCount("mire_leech");
    expect(killed).toBeGreaterThan(0);
    expect(game.bank.count("salt_pouch")).toBe(50 - killed);
    expect(game.slayerFightProblem(content.monsters.get("field_rat")!)).toBeNull();
  });

  test("gear trinkets are put on for the fight, and you can't fight without wearing one", () => {
    const game = ready(9);
    game.skills.addXp(SkillId.Slayer, XpTable.xpForLevel(30));
    for (const s of [SkillId.Attack, SkillId.Strength, SkillId.Defense, SkillId.Vitality]) game.skills.addXp(s, XpTable.xpForLevel(60));
    placeAt(game, "duskmire_witch");
    game.slayerTokens = 400;
    expect(game.buySlayerTrinket("wax_earmuffs")).toBe(true);
    expect(game.buySlayerTrinket("wax_earmuffs")).toBe(false); // already owned
    expect(game.startCombat("duskmire_witch")).toBe(true);
    expect(game.equipment.get(EquipSlot.Head)).toBe("wax_earmuffs");
    game.stopCombat(null);
    game.unequip(EquipSlot.Head);
    game.bank.remove("wax_earmuffs", 1);
    expect(game.startCombat("duskmire_witch")).toBe(false);
    expect(content.items.get("cold_iron_dagger")!.slot).toBe(EquipSlot.MainHand);
    expect(content.items.get("dragonfire_ward")!.slot).toBe(EquipSlot.OffHand);
  });

  test("the Slayer helm joins mask, earmuffs and respirator and counts as each", () => {
    const game = ready(9);
    game.skills.addXp(SkillId.Slayer, XpTable.xpForLevel(60));
    for (const s of [SkillId.Attack, SkillId.Strength, SkillId.Defense, SkillId.Vitality]) game.skills.addXp(s, XpTable.xpForLevel(60));
    game.bank.add("slayers_mask", 1); game.bank.add("wax_earmuffs", 1); game.bank.add("ash_respirator", 1);
    expect(game.assembleSlayerHelm()).toBe(false); // not unlocked
    game.slayerUnlocks.add("slayer_helm");
    game.equipItem("wax_earmuffs");
    expect(game.assembleSlayerHelm()).toBe(true);
    expect(game.equipment.get(EquipSlot.Head)).toBe("slayer_helm");
    for (const id of ["slayers_mask", "wax_earmuffs", "ash_respirator"]) expect(game.countAnywhere(id)).toBe(0);
    const earmuffs = SlayerTrinkets.find(t => t.id === "wax_earmuffs")!;
    expect(game.wearingTrinket(earmuffs)).toBe(true);
    game.slayerTokens = 5000;
    expect(game.buySlayerTrinket("ash_respirator")).toBe(false); // the helm covers it
    placeAt(game, "duskmire_witch");
    expect(game.startCombat("duskmire_witch")).toBe(true);
    expect(game.equipment.get(EquipSlot.Head)).toBe("slayer_helm");
  });

  test("bosses of the task's kind count for several kills", () => {
    const game = ready();
    const task = { masterId: "brannoc", monsterId: "barrow_skeleton", left: 30, total: 30 };
    (game as unknown as { slayerTask: typeof task }).slayerTask = task;
    expect(game.isOnTask(content.monsters.get("malgrith")!)).toBe(true); // undead boss
    expect(game.taskKillValue(content.monsters.get("malgrith")!)).toBe(BossTaskKills);
    expect(game.isOnTask(content.monsters.get("drowned_sailor")!)).toBe(false); // undead, but not a boss
    expect(game.isOnTask(content.monsters.get("skarn")!)).toBe(false); // a giant
    for (const m of content.monsters.all) expect(familyOf(m)).not.toBeNull();
  });

  test("finishing a task pays points, and auto takes the next one", () => {
    const game = ready(22);
    game.takeSlayerTask("hale");
    game.slayerTask!.left = 1;
    const tokens = game.slayerTaskTokens(game.slayerTask!);
    expect(tokens).toBeGreaterThan(0);
    const gold = game.gold;
    game.fightSlayerTask();
    for (let i = 0; i < 60 && game.slayerTasksDone === 0; i++) game.tick(5);
    expect(game.slayerTasksDone).toBe(1);
    expect(game.slayerPoints).toBe(2);
    expect(game.slayerTokens).toBe(tokens);
    expect(game.gold - gold).toBeLessThan(200); // just the kill's own gold, no purse
    expect(game.slayerTask).not.toBeNull();
    game.tick(120);
    expect(game.inCombat || game.isTraveling).toBe(true);
  });

  test("points buy skips, blocks and unlocks, and everything survives a save", () => {
    const game = ready(23);
    game.takeSlayerTask("hale");
    game.slayerPoints = 1000;
    game.slayerTokens = 345;
    const blocked = game.slayerTask!.monsterId;
    expect(game.buySlayerReward("block")).toBe(true);
    expect(game.slayerBlocks.has(blocked)).toBe(true);
    expect(game.slayerTask!.monsterId).not.toBe(blocked);
    expect(game.buySlayerReward("coin_purse")).toBe(false); // Slayer 10
    game.skills.addXp(SkillId.Slayer, XpTable.xpForLevel(40));
    expect(game.buySlayerReward("coin_purse")).toBe(true);
    expect(game.buySlayerReward("coin_purse")).toBe(false);
    expect(game.buySlayerReward("slayers_mask")).toBe(true);
    expect(game.bank.count("slayers_mask")).toBe(1);
    const copy = roundTrip(game, 4);
    expect(copy.slayerPoints).toBe(game.slayerPoints);
    expect(copy.slayerTokens).toBe(game.slayerTokens);
    expect(copy.slayerBlocks.has(blocked)).toBe(true);
    expect(copy.slayerUnlocks.has("coin_purse")).toBe(true);
    expect(copy.slayerTask!.monsterId).toBe(game.slayerTask!.monsterId);
  });

  test("streaks pay extra every 10th task", async () => {
    const { streakMultiplier } = await import("../src/core/slayer");
    expect(streakMultiplier(9)).toBe(1);
    expect(streakMultiplier(10)).toBe(5);
    expect(streakMultiplier(50)).toBe(15);
    expect(streakMultiplier(100)).toBe(25);
  });
});

describe("dungeons", () => {
  const hero = (level: number, seed = 31) => {
    const game = newGame(seed);
    for (const s of [SkillId.Attack, SkillId.Strength, SkillId.Defense, SkillId.Vitality]) game.skills.addXp(s, XpTable.xpForLevel(level));
    game.character.addXp(XpTable.xpForLevel(level));
    game.skills.addXp(SkillId.Attack, XpTable.xpForLevel(Math.max(level, 15)));
    wield(game, level >= 50 ? "starmetal_sword" : "iron_sword");
    game.bank.add("cooked_sailfish", 2000);
    game.setAutoEat(0.5);
    return game;
  };

  test("you fight the rooms in order, then the boss, and open a chest", async () => {
    const { Dungeons } = await import("../src/core/dungeons");
    const d = Dungeons.find(x => x.id === "goblin_warren")!;
    expect(hero(5).enterDungeon(d.id)).toBe(false); // combat level
    const game = hero(40);
    game.autoDungeon = false;
    expect(game.lockReason(content.monsters.get("gnasher")!)).toContain("Goblin Warren");
    expect(game.enterDungeon(d.id)).toBe(true);
    expect(game.combatTarget!.id).toBe(d.rooms[0]);
    const gold = game.gold;
    for (let i = 0; i < 120 && !game.dungeonClears.get(d.id); i++) game.tick(10);
    expect(game.dungeonClears.get(d.id)).toBe(1);
    expect(game.killCount("gnasher")).toBe(1);
    expect(game.gold).toBeGreaterThan(gold + 300);
    expect(game.dungeonRun).toBeNull();
    expect(game.inCombat).toBe(false);
  });

  test("auto repeats the dungeon, and dying ends the run", async () => {
    const game = hero(40, 32);
    expect(game.enterDungeon("goblin_warren")).toBe(true);
    game.tick(3600);
    expect(game.dungeonClears.get("goblin_warren")!).toBeGreaterThan(1);
    expect(game.dungeonRun).not.toBeNull();
    const weak = hero(1, 33);
    weak.skills.addXp(SkillId.Attack, XpTable.xpForLevel(40)); // combat level high enough, but fragile
    weak.bank.remove("cooked_sailfish", 2000);
    const d = (await import("../src/core/dungeons")).Dungeons.find(x => x.id === "goblin_warren")!;
    if (weak.combatLevel >= d.combatLevel && weak.enterDungeon(d.id)) {
      weak.tick(3600);
      expect(weak.dungeonRun).toBeNull();
    }
  });
});

describe("mastery", () => {
  test("each activity has its own mastery that speeds it up and saves materials", () => {
    const game = newGame(41);
    const a = content.activities.get("mine_copper")!;
    expect(game.masteryLevel(a)).toBe(1);
    const speed = game.speedMultiplier(a);
    box(game, SkillId.Mining).tier = 10;
    game.startActivity("mine_copper");
    game.tick(600);
    expect(game.masteryLevel(a)).toBeGreaterThan(10);
    expect(game.speedMultiplier(a)).toBeGreaterThan(speed);
    expect(game.masteryLevel(content.activities.get("mine_tin")!)).toBe(1);
    game.masteryXp.set(a.id, XpTable.xpForLevel(99));
    expect(game.masteryXpBonus(a)).toBe(0.1);
    expect(game.masteryBonusChance(a)).toBeCloseTo(0.2475, 4);
    expect(roundTrip(game, 2).masteryLevel(a)).toBe(99);
  });

  test("monster lore: +1% damage per 100 kills of a monster", () => {
    const game = newGame(42);
    const rat = content.monsters.get("field_rat")!;
    expect(game.monsterLore(rat)).toBe(0);
    (game as unknown as { kills: Map<string, number> }).kills.set("field_rat", 450);
    expect(game.monsterLore(rat)).toBeCloseTo(0.04, 5);
    expect(game.monsterLore(content.monsters.get("elite_field_rat")!)).toBeCloseTo(0.04, 5);
  });
});

describe("pets", () => {
  test("every pet has a source, and owning one gives its bonus (and survives a save)", async () => {
    const { Pets } = await import("../src/core/pets");
    expect(Pets.length).toBeGreaterThanOrEqual(20);
    const game = newGame(51);
    const speed = game.skillSpeed(SkillId.Mining);
    game.pets.add("rocky");
    (game as unknown as { recalcHouse(b: boolean): void }).recalcHouse(false);
    expect(game.skillSpeed(SkillId.Mining)).toBeCloseTo(speed + 0.03, 5);
    const copy = roundTrip(game, 5);
    expect(copy.pets.has("rocky")).toBe(true);
    expect(copy.skillSpeed(SkillId.Mining)).toBeCloseTo(speed + 0.03, 5);
  });

  test("skilling long enough finds a pet", () => {
    const game = newGame(52);
    box(game, SkillId.Mining).tier = 10;
    game.startActivity("mine_copper");
    for (let i = 0; i < 400 && !game.pets.has("rocky"); i++) { game.tick(3600); game.emptyContainer(SkillId.Mining); }
    expect(game.pets.has("rocky")).toBe(true);
  });
});

describe("tutorial and away summary", () => {
  test("tutorial steps complete in order and pay their rewards", () => {
    const game = new EmberfallGame(content, 61);
    game.newGame();
    expect(game.tutorialStep!.id).toBe("character");
    game.confirmAbilities();
    game.tick(1);
    expect(game.tutorialDone.has("character")).toBe(true);
    expect(game.gold).toBe(50);
    expect(game.tutorialStep!.id).toBe("class");
    game.dismissTutorial();
    expect(game.tutorialStep).toBeNull();
  });

  test("coming back gives a summary of what happened", () => {
    const game = newGame(62);
    box(game, SkillId.Mining).tier = 10;
    game.startActivity("mine_copper");
    const save = game.toSave(Date.now() - 2 * 3600 * 1000);
    const back = new EmberfallGame(content, 63);
    back.load(save);
    back.applyOfflineProgress(2 * 3600);
    expect(back.lastAway).not.toBeNull();
    expect(back.lastAway!.xp[0].skill).toBe(SkillId.Mining);
    expect(back.lastAway!.items.some(i => i.id === "copper_ore")).toBe(true);
  });
});

describe("tabletop rules", () => {
  const fighter = (seed = 3, level = 40) => {
    const game = newGame(seed);
    for (const s of [SkillId.Attack, SkillId.Strength, SkillId.Defense, SkillId.Vitality, SkillId.Magic]) game.skills.addXp(s, XpTable.xpForLevel(level));
    game.character.addXp(XpTable.xpForLevel(level));
    game.bank.add("cooked_pike", 2000);
    game.setAutoEat(0.5);
    return game;
  };
  const m = (id: string) => content.monsters.get(id)!;

  test("damage types: weaknesses, resistances and elemental weapons", async () => {
    const { typeMultiplier, DamageType, describeAffinity } = await import("../src/core/dnd");
    expect(typeMultiplier(m("barrow_skeleton"), DamageType.Radiant)).toBe(1.5);
    expect(typeMultiplier(m("barrow_skeleton"), DamageType.Bludgeoning)).toBe(1.5);
    expect(typeMultiplier(m("barrow_skeleton"), DamageType.Piercing)).toBe(0.5);
    expect(typeMultiplier(m("barrow_skeleton"), DamageType.Poison)).toBe(0);
    expect(typeMultiplier(m("magma_drake"), DamageType.Fire)).toBe(0);
    expect(typeMultiplier(m("field_rat"), DamageType.Force)).toBe(1);
    expect(describeAffinity(m("frost_wolf"))).toContain("fire");
    const game = fighter(4, 50);
    wield(game, "moonsilver_sword");
    const lines = collectLog(game);
    placeAt(game, "barrow_skeleton");
    game.startCombat("barrow_skeleton");
    game.tick(60);
    expect(lines.some(l => l.includes("radiant +") && l.includes("(vulnerable)"))).toBe(true);
    expect(lines.some(l => l.includes("slashing"))).toBe(true);
  });

  test("bestiary: stats follow level and role; bosses and elites scale up", async () => {
    const { statsFor } = await import("../src/core/bestiary");
    const brute = statsFor(50, "brute", false, false), tank = statsFor(50, "tank", false, false), caster = statsFor(50, "caster", false, false);
    expect(brute.hitpoints).toBeGreaterThan(caster.hitpoints);
    expect(tank.armorClass).toBeGreaterThan(brute.armorClass + 2);
    expect(caster.toHit).toBeGreaterThan(brute.toHit);
    expect(statsFor(50, "brute", true, false).hitpoints).toBeGreaterThan(brute.hitpoints * 6.9);
    for (let l = 5; l < 99; l += 10) expect(statsFor(l + 5, "skirmisher", false, false).hitpoints).toBeGreaterThan(statsFor(l, "skirmisher", false, false).hitpoints);
    const ogre = m("hill_ogre"), elite = content.monsters.get(ogre.eliteId!)!;
    expect(elite.level).toBe(ogre.level + 6);
    expect(elite.hitpoints).toBeGreaterThan(ogre.hitpoints * 2);
  });

  test("immunity means no damage; lingering effects slow, weaken and expose", async () => {
    const { DotKind, makeDot } = await import("../src/core/dots");
    const game = fighter(6, 60);
    wield(game, "starmetal_sword");
    placeAt(game, "molten_hound");
    game.startCombat("molten_hound");
    const g = game as unknown as { monsterDots: ReturnType<typeof makeDot>[]; playerDots: ReturnType<typeof makeDot>[] };
    // Immune: no burning on a molten hound.
    expect(game.inflictDot(DotKind.Burn, "Test", 1, 6, 0, 10, 1, CombatStyle.Melee)).toBe(false);
    const ac = game.targetAC;
    game.inflictDot(DotKind.Puncture, "Test", 1, 4, 0, 10, 3, CombatStyle.Melee);
    expect(game.targetAC).toBe(ac - 3);
    const speed = game.playerAttackSeconds;
    g.playerDots.push(makeDot(DotKind.Frostbite, "Test", 1, 4, 0, 10));
    expect(game.playerAttackSeconds).toBeCloseTo(speed * 1.25, 5);
    const dmg = game.damageMultiplier;
    g.playerDots.push(makeDot(DotKind.Poison, "Test", 1, 4, 0, 10));
    expect(game.damageMultiplier).toBeCloseTo(dmg * 0.85, 5);
    const armour = game.armorClass;
    g.playerDots.push(makeDot(DotKind.Puncture, "Test", 1, 4, 0, 10, 2));
    expect(game.armorClass).toBe(armour - 2);
  });

  test("conditions: monsters inflict them, and they change who has advantage", () => {
    const game = fighter(5, 20);
    wield(game, "iron_sword");
    const lines = collectLog(game);
    placeAt(game, "hedge_spider");
    game.startCombat("hedge_spider");
    game.tick(600);
    expect(lines.some(l => l.startsWith("Web: you are restrained"))).toBe(true);
    game.playerConditions.set(Condition.Frightened, 5);
    expect(game.attacksDisadvantaged).toBe(true);
    game.monsterConditions.set(Condition.Restrained, 5);
    expect(game.advantageOnTarget).toBe(true);
  });

  test("going down means death saves, and a phoenix familiar gets you back up", () => {
    const game = fighter(6, 10);
    wield(game, "bronze_sword");
    game.bank.remove("cooked_pike", 2000);
    const lines = collectLog(game);
    placeAt(game, "bandit_cutthroat");
    game.startCombat("bandit_cutthroat");
    game.tick(900);
    expect(lines.some(l => l.startsWith("You fall unconscious!"))).toBe(true);
    expect(lines.some(l => l.startsWith("Death save:") || l.includes("death save failure"))).toBe(true);

    const healed = fighter(6, 10);
    wield(healed, "bronze_sword");
    healed.bank.remove("cooked_pike", 2000);
    healed.skills.addXp(SkillId.Summoning, XpTable.xpForLevel(90));
    healed.bank.add("phoenix_hatchling_pouch", 5);
    expect(healed.summon("phoenix_hatchling")).toBe(true);
    const log2 = collectLog(healed);
    placeAt(healed, "hill_ogre");
    healed.startCombat("hill_ogre");
    healed.tick(900);
    expect(log2.some(l => l.includes("bursts into healing flame"))).toBe(true);
  });

  test("attunement: three magic items at once, the rest stay asleep", () => {
    const game = fighter(7, 40);
    const magic = ["hag_eye_amulet", "stoneheart_ring", "redcap_hood", "silkweave_gloves"];
    for (const id of magic) { game.bank.add(id, 1); game.equipItem(id); }
    expect(game.attunedWorn.length).toBe(3);
    expect(game.attuned.has("silkweave_gloves")).toBe(false);
    const gloves = content.items.get("silkweave_gloves")!;
    expect(game.gearActive(gloves)).toBe(false);
    game.unattune("redcap_hood");
    expect(game.attune("silkweave_gloves")).toBe(true);
    expect(game.gearActive(gloves)).toBe(true);
    expect(game.isMagicItem(content.items.get("iron_sword")!)).toBe(false);
  });

  test("uniques drop unidentified; identifying can reveal a curse, which locks the item on", () => {
    expect(content.items.get("unid_wyrmfang")).toBeTruthy();
    expect(content.items.get("cursed_wyrmfang")!.attack).toBeGreaterThan(content.items.get("wyrmfang")!.attack);
    const game = fighter(8, 60);
    game.gold = 1_000_000;
    game.bank.add("unid_hag_eye_amulet", 40);
    for (let i = 0; i < 40; i++) game.identify("unid_hag_eye_amulet", true);
    expect(game.bank.count("unid_hag_eye_amulet")).toBe(0);
    const cursed = game.bank.count("cursed_hag_eye_amulet");
    expect(cursed).toBeGreaterThan(0);
    expect(game.bank.count("hag_eye_amulet")).toBeGreaterThan(cursed);
    game.equipItem("cursed_hag_eye_amulet");
    expect(game.unequip(EquipSlot.Neck)).toBe(false);
    game.prayerPoints = 100;
    expect(game.removeCurse(EquipSlot.Neck)).toBe(true);
    expect(game.equipment.get(EquipSlot.Neck)).toBe("hag_eye_amulet");
    expect(game.unequip(EquipSlot.Neck)).toBe(true);
  });

  test("bosses resist with legendary resistance and act between turns", async () => {
    const { legendaryCount } = await import("../src/core/dnd");
    expect(legendaryCount(m("grimtooth"))).toBe(1);
    expect(legendaryCount(m("cinder_wyrm"))).toBe(3);
    expect(legendaryCount(m("field_rat"))).toBe(0);
    const game = fighter(9, 30);
    wield(game, "cindersteel_sword");
    for (const q of content.quests.all) (game as unknown as { quests: Map<string, { status: number; progress: number[] }> }).quests.set(q.id, { status: 3, progress: [] });
    const lines = collectLog(game);
    placeAt(game, "grimtooth");
    game.startCombat("grimtooth");
    game.tick(600);
    expect(lines.some(l => l.startsWith("Legendary action:"))).toBe(true);
  });

  test("summoning: infuse pouches, summon a familiar, it fights and runs out", () => {
    const game = fighter(10, 30);
    wield(game, "iron_sword");
    game.bank.add("ember_charm", 5);
    game.bank.add("spirit_shard", 100);
    game.bank.add("bones", 5);
    game.skills.addXp(SkillId.Summoning, XpTable.xpForLevel(4));
    expect(game.goAndStartActivity("infuse_burrow_rat")).toBe(true);
    game.tick(30);
    game.stopActivity(null);
    expect(game.bank.count("burrow_rat_pouch")).toBeGreaterThan(0);
    expect(game.skills.getXp(SkillId.Summoning)).toBeGreaterThan(0);
    expect(game.summon("thornclaw_lynx")).toBe(false); // Summoning 40
    game.setAutoResummon(false);
    expect(game.summon("burrow_rat")).toBe(true);
    const lines = collectLog(game);
    placeAt(game, "goblin_skulker");
    game.startCombat("goblin_skulker");
    game.tick(300);
    expect(lines.some(l => l.startsWith("Your burrow rat hits"))).toBe(true);
    game.stopCombat(null);
    game.tick(12 * 60);
    expect(game.familiar).toBeNull();
  });

  test("skilling familiars speed up their skill and add extra items; tanks take hits", () => {
    const game = fighter(20, 40);
    game.skills.addXp(SkillId.Summoning, XpTable.xpForLevel(50));
    const before = game.skillSpeed(SkillId.Mining);
    game.bank.add("rockburrow_mole_pouch", 1);
    expect(game.summon("rockburrow_mole")).toBe(true);
    expect(game.skillSpeed(SkillId.Mining)).toBeCloseTo(before + 0.1);
    expect(game.familiarSkillHelp(SkillId.Fishing).speed).toBe(0);
    game.bank.add("ironshell_tortoise_pouch", 1);
    expect(game.summon("ironshell_tortoise")).toBe(true);
    wield(game, "iron_sword");
    const lines = collectLog(game);
    placeAt(game, "ash_wolf");
    game.startCombat("ash_wolf");
    game.tick(300);
    expect(lines.some(l => l.includes("your ironshell tortoise"))).toBe(true);
    expect(content.monsters.get("field_rat")!.drops.some(d => d.itemId === "ember_charm")).toBe(true);
  });


  test("road encounters, reputation and inspiration", () => {
    const game = fighter(11, 30);
    for (let i = 0; i < 30 && !game.lastEncounter; i++) {
      game.travelTo(i % 2 ? "ashfield" : "cinderwood");
      game.tick(400);
    }
    expect(game.lastEncounter).not.toBe("");
    const rep = game.repFor("ashfield");
    wield(game, "iron_sword");
    game.travelTo("ashfield");
    game.tick(400);
    game.startCombat("goblin_skulker");
    game.tick(300);
    expect(game.repFor("ashfield")).toBeGreaterThan(rep);
    game.reputation.set("ashfield_watch", 2500);
    expect(game.rankFor("ashfield")).toBe(2);
    expect(game.repGoldBonus).toBeCloseTo(0.1);
    game.gainInspiration(5, null);
    expect(game.inspiration).toBe(3);
  });


  test("a knocked-out familiar stays down until you spend a turn reviving it", () => {
    const game = fighter(15, 30);
    wield(game, "iron_sword");
    game.skills.addXp(SkillId.Summoning, XpTable.xpForLevel(20));
    game.bank.add("moss_hound_pouch", 2);
    game.summon("moss_hound");
    game.setAutoRevive(false);
    const lines = collectLog(game);
    placeAt(game, "goblin_skulker");
    game.startCombat("goblin_skulker");
    game.familiar!.down = true;
    game.familiar!.hp = 0;
    game.tick(120);
    expect(game.familiar!.down).toBe(true);
    game.reviveFamiliar();
    game.tick(10);
    expect(game.familiar!.down).toBe(false);
    expect(lines.some(l => l.startsWith("You spend your turn reviving your moss hound"))).toBe(true);
    game.familiar!.down = true;
    game.setAutoRevive(true);
    game.tick(10);
    expect(game.familiar!.down).toBe(false);
  });


  test("markets sell limited stock, restock, and pay extra for their region's goods", () => {
    const game = fighter(14, 30);
    placeAt(game, "field_rat");
    expect(game.market!.name).toBe("Hale's Provisions");
    const price = game.marketBuyPrice("ashfield", "bread");
    expect(price).toBeGreaterThan(game.sellPrice(content.items.get("bread")!));
    game.gold = 1_000_000;
    expect(game.buyFromMarket("bread", 1000)).toBe(300); // only 300 in stock
    expect(game.marketBuyProblem("bread", 1)).toBe("Not enough in stock.");
    game.tick(1800);
    expect(game.marketStockLeft("ashfield", "bread")).toBe(150);
    expect(game.buyFromMarket("coal", 1)).toBe(0); // not sold here
    const pike = content.items.get("cooked_pike")!;
    expect(game.marketSellPrice("ashfield", pike)).toBeGreaterThan(game.sellPrice(pike)); // Ashfield wants food
    expect(game.marketSellPrice("greyspire", pike)).toBe(game.sellPrice(pike));
    const before = game.gold;
    game.bank.add("cooked_pike", 10);
    expect(game.sellAtMarket("cooked_pike", 10)).toBe(10 * game.marketSellPrice("ashfield", pike));
    expect(game.gold).toBe(before + 10 * game.marketSellPrice("ashfield", pike));
  });

  test("fights can be groups: packs, boss minions, area spells and cleaves", () => {
    const game = fighter(16, 40);
    wield(game, "iron_greatsword");
    const lines = collectLog(game);
    placeAt(game, "ash_wolf");
    game.startCombat("ash_wolf");
    game.tick(1200);
    expect(lines.some(l => l.startsWith("A group of"))).toBe(true);
    expect(lines.some(l => l.includes("(at your side) hits you"))).toBe(true);
    expect(lines.some(l => l.startsWith("Cleave:"))).toBe(true);
    game.stopCombat(null);
    expect(game.adds.length).toBe(0);
    for (const q of content.quests.all) (game as unknown as { quests: Map<string, { status: number; progress: number[] }> }).quests.set(q.id, { status: 3, progress: [] });
    const skulkers = game.killCount("goblin_skulker");
    placeAt(game, "grimtooth");
    game.startCombat("grimtooth");
    expect(game.adds.length).toBe(2); // a skulker in front; the other skulker and Grimtooth at the side
    expect(game.combatTarget!.id).toBe("goblin_skulker");
    game.tick(300);
    expect(game.killCount("goblin_skulker")).toBeGreaterThan(skulkers);
  });

  test("area spells hit every creature in the fight", () => {
    const game = fighter(17, 60);
    game.skills.addXp(SkillId.Magic, XpTable.xpForLevel(60));
    wield(game, "sunstone_staff");
    game.bank.add("storm_sigil", 500);
    expect(game.selectSpell("thunderburst")).toBe(true);
    const lines = collectLog(game);
    for (const q of content.quests.all) (game as unknown as { quests: Map<string, { status: number; progress: number[] }> }).quests.set(q.id, { status: 3, progress: [] });
    placeAt(game, "grimtooth");
    game.startCombat("grimtooth");
    game.tick(60);
    expect(lines.some(l => l.startsWith("Your Thunderburst also hits"))).toBe(true);
  });

  test("the bigger spellbook: 32 spells, cantrips scale, support spells sit in slots", () => {
    expect(content.spells.all.length).toBe(32);
    expect(content.spells.all.filter(s => s.support).length).toBe(11);
    for (const s of content.spells.all) if (!s.isCantrip) expect(s.sigil).toBeTruthy();
    const game = fighter(19, 40);
    expect(game.selectSpell("lightning_bolt")).toBe(true);
    expect(game.supportSlots).toBe(1);
    expect(game.setSupportSpell(0, "cure_wounds")).toBe(true);
    expect(game.setSupportSpell(1, "web")).toBe(false); // second slot opens at Magic 50
    expect(game.setSupportSpell(0, "haste")).toBe(false); // Magic 50
    game.skills.addXp(SkillId.Magic, XpTable.xpForLevel(60));
    expect(game.setSupportSpell(1, "haste")).toBe(true);
    expect(game.selectSpell("lightning_bolt")).toBe(true); // attack spells stay separate
    const copy = roundTrip(game);
    expect(copy.supportSpells).toEqual(["cure_wounds", "haste"]);
  });

  test("support spells cast themselves: heal when low, buffs when down, control on the target", () => {
    const game = fighter(20, 60);
    game.skills.addXp(SkillId.Magic, XpTable.xpForLevel(60));
    wield(game, "sunstone_staff");
    game.bank.add("arcane_sigil", 500);
    game.bank.add("storm_sigil", 500);
    game.setSupportSpell(0, "haste");
    game.setSupportSpell(1, "web");
    const lines = collectLog(game);
    placeAt(game, "hill_ogre");
    game.startCombat("hill_ogre");
    (game as unknown as { playerHp: number }).playerHp = game.maxHitpoints;
    game.tick(30);
    expect(lines.some(l => l.includes("You cast Haste"))).toBe(true);
    expect(lines.some(l => l.includes("You cast Web"))).toBe(true);
    game.stopCombat(null);
    game.setSupportSpell(0, "cure_wounds");
    game.setAutoEat(0);
    game.startCombat("hill_ogre");
    (game as unknown as { playerHp: number }).playerHp = Math.round(game.maxHitpoints * 0.4);
    game.tick(6);
    expect(lines.some(l => l.includes("You cast Cure Wounds and heal"))).toBe(true);
  });

  test("vampiric touch heals you; mirror images soak attacks", () => {
    const game = fighter(21, 60);
    game.skills.addXp(SkillId.Magic, XpTable.xpForLevel(60));
    wield(game, "sunstone_staff");
    game.bank.add("frost_sigil", 500);
    game.bank.add("arcane_sigil", 500);
    game.selectSpell("vampiric_touch");
    game.setSupportSpell(0, "mirror_image");
    const lines = collectLog(game);
    placeAt(game, "hill_ogre");
    game.startCombat("hill_ogre");
    game.tick(120);
    expect(lines.some(l => l.includes("Vampiric Touch: you drain"))).toBe(true);
    expect(lines.some(l => l.includes("mirror images"))).toBe(true);
  });

  test("classes grant class actions without feats", () => {
    const game = fighter(22, 20);
    expect(game.hasActiveSkill("rage")).toBe(false);
    game.chooseClass("barbarian");
    expect(game.hasActiveSkill("rage")).toBe(true);
    expect(game.hasActiveSkill("reckless_attack")).toBe(true);
    expect(game.hasActiveSkill("rend")).toBe(true);
    game.gold = 1_000_000;
    game.chooseClass("wizard");
    expect(game.hasActiveSkill("rage")).toBe(false);
    const ids = game.unlockedActiveSkills.map(a => a.id);
    for (const id of ["shield", "misty_step", "mana_shield"]) expect(ids).toContain(id);
    for (const id of ["monk", "bard", "warlock"]) expect(game.chooseClass(id)).toBe(true);
  });

  test("new weapons have properties and recipes; finesse uses Dexterity", async () => {
    const { weaponKind, hasProp } = await import("../src/core/weapons");
    for (const k of ["dagger", "rapier", "spear", "warhammer", "maul"]) {
      expect(content.items.get(`iron_${k}`)).toBeTruthy();
      expect(content.activities.get(`smith_iron_${k}`)).toBeTruthy();
    }
    expect(content.activities.get("fletch_cedar_longbow")).toBeTruthy();
    expect(hasProp(content.items.get("iron_rapier")!, "finesse")).toBe(true);
    expect(hasProp(content.items.get("iron_maul")!, "heavy")).toBe(true);
    expect(content.items.get("iron_maul")!.twoHanded).toBe(true);
    expect(weaponKind(content.items.get("iron_warhammer")!)!.kind).toBe("bludgeoning");
    const game = newGame();
    game.skills.addXp(SkillId.Attack, XpTable.xpForLevel(20));
    wield(game, "iron_sword");
    const swordHit = game.toHit(CombatStyle.Melee);
    wield(game, "iron_rapier");
    expect(game.finesseActive).toBe(true);
    const str = game.mod(Ability.Strength), dex = game.mod(Ability.Dexterity);
    expect(game.toHit(CombatStyle.Melee)).toBe(swordHit - str + Math.max(str, dex));
  });

  test("maneuvers spend superiority dice; reactions fire once a round", () => {
    const game = fighter(23, 40);
    wield(game, "moonsilver_rapier");
    game.chooseClass("fighter");
    expect(game.maxSuperiorityDice).toBe(5);
    expect(game.setManeuver(0, "trip")).toBe(true);
    expect(game.setManeuver(1, "disarm")).toBe(true);
    const lines = collectLog(game);
    placeAt(game, "hill_ogre");
    game.startCombat("hill_ogre");
    game.tick(300);
    expect(lines.some(l => l.includes("Trip Attack +"))).toBe(true);
    expect(lines.some(l => l.startsWith("Parry!") || l.startsWith("Riposte:"))).toBe(true);
    const copy = roundTrip(game);
    expect(copy.maneuvers).toEqual(["trip", "disarm"]);
    game.setReaction("none");
    expect(roundTrip(game).reactionId).toBe("none");
  });

  test("hellish rebuke for tieflings; spellcasting ability follows the class", () => {
    const game = fighter(24, 40);
    game.chooseClass("bard");
    expect(game.spellAbility).toBe(Ability.Charisma);
    game.gold = 1_000_000;
    game.chooseClass("cleric");
    expect(game.spellAbility).toBe(Ability.Wisdom);
    expect(game.knownReactions).not.toContain("hellish_rebuke");
    game.chooseAncestry("tiefling");
    expect(game.knownReactions).toContain("hellish_rebuke");
    wield(game, "moonsilver_sword");
    game.setReaction("hellish_rebuke");
    const lines = collectLog(game);
    placeAt(game, "hill_ogre");
    game.startCombat("hill_ogre");
    game.tick(300);
    expect(lines.some(l => l.startsWith("Hellish Rebuke:"))).toBe(true);
  });

  test("faction quartermasters sell gear by rank, in their region", async () => {
    const { FactionRewards } = await import("../src/core/endgame");
    const game = fighter(18, 60);
    const ring = FactionRewards.find(r => r.itemId === "hales_signet")!;
    game.gold = 1_000_000;
    placeAt(game, "field_rat");
    expect(game.buyFactionReward("hales_signet")).toBe(false);
    expect(game.factionRewardProblem(ring)).toContain("Revered");
    game.reputation.set("ashfield_watch", 6000);
    expect(game.buyFactionReward("hales_signet")).toBe(true);
    expect(game.isMagicItem(content.items.get("hales_signet")!)).toBe(true);
    placeAt(game, "bog_troll");
    game.reputation.set("mire_wardens", 20000);
    expect(game.buyFactionReward("hales_signet")).toBe(false); // wrong region
    expect(FactionRewards.length).toBe(18);
  });

  test("the Cinder Throne: a level 80 region with a raid boss behind two quests", () => {
    const throne = content.regions.get("cinder_throne")!;
    expect(throne.minCharacterLevel).toBe(80);
    const boss = content.monsters.get("first_flame")!;
    expect(boss.isBoss).toBe(true);
    expect(boss.mechanics.length).toBeGreaterThan(2);
    expect(content.quests.get("the_first_flame")!.requires).toContain("into_the_throne");
    for (const id of ["crown_of_the_first_flame", "emberwing_mantle", "flamebrand"]) expect(content.items.get("unid_" + id)).toBeTruthy();
    expect(content.monsters.get("elite_wyrmspawn")).toBeTruthy();
    const game = fighter(19, 60);
    expect(game.lockReason(boss)).toContain("Into the Throne");
  });

  test("old saves with companions get their hire costs and packs back", () => {
    const game = fighter(21, 30);
    game.gold = 100;
    const save = JSON.parse(JSON.stringify(game.toSave()));
    save.tabletop.companions = [{ id: "archer", level: 20, xp: 0, pack: { bronze_arrows: 40 } }, { id: "acolyte", level: 5, xp: 0, pack: {} }];
    const loaded = new EmberfallGame(content, 1);
    loaded.load(save);
    expect(loaded.gold).toBe(100 + 3000 + 4000);
    expect(loaded.bank.count("bronze_arrows")).toBe(game.bank.count("bronze_arrows") + 40);
  });

  test("risk and reward: the loot bag, kill streaks and fighting above your level", () => {
    const game = fighter(22, 30);
    wield(game, "iron_sword");
    game.setBankEvery(0);
    placeAt(game, "goblin_skulker");
    const gold = game.gold;
    game.startCombat("goblin_skulker");
    game.tick(300);
    expect(game.killStreak).toBeGreaterThan(3);
    expect(game.streakBonus).toBeCloseTo(Math.min(0.5, game.killStreak * 0.01));
    expect(game.lootBagGold).toBeGreaterThan(0);
    expect(game.gold).toBe(gold); // nothing banked yet
    const bagged = game.lootBagGold;
    game.bankLootBag(false);
    expect(game.gold).toBe(gold + bagged);
    expect(game.killStreak).toBe(0);
    game.stopCombat(null);
    // Beaten with a full bag: half of it is lost, the rest comes home.
    const weak = fighter(23, 5);
    weak.bank.remove("cooked_pike", 2000);
    wield(weak, "bronze_sword");
    weak.setBankEvery(0);
    weak.setRetreatWhenOutOfFood(false);
    (weak as unknown as { lootBagGold: number }).lootBagGold = 1000;
    weak.lootBag.set("bones", 10);
    const lines = collectLog(weak);
    const msgs: string[] = [];
    weak.onMessage.on(m => msgs.push(m));
    placeAt(weak, "hill_ogre");
    const start = weak.gold;
    weak.startCombat("hill_ogre");
    weak.tick(900);
    expect(msgs.some(m => m.includes("half your loot bag is left behind"))).toBe(true);
    expect(weak.gold - start).toBeLessThanOrEqual(500 + 5000);
    expect(weak.bank.count("bones")).toBeGreaterThanOrEqual(5);
    void lines;
    // Fighting above your level pays more.
    expect(game.dangerBonus(content.monsters.get("stone_giant")!)).toBe(0.6);
    expect(game.dangerBonus(content.monsters.get("field_rat")!)).toBe(0);
    // With the retreat option on, running out of food sends you home with your whole bag.
    const careful = fighter(24, 20);
    careful.bank.remove("cooked_pike", 2000);
    careful.bank.add("cooked_minnow", 3);
    wield(careful, "iron_sword");
    careful.lootBag.set("bones", 10);
    const msgs2: string[] = [];
    careful.onMessage.on(m => msgs2.push(m));
    placeAt(careful, "drowned_sailor");
    careful.startCombat("drowned_sailor");
    careful.tick(900);
    expect(msgs2.some(m => m.includes("retreat with your loot")) || msgs2.some(m => m.includes("half your loot bag"))).toBe(true);
  });

  test("classes grant features by level; ancestries give traits and special rules", () => {
    const game = fighter(25, 20);
    const ac = game.armorClass;
    expect(game.chooseClass("fighter")).toBe(true); // free the first time
    expect(game.armorClass).toBe(ac + 1);
    expect(game.passive(PassiveStat.AttackSpeed)).toBeCloseTo(0.12); // Extra Attack at 10
    expect(game.passive(PassiveStat.CritDamage)).toBe(0); // Improved Critical waits for 40
    expect(game.chooseClass("wizard")).toBe(false); // retraining costs gold
    game.gold = game.classChangeCost;
    expect(game.classChangeCost).toBe(4000);
    expect(game.chooseClass("wizard")).toBe(true);
    expect(game.passive(PassiveStat.AttackSpeed)).toBe(0);
    expect(game.passive(PassiveStat.SpellDamage)).toBe(2);
    expect(game.chooseAncestry("dwarf")).toBe(true);
    expect(game.passive(PassiveStat.Constitution)).toBe(2);
    const copy = roundTrip(game);
    expect(copy.classId).toBe("wizard");
    expect(copy.passive(PassiveStat.Constitution)).toBe(2);
    expect(copy.passive(PassiveStat.SpellDamage)).toBe(2);
    // Half-orcs refuse to fall once a fight.
    const orc = fighter(26, 10);
    orc.chooseAncestry("half_orc");
    orc.setRetreatWhenOutOfFood(false);
    orc.bank.remove("cooked_pike", 2000);
    wield(orc, "bronze_sword");
    const lines = collectLog(orc);
    placeAt(orc, "hill_ogre");
    orc.startCombat("hill_ogre");
    orc.tick(300);
    expect(lines.some(l => l.startsWith("Relentless endurance!"))).toBe(true);
  });

  test("tabletop state survives a save", () => {
    const game = fighter(12, 30);
    game.gold = 10000;
    game.skills.addXp(SkillId.Summoning, XpTable.xpForLevel(10));
    game.bank.add("moss_hound_pouch", 1);
    game.summon("moss_hound");
    game.gold = 1_000_000;
    placeAt(game, "field_rat");
    game.buyFromMarket("bread", 10);
    game.gainInspiration(2, null);
    game.reputation.set("mire_wardens", 777);
    game.setInspireUse("identify", true);
    const copy = roundTrip(game);
    expect(copy.familiar!.id).toBe("moss_hound");
    expect(copy.inspiration).toBe(2);
    expect(copy.repFor("duskmire")).toBe(777);
    expect(copy.inspireOn.has("identify")).toBe(true);
    expect(copy.marketStockLeft("ashfield", "bread")).toBe(game.marketStockLeft("ashfield", "bread"));
  });
});
