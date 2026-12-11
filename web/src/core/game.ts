import {
  Ability, AbilityCount, AbilityInfo, ActivityDef, AllEquipSlots, AllSkills, ArmourWeight, CombatStyle, EquipSlot, ItemDef, ItemType,
  ItemStack, Rng, SkillCategory, SkillCount, SkillId, SkillInfo, SkillSet, ToolType, XpTable, MaxLevel, isEmpty, stack,
  toolName, EmptyStack, FailKind,
} from "./basics";
import { CharacterSheet } from "./character";
import {
  CombatStyles, Dice, MonsterAbility, MonsterAbilityKind, MonsterDef, QuestDef, QuestObjectiveKind, QuestStatus,
  SpellDef, TrainingStances,
} from "./combat";
import { Bank, Equipment, Toolbelt } from "./containers";
import { GameContent, migrateItemId } from "./content";
import { ActiveSkillDef, ActiveSkillTrigger, ActiveSkills, FeatDef, FeatInfo, FeatSet, PassiveStat, PassiveStatCount } from "./feats";
import { BoneLevels, RareDropTable } from "./balance";
import { BossMechanic } from "./bosses";
import { DungeonDef, Dungeons } from "./dungeons";
import { PetDef, Pets, SkillPetHours } from "./pets";
import { TutorialStep, TutorialSteps } from "./tutorial";
import {
  AttunementSlots, Condition, ConditionNames, CurseChance, CursedPrefix, DamageType, DamageTypeNames, DeathSaveDC, ElementalGear,
  EncounterChance, Encounters, ExtraAttunementLevel, Factions, FactionRanks, IdentifyBaseDC, IdentifyCooldownSeconds, InspireUse, LegendaryActionChance,
  MaxInspiration, MinEncounterTrip, RemoveCursePrayer, RepGoldPerRank, RepPerAction, RepPerDungeon, RepPerEncounter, RepPerQuest, RepPerSlayerTask,
  RepXpPerRank, SageFeeShare, StabiliseShare, UnidentifiedPrefix,
  conditionAttackOf, factionRank, isUniqueText, legendaryCount, typeMultiplier, BossMinions, CleaveShare, PackChance, PackFamilies, affinityTag } from "./dnd";
import { FactionReward, FactionRewards } from "./endgame";
import { ControlRetrySeconds, MirrorImageChance, MirrorImages, SpellExtras, spellDotChance } from "./spellbook";
import { DisarmedDamage, DisarmedSeconds, Maneuvers, ReactionSeconds, Reactions, SuperiorityRecharge, hasProp, weaponKind } from "./weapons";
import { AncestryChangeFactor, Ancestries, AncestryDef, ClassChangeCostPerLevel, ClassChangeMinimum, ClassDef, Classes } from "./classes";
import { CharismaDiscount, DemandBonus, MarkUp, Markets, MaxDiscount, RankDiscount, demandOf, marketFor } from "./market";
import { DangerBonusPerLevel, MaxDangerBonus, MaxStreakBonus, StreakBonusPerKill } from "./dnd";
import { FamiliarDef, FamiliarReviveShare, FamiliarTargetChance, Familiars, LegacyCompanionRefund, familiarMaxHp, pouchId } from "./summoning";
import { BossTaskKills, SlayerHelmParts, slayerTokens, MaxSlayerBlocks, SlayerMaster, SlayerMasters, SlayerRewards, SlayerTrinket, SlayerTrinkets, familyOf, slayerLock, slayerRequirement, streakMultiplier, trinketFor } from "./slayer";
import { Dot, DotEffects, DotInfo, DotKind, addDot, describeDots, hasDot, lingeringDice, makeDot, nextDotTick, tickDots } from "./dots";
import { Altar, BuildCost, HouseBonus, HouseRegion, HouseTierDef, HouseTiers, RoomDef, Rooms, BuildTierDef, HotspotDef } from "./house";
import { ImbueCost, ImbueEffects, imbueCost, imbuePower, imbuedId, isImbuable } from "./jewellery";
import { BlessingDef, BonePrayer, BoneXp, EliteChance, EliteUnlockKills, GatherLimits, GatherWindowSeconds, PatchType, PatchTypes, PotionDef, SeedDef } from "./expansion";
import { GuildDef, RegionDatabase, RegionDef } from "./regions";
import { ChallengeDef, ChallengeKind, describeReward } from "./challenges";
import { ContainerSave, CurrentSaveVersion, QuestSave, SaveData, WorkerSave, newSave } from "./save";
import { ContainerInfo, ContainerTierDef, GatherContainer, Worker, WorkerInfo } from "./storage";

type Listener<T extends unknown[]> = (...args: T) => void;

/** Minimal event: subscribe with on(), unsubscribe with the function it returns. */
export class GameEvent<T extends unknown[]> {
  private readonly listeners = new Set<Listener<T>>();
  on(fn: Listener<T>): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(...args: T): void {
    for (const fn of [...this.listeners]) fn(...args);
  }
}

/** One farm patch and what's growing in it. */
export interface FarmPatch {
  type: PatchType;
  /** Farming level that opens this patch. */
  unlockLevel: number;
  seedId: string | null;
  /** Seconds of growth left (at base speed). 0 or less: ready to harvest. */
  growLeft: number;
  /** Harvest and replant by itself when ready (needs another seed in the bank). */
  auto: boolean;
}

interface QuestProgress {
  status: QuestStatus;
  baselines: number[];
}

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/**
 * The whole game simulation: character, feats, skills, storage, the idle activity loop, travel, combat, quests,
 * containers and workers. DOM-free so it can be unit tested and simulated offline.
 */
export class EmberfallGame {
  /** You get a feat when you create your character, then one every this many character levels. */
  static readonly FeatEveryLevels = 5;
  static readonly BaseOfflineHours = 8;
  static readonly OfflineHoursPerEndurance = 0.5;
  static readonly BaseRareFindChance = 1 / 400;
  static readonly BaseGemChance = 1 / 60;
  /** Combat XP per point of damage: 25% to Vitality, the rest split by your training stance. */
  static readonly XpPerDamage = 8 / 3;
  /** Share of max HP recovered after each kill. */
  static readonly HealOnKill = 0.10;
  static readonly VampiricShare = 0.08;
  static readonly PoisonTickSeconds = 2.0;
  static readonly SecondWindThreshold = 0.4;
  static readonly SecondWindHeal = 0.35;

  readonly character = new CharacterSheet();
  readonly skills = new SkillSet();
  /** D&D feats: one at creation, one every 5 character levels, and one per boss quest. */
  readonly feats: FeatSet;
  readonly bank: Bank;
  readonly equipment: Equipment;
  readonly toolbelt: Toolbelt;
  readonly containers: GatherContainer[];
  readonly workers: Worker[];

  gold = 0;

  /** Where you are. Gathering spots and monsters belong to regions. */
  region: RegionDef;
  /** Where you're headed, while travelling. */
  travelTarget: RegionDef | null = null;
  travelLeft = 0;
  travelTotal = 0;
  /** What to start when you arrive. */
  private afterTravel: { kind: "activity" | "combat" | "guild" | "dungeon"; id: string } | null = null;

  /** Attempts and failures since you started your current activity. */
  sessionAttempts = 0;
  sessionFails = 0;
  /** Seconds you're still stunned from a failed Thieving attempt. */
  private stunLeft = 0;
  private outOfCombatRegen = 0;
  /** Seconds left of a fire's warmth (+3% XP). */
  bonfireLeft = 0;

  /** Potion effects running, by potion id. */
  private readonly potionBuffs = new Map<string, number>();
  /** Potions you keep up automatically while they're in the bank. */
  readonly autoPotions = new Set<string>();
  prayerPoints = 10;
  /** Blessings switched on. They work while you have prayer points. */
  readonly activeBlessings = new Set<string>();
  private readonly boostTotals = new Array<number>(PassiveStatCount).fill(0);

  readonly patches: FarmPatch[] = PatchTypes.layout.map(p => ({ type: p.type, unlockLevel: p.level, seedId: null, growLeft: 0, auto: true }));

  /** The monster you chose to fight (the one on screen can be its elite). */
  huntTarget: MonsterDef | null = null;

  /** The guild or expert area you're training in, if any (you leave when you travel). */
  guild: GuildDef | null = null;
  /** Items you can still gather before the spots run dry, by pool key (skill, or skill in a guild). */
  private readonly pools = new Map<string, number>();

  /** Successful actions per skill, and farm harvests, for challenges. */
  readonly actionCounts = new Array<number>(SkillCount).fill(0);
  harvests = 0;
  readonly claimedChallenges = new Set<string>();

  /** A one-off message produced while loading (for example a save migration). */
  loadNotice: string | null = null;
  /** Bumped on every state change so the UI knows when to redraw. */
  revision = 0;

  currentActivity: ActivityDef | null = null;
  private progressSeconds = 0;
  private readonly rng: Rng;

  readonly onMessage = new GameEvent<[string]>();
  readonly onCombatLog = new GameEvent<[string]>();
  readonly onItemGained = new GameEvent<[string, number]>();
  readonly onXpGained = new GameEvent<[SkillId, number]>();

  constructor(readonly content: GameContent, seed = 0) {
    this.feats = new FeatSet(content.feats);
    this.region = content.regions.start;
    this.bank = new Bank(content.items, Bank.DefaultCapacity, migrateItemId);
    this.equipment = new Equipment(content.items, migrateItemId);
    this.toolbelt = new Toolbelt(content.items, migrateItemId);
    this.containers = ContainerInfo.skills.map(s => new GatherContainer(s));
    this.workers = [];
    for (const r of content.regions.all)
      for (const skill of WorkerInfo.skills)
        if (r.activities.some(id => content.activities.get(id)?.skill === skill)) this.workers.push(new Worker(skill, r.id, r.index));
    this.rng = new Rng(seed === 0 ? (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) : seed);
  }

  // ------------------------------------------------------------------ setup

  newGame(): void {
    this.character.resetToCreation();
    this.quests.clear();
    this.kills.clear();
    this.manualOnly.clear();
    this.resetRun();
    this.say(`Welcome to Emberfall. Spend your ${CharacterSheet.CreationPointBudget} ability points, then pick a skill to train.`);
  }

  /** Resets skills, feats, items, gold, travel, containers and workers. */
  private resetRun(): void {
    this.stopActivity(null);
    this.stopCombat(null);
    this.skills.reset();
    this.feats.clear();
    this.region = this.content.regions.start;
    this.cancelTravel();
    this.potionBuffs.clear();
    this.autoPotions.clear();
    this.activeBlessings.clear();
    this.autoOffer = true;
    this.prayerPoints = this.maxPrayer;
    this.bonfireLeft = 0;
    this.houseTier = -1;
    this.houseRooms.length = 0;
    this.altarGraceLeft = 0;
    this.altarGraceTier = 0;
    this.autoAltar = true;
    this.recalcHouse(false);
    this.dungeonRun = null;
    this.dungeonClears.clear();
    this.autoDungeon = true;
    this.masteryXp.clear();
    this.pets.clear();
    this.tutorialDone.clear();
    this.tutorialDismissed = false;
    this.slayerTask = null;
    this.slayerPoints = 0;
    this.slayerTokens = 0;
    this.slayerStreak = 0;
    this.slayerTasksDone = 0;
    this.slayerBlocks.clear();
    this.slayerUnlocks.clear();
    this.autoSlayer = true;
    this.resetTabletop();
    for (const p of this.patches) Object.assign(p, { seedId: null, growLeft: 0, auto: true });
    this.recalcBoosts();
    this.guild = null;
    this.pools.clear();
    this.actionCounts.fill(0);
    this.harvests = 0;
    this.claimedChallenges.clear();
    this.resetActiveSkills();
    this.bank.clear();
    this.bank.capacity = Bank.DefaultCapacity;
    this.equipment.clear();
    this.toolbelt.clear();
    for (const c of this.containers) c.reset();
    for (const w of this.workers) w.reset();
    this.gold = 0;
    for (const item of this.content.starterItems) this.bank.add(item.itemId, item.count);
    for (const item of this.content.starterBank) this.bank.add(item.itemId, item.count);
    for (const id of this.content.starterToolbelt) {
      const def = this.def(id);
      if (def) this.toolbelt.set(def.tool, def.id);
    }
    this.resetVitals();
    this.touch();
  }

  touch(): void {
    this.revision++;
  }

  private say(text: string): void {
    this.onMessage.emit(text);
  }

  def(id: string | null | undefined): ItemDef | null {
    return this.content.items.get(id);
  }

  getContainer(skill: SkillId): GatherContainer | null {
    const i = ContainerInfo.skills.indexOf(skill);
    return i < 0 ? null : this.containers[i];
  }

  getWorker(regionId: string, skill: SkillId): Worker | null {
    return this.workers.find(w => w.regionId === regionId && w.skill === skill) ?? null;
  }

  // ------------------------------------------------------------------ requirements

  /** Returns null if the item can be worn/used, otherwise the reason it can't. */
  requirementProblem(def: ItemDef): string | null {
    if (this.character.level < def.requiredCharacterLevel) return `Requires character level ${def.requiredCharacterLevel}.`;
    if (def.hasSkillRequirement && this.skills.level(def.requiredSkill) < def.requiredSkillLevel)
      return `Requires ${SkillInfo.name(def.requiredSkill)} level ${def.requiredSkillLevel}.`;
    if (def.requiredDefenseLevel > 1 && this.skills.level(SkillId.Defense) < def.requiredDefenseLevel)
      return `Requires Defense level ${def.requiredDefenseLevel}.`;
    return null;
  }

  meetsRequirements(def: ItemDef): boolean {
    return this.requirementProblem(def) === null;
  }

  /** Best usable tool tier of a type on the toolbelt or worn. 0 if none. */
  bestToolTier(tool: ToolType): number {
    let best = 0;
    const consider = (def: ItemDef | null) => {
      if (def && def.tool === tool && def.toolTier > best && this.meetsRequirements(def)) best = def.toolTier;
    };
    for (const def of this.equipment.worn()) consider(def);
    consider(this.toolbelt.getDef(tool));
    return best;
  }

  private containersCount(itemId: string): number {
    return this.containers.reduce((n, c) => n + c.count(itemId), 0);
  }

  /** Items an activity can use: your storage boxes and the bank. */
  availableInput(itemId: string): number {
    return this.containersCount(itemId) + this.bank.count(itemId);
  }

  /** Everything you own of an item, wherever it is (worn and toolbelt items aside). */
  countAnywhere(itemId: string): number {
    return this.containersCount(itemId) + this.bank.count(itemId);
  }

  /** Removes items from the storage boxes first, then the bank. */
  private consume(itemId: string, count: number): void {
    let left = count;
    for (const c of this.containers) {
      if (left <= 0) break;
      left -= c.remove(itemId, left);
    }
    if (left > 0) this.bank.remove(itemId, left);
  }

  levelMet(a: ActivityDef): boolean {
    return this.skills.level(a.skill) >= a.level;
  }

  /** Returns null if the activity can run now, otherwise why not. */
  runProblem(a: ActivityDef): string | null {
    if (!this.levelMet(a)) return `Requires ${SkillInfo.name(a.skill)} level ${a.level}.`;
    if (this.isTraveling) return `You're on the road to ${this.travelTarget!.name}.`;
    if (!this.availableHere(a)) return `Found in ${this.regionsFor(a).map(r => r.name).join(" or ")}.`;
    if (a.tool !== ToolType.None && this.bestToolTier(a.tool) < a.toolTier)
      return `You need ${this.content.toolTierName(a.tool, a.toolTier)} or better.`;
    for (const input of a.inputs) {
      if (this.availableInput(input.itemId) < input.count) {
        const def = this.def(input.itemId);
        return `You've run out of ${def ? def.name.toLowerCase() : input.itemId}.`;
      }
    }
    const full = this.boxProblem(a);
    if (full) return full;
    if (!a.isGathering && !a.outputs.every(o => this.bank.canAdd(o.itemId))) return "Your bank is full.";
    return null;
  }

  /** A failed attempt: lost time, ruined inputs, or (Thieving and Agility) a stun and some damage. */
  private failAttempt(a: ActivityDef): void {
    this.sessionFails++;
    switch (a.failKind) {
      case FailKind.Ruin:
        for (const input of a.inputs) this.consume(input.itemId, input.count);
        break;
      case FailKind.Caught:
        this.stunLeft = 3;
        this.hurtWhileSkilling(a, "You're caught");
        break;
      case FailKind.Fall:
        this.hurtWhileSkilling(a, "You fall");
        break;
      default:
        break;
    }
  }

  /** Damage from Thieving and Agility. If it would knock you out, you lie stunned for 15 seconds instead. */
  private hurtWhileSkilling(a: ActivityDef, what: string): void {
    const dmg = this.rng.next(1, Math.max(1, a.failDamage) + 1);
    this.playerHp -= dmg;
    this.tryAutoEat();
    if (this.playerHp <= 0) {
      this.playerHp = Math.max(1, Math.floor(this.maxHitpoints / 4));
      this.stunLeft = 15;
      this.say(`${what} and take ${dmg} damage, which knocks you out for a moment. (Keep food in the bank and auto-eat on to avoid this.)`);
    }
  }

  /** Null unless this is gathering and its storage box has no room for another haul. */
  boxProblem(a: ActivityDef): string | null {
    const box = this.outputContainer(a);
    if (box && this.containerCapacity(box) - box.total < this.outputCount(a))
      return `Your ${ContainerInfo.name(box.skill).toLowerCase()} is full (${fmt(box.total)}/${fmt(this.containerCapacity(box))}). Bank it to keep ${ContainerInfo.verb(box.skill)}.`;
    if (a.isGathering && this.hasGatherLimit(a.skill) && this.poolLeft(a.skill) <= 0) {
      const where = this.guildFor(a.skill) ? `in the ${this.guildFor(a.skill)!.name}` : "here";
      return `You've gathered all you can ${where} for now: more in ${formatDuration(this.poolRefillSeconds(a.skill))}.`
        + (this.guildFor(a.skill) ? "" : " Guilds have much bigger limits.");
    }
    return null;
  }

  /** Why your current activity is paused (a full box, or the spots are worked out), or null. */
  get pauseReason(): string | null {
    return this.currentActivity ? this.boxProblem(this.currentActivity) : null;
  }

  // ------------------------------------------------------------------ gathering limits and guilds

  hasGatherLimit(skill: SkillId): boolean {
    return GatherLimits[skill] !== undefined;
  }

  /** The guild you're in, if it's for this skill. */
  guildFor(skill: SkillId): GuildDef | null {
    return this.guild && this.guild.skill === skill ? this.guild : null;
  }

  /** Seconds of gathering allowed per 20-minute window: 10 minutes plus 3 seconds per level, times the guild's multiplier. */
  gatherLimit(skill: SkillId, guild: GuildDef | null = this.guildFor(skill)): number {
    const base = GatherLimits[skill];
    if (base === undefined) return Number.POSITIVE_INFINITY;
    const limit = base + 3 * this.skills.level(skill);
    return guild ? limit * guild.poolMultiplier : limit;
  }

  private poolKey(skill: SkillId, guild: GuildDef | null): string {
    return guild ? `${skill}:${guild.id}` : String(skill);
  }

  /** Seconds of gathering left before the spots run dry. */
  poolLeft(skill: SkillId, guild: GuildDef | null = this.guildFor(skill)): number {
    const key = this.poolKey(skill, guild);
    return this.pools.has(key) ? this.pools.get(key)! : this.gatherLimit(skill, guild);
  }

  /** Seconds until there's at least one item to gather again. */
  poolRefillSeconds(skill: SkillId): number {
    const left = this.poolLeft(skill);
    return left > 0 ? 0 : ((1 - left) * GatherWindowSeconds) / this.gatherLimit(skill);
  }

  /** Each gathered haul uses the time it took from the pool. */
  private usePool(a: ActivityDef): void {
    if (!this.hasGatherLimit(a.skill)) return;
    const guild = this.guildFor(a.skill);
    this.pools.set(this.poolKey(a.skill, guild), this.poolLeft(a.skill, guild) - this.cycleSeconds(a));
  }

  /** Pools refill fully every 20 minutes; full pools are forgotten. */
  private tickPools(seconds: number): void {
    for (const [key, value] of [...this.pools]) {
      const [skillText, guildId] = key.split(":");
      const guild = guildId ? this.content.guilds.find(g => g.id === guildId) ?? null : null;
      const limit = this.gatherLimit(Number(skillText) as SkillId, guild);
      const next = value + (limit * seconds) / GatherWindowSeconds;
      if (next >= limit) this.pools.delete(key);
      else this.pools.set(key, next);
    }
  }

  /** Null if you can enter the guild now, otherwise why not. */
  guildProblem(g: GuildDef): string | null {
    const r = this.content.regions.get(g.regionId)!;
    if (this.skills.level(g.skill) < g.level) return `Needs ${SkillInfo.name(g.skill)} ${g.level}.`;
    if (g.quest && this.questState(g.quest) !== QuestStatus.Complete)
      return `Needs the quest "${this.content.quests.get(g.quest)?.name ?? g.quest}".`;
    if (this.character.level < r.minCharacterLevel) return `${r.name} needs character level ${r.minCharacterLevel}.`;
    return null;
  }

  /** Enters a guild, travelling to its region first if needed. */
  enterGuild(id: string): boolean {
    const g = this.content.guilds.find(x => x.id === id);
    if (!g) return false;
    const problem = this.guildProblem(g);
    if (problem) {
      this.say(problem);
      return false;
    }
    if (this.region.id !== g.regionId || this.isTraveling) return this.travelTo(g.regionId, { kind: "guild", id });
    this.guild = g;
    this.say(`You enter the ${g.name}. ${SkillInfo.name(g.skill)} here: every spot, ${g.poolMultiplier}x the gathering limit and +${Math.round(g.xpBonus * 100)}% XP.`);
    this.touch();
    return true;
  }

  leaveGuild(): void {
    if (!this.guild) return;
    const g = this.guild;
    this.guild = null;
    if (this.currentActivity && !this.availableHere(this.currentActivity)) this.stopActivity(`You leave the ${g.name} and stop ${this.currentActivity.name.toLowerCase()}.`);
    else this.say(`You leave the ${g.name}.`);
    this.touch();
  }

  /** Seconds you're still stunned or knocked out from a Thieving or Agility failure. */
  get stunSeconds(): number {
    return Math.max(0, this.stunLeft);
  }

  /** True while your gathering is paused because its storage box is full. */
  get gatheringPaused(): boolean {
    return !!this.currentActivity && this.boxProblem(this.currentActivity) !== null;
  }

  canRun(a: ActivityDef): boolean {
    return this.runProblem(a) === null;
  }

  /** The storage box a gathering activity fills (null for production, which goes to the bank). */
  private outputContainer(a: ActivityDef): GatherContainer | null {
    return a.isGathering ? this.getContainer(a.skill) : null;
  }

  private outputCount(a: ActivityDef): number {
    return a.outputs.reduce((n, o) => n + o.count, 0);
  }

  containerCapacity(c: GatherContainer): number {
    return Math.floor(c.baseCapacity * (1 + this.passive(PassiveStat.ContainerCapacity)));
  }

  /** True if a gathering box can't take another haul. */
  containerFull(c: GatherContainer): boolean {
    return this.containerCapacity(c) - c.total <= 0;
  }

  /** Speed for this activity: the skill's speed times the tool bonus. */
  speedMultiplier(a: ActivityDef): number {
    let speed = this.skillSpeed(a.skill);
    if (a.tool !== ToolType.None) speed *= 1 + 0.15 * Math.max(0, this.bestToolTier(a.tool) - a.toolTier);
    return speed * (1 + this.masterySpeed(a));
  }

  /** Real seconds one cycle of this activity takes for this character. */
  cycleSeconds(a: ActivityDef): number {
    return a.seconds / this.speedMultiplier(a);
  }

  get activityProgress(): number {
    if (!this.currentActivity) return 0;
    return clamp(this.progressSeconds / this.currentActivity.seconds, 0, 1);
  }

  // ------------------------------------------------------------------ activity loop

  startActivity(activityId: string): boolean {
    const a = this.content.activities.get(activityId);
    if (!a) return false;
    if (!this.character.creationComplete) {
      this.say("Finish creating your character first (Character tab).");
      return false;
    }
    const problem = this.runProblem(a);
    if (problem) {
      this.say(problem);
      return false;
    }
    if (this.currentActivity !== a) {
      this.progressSeconds = 0;
      this.sessionAttempts = 0;
      this.sessionFails = 0;
      this.treeLogsLeft = 0;
      this.treeRespawnLeft = 0;
    }
    this.stopCombat(null);
    this.currentActivity = a;
    this.say(`You begin: ${a.name}.`);
    this.touch();
    return true;
  }

  stopActivity(reason: string | null): void {
    if (!this.currentActivity) return;
    this.currentActivity = null;
    this.progressSeconds = 0;
    if (reason) this.say(reason);
    this.touch();
  }

  /** Advances the player's activity, combat and every hired worker by real seconds. */
  tick(deltaSeconds: number): void {
    if (!(deltaSeconds > 0)) return;
    this.bonfireLeft = Math.max(0, this.bonfireLeft - deltaSeconds);
    this.identifyCooldown = Math.max(0, this.identifyCooldown - deltaSeconds);
    this.tickFamiliar(deltaSeconds);
    this.restockMarkets(deltaSeconds);
    this.tickAltar(deltaSeconds);
    this.tickFarm(deltaSeconds);
    this.tickPools(deltaSeconds);
    if (this.isTraveling) {
      this.tickWorkers(deltaSeconds);
      this.tickActiveSkills(deltaSeconds);
      this.mana = Math.min(this.maxMana, this.mana + this.manaRegen * deltaSeconds);
      const leftover = this.tickTravel(deltaSeconds);
      if (leftover > 0) this.tickHere(leftover, false);
      return;
    }
    this.tickHere(deltaSeconds, true);
    if (this.tutorialStep) this.checkTutorial();
    if (this.pendingSlayerFight) {
      this.pendingSlayerFight = false;
      if (this.slayerTask) this.goAndFight(this.slayerTask.monsterId);
    }
  }

  private tickHere(deltaSeconds: number, workers: boolean): void {
    if (!this.inCombat) {
      if (this.currentActivity && (this.hasSkillingSkill || this.autoPotions.size > 0 || this.potionBuffs.size > 0 || this.prayerDrainFor("skilling") > 0)) {
        // Small steps so skilling buffs and potions last the right time offline too.
        let left = deltaSeconds;
        while (left > 0 && this.currentActivity) {
          const step = Math.min(left, 2.0);
          this.tickActiveSkills(step);
          this.useSkillingSkills();
          this.keepPotionsUp("skilling");
          if (!this.gatheringPaused) this.drainPrayer(step, "skilling");
          this.tickPlayer(step);
          left -= step;
        }
      } else {
        this.tickActiveSkills(deltaSeconds);
        this.tickPlayer(deltaSeconds);
      }
    } else {
      this.tickPlayer(deltaSeconds);
    }
    this.tickCombat(deltaSeconds);
    if (workers) this.tickWorkers(deltaSeconds);
  }

  /** Advances your activity. Gathering waits (without losing progress) while its storage box is full. */
  private tickPlayer(deltaSeconds: number): void {
    if (!this.currentActivity || this.gatheringPaused) return;
    if (this.stunLeft > 0) {
      const stunned = Math.min(this.stunLeft, deltaSeconds);
      this.stunLeft -= stunned;
      deltaSeconds -= stunned;
      if (deltaSeconds <= 0) return;
    }
    if (this.treeRespawnLeft > 0) {
      const waited = Math.min(this.treeRespawnLeft, deltaSeconds);
      this.treeRespawnLeft -= waited;
      deltaSeconds -= waited;
      if (deltaSeconds <= 0) return;
    }
    const speed = this.speedMultiplier(this.currentActivity);
    this.progressSeconds += deltaSeconds * speed;
    let guard = 0;
    while (this.currentActivity && this.progressSeconds >= this.currentActivity.seconds && guard++ < 200000) {
      if (this.gatheringPaused) {
        this.progressSeconds = this.currentActivity.seconds;
        return;
      }
      this.progressSeconds -= this.currentActivity.seconds;
      this.completeCycle(this.currentActivity);
      if (this.treeRespawnLeft > 0) {
        // The tree fell: walking to the next one eats into the time left in this tick.
        const spare = this.progressSeconds / speed;
        const waited = Math.min(this.treeRespawnLeft, spare);
        this.treeRespawnLeft -= waited;
        this.progressSeconds -= waited * speed;
      }
    }
  }

  // ------------------------------------------------------------------ trees and bird's nests

  /** Logs left on the tree you're chopping (hidden from the player), and seconds until you reach the next tree. */
  private treeLogsLeft = 0;
  treeRespawnLeft = 0;
  static readonly TreeRespawnSeconds = 6;
  static readonly NestChance = 0.005;

  /** Woodcutting a tree (not pulling flax). */
  isTree(a: ActivityDef): boolean {
    return a.skill === SkillId.Woodcutting && a.tool === ToolType.Hatchet;
  }

  /** How many logs a tree gives before it falls: 3-6, plus 1 for every 8 levels above the tree's. */
  treeLogs(treeLevel: number): number {
    return this.rng.next(3, 7) + Math.floor(Math.max(0, this.skills.level(SkillId.Woodcutting) - treeLevel) / 8);
  }

  private chopLog(a: ActivityDef, container: GatherContainer | null): void {
    if (this.treeLogsLeft <= 0) this.treeLogsLeft = this.treeLogs(a.level);
    this.rollNest(container);
    if (--this.treeLogsLeft <= 0) {
      this.treeRespawnLeft = EmberfallGame.TreeRespawnSeconds;
      this.log("The tree falls. You move on to the next one.");
    }
  }

  private rollNest(container: GatherContainer | null): void {
    if (this.rng.nextDouble() < EmberfallGame.NestChance * (1 + this.passive(PassiveStat.RareFind))) {
      this.store("birds_nest", 1, container);
      this.say("A bird's nest falls out of the tree!");
    }
  }

  /** Searches bird's nests from the bank: mostly seeds, sometimes an uncut gem, rarely a piece of jewellery. */
  searchNests(count = 1): number {
    const n = Math.min(count, this.bank.count("birds_nest"));
    const found: string[] = [];
    for (let i = 0; i < n; i++) {
      this.bank.remove("birds_nest", 1);
      const roll = this.rng.nextDouble();
      let item: string, amount = 1;
      if (roll < 0.04) {
        const jewels = ["gold_ring", "gold_amulet", "gold_charm", "lapis_ring", "lapis_amulet", "jade_ring", "jade_charm", "garnet_ring"];
        item = jewels[this.rng.next(0, jewels.length)];
      } else if (roll < 0.2) {
        const r = this.rng.nextDouble();
        item = r < 0.6 ? "uncut_lapis" : r < 0.85 ? "uncut_jade" : r < 0.96 ? "uncut_garnet" : r < 0.995 ? "uncut_opal" : "uncut_sunstone";
      } else {
        const seeds = this.content.seeds;
        const weights = seeds.map(s => 1 / (s.level + 5));
        let pick = this.rng.nextDouble() * weights.reduce((t, w) => t + w, 0);
        let k = 0;
        while (pick > weights[k] && k < seeds.length - 1) pick -= weights[k++];
        item = seeds[k].id;
        amount = this.rng.next(1, 4);
      }
      this.store(item, amount, null);
      found.push(`${amount > 1 ? amount + " x " : ""}${this.def(item)?.name ?? item}`);
    }
    if (n > 0) this.say(`You search ${n > 1 ? n + " bird's nests" : "the bird's nest"}: ${found.join(", ")}.`);
    this.touch();
    return n;
  }

  private completeCycle(a: ActivityDef): void {
    const problem = this.runProblem(a);
    if (problem) {
      this.stopActivity(`${problem} You stop ${a.name.toLowerCase()}.`);
      return;
    }

    this.sessionAttempts++;
    if (this.rng.nextDouble() < this.failChance(a)) {
      this.failAttempt(a);
      this.touch();
      return;
    }

    const conserved = !a.isGathering && a.inputs.length > 0 && this.rng.nextDouble() < Math.min(0.8, this.conservationChance + this.masteryBonusChance(a));
    if (!conserved) for (const input of a.inputs) this.consume(input.itemId, input.count);

    const batches = a.isGathering && this.rng.nextDouble() < this.bonusYieldChance + this.masteryBonusChance(a) ? 2 : 1;
    const container = this.outputContainer(a);
    for (const output of a.outputs) this.store(output.itemId, output.count * batches, container);
    const help = this.familiarSkillHelp(a.skill).extra;
    if (help > 0 && a.outputs.length) {
      let extra = 0;
      for (let i = 0; i < batches; i++) if (this.rng.nextDouble() < help) extra++;
      if (extra > 0) this.store(a.outputs[0].itemId, a.outputs[0].count * extra, container);
    }
    if (a.gold) this.gold += Math.round(this.rng.next(a.gold[0], a.gold[1] + 1) * (1 + this.passive(PassiveStat.GoldFind) + this.repGoldBonus));
    if (!this.isTraveling) this.addRep(this.region.id, RepPerAction * batches);
    for (const x of a.extras) {
      if (this.rng.nextDouble() < x.chance * (1 + this.passive(PassiveStat.DropChance)))
        this.store(x.itemId, this.rng.next(x.min, x.max + 1), container);
    }
    if (a.skill === SkillId.Firemaking) this.bonfireLeft = 600;
    if (this.isTree(a)) this.chopLog(a, container);

    if (container && this.boxProblem(a)) this.say(this.boxProblem(a)!);
    this.actionCounts[a.skill]++;
    if (a.isGathering) this.usePool(a);
    if (a.isGathering) this.rollRareFind(a.skill);
    if (a.skill === SkillId.Mining) this.rollGem();

    const xp = a.xp * this.xpMultiplier * (1 + (this.guildFor(a.skill)?.xpBonus ?? 0) + this.houseBonus.skillXp[a.skill] + this.masteryXpBonus(a));
    this.gainMastery(a);
    this.rollPet({ kind: "skill", skill: a.skill }, this.cycleSeconds(a) / (3600 * SkillPetHours));
    const skillLevels = this.skills.addXp(a.skill, xp);
    this.onXpGained.emit(a.skill, xp);
    if (skillLevels > 0) {
      this.say(`Level up! ${SkillInfo.name(a.skill)} is now level ${this.skills.level(a.skill)}.`);
      if (this.skills.level(a.skill) >= MaxLevel)
        this.say(`You've mastered ${SkillInfo.name(a.skill)}! Claim its mastery cloak on the Skills tab.`);
    }
    this.giveCharacterXp(xp);
    this.touch();
  }

  private giveCharacterXp(xp: number): void {
    const picksBefore = this.featPicksEarned;
    const charLevels = this.character.addXp(xp * CharacterSheet.CharacterXpShare);
    if (charLevels > 0) {
      const newFeature = this.classDef?.features.find(f => f.level > this.character.level - charLevels && f.level <= this.character.level);
      this.recalcHouse(false);
      if (newFeature) this.say(`${this.classDef!.name} feature: ${newFeature.name}. ${newFeature.text}`);
      const newFeats = this.featPicksEarned - picksBefore;
      this.say(`Character level ${this.character.level}! You gained ${charLevels * CharacterSheet.PointsPerLevel} ability point(s)`
        + (newFeats > 0 ? ` and ${newFeats > 1 ? newFeats + " feats" : "a feat"} to choose (Feats tab).` : "."));
    }
  }

  private rollRareFind(skill: SkillId): void {
    const rareId = this.content.rareFind(skill);
    if (!rareId || this.rng.nextDouble() >= this.rareFindChance) return;
    this.store(rareId, 1, null);
    const def = this.def(rareId);
    this.say(`Rare find! You discover a ${def ? def.name.toLowerCase() : rareId}.`);
  }

  private rollGem(): void {
    if (this.rng.nextDouble() >= this.gemChance) return;
    const table = this.content.gemTable();
    const total = table.reduce((t, g) => t + g.weight, 0);
    let roll = this.rng.next(0, total);
    for (const g of table) {
      roll -= g.weight;
      if (roll >= 0) continue;
      this.store(g.itemId, 1, null);
      const def = this.def(g.itemId);
      this.say(`You find an ${def ? def.name.toLowerCase() : g.itemId}.`);
      return;
    }
  }

  /**
   * Gathering output goes into that skill's box (anything past its capacity is lost, so a double haul into an
   * almost-full box only half fits). Everything else goes straight to the bank.
   */
  private store(itemId: string, amount: number, container: GatherContainer | null): void {
    this.noteCollected(itemId);
    let stored = amount;
    if (container) {
      stored = Math.min(amount, Math.max(0, this.containerCapacity(container) - container.total));
      container.add(itemId, stored);
    } else {
      stored = this.bank.addUpTo(itemId, amount);
      if (stored < amount) this.say(`Your bank is full: ${amount - stored} x ${this.def(itemId)?.name.toLowerCase() ?? itemId} lost. Buy more space on the Bank tab.`);
    }
    if (stored > 0) this.onItemGained.emit(itemId, stored);
  }

  /** Simulates time spent away, up to the offline cap. Returns a readable summary, or null if nothing happened. */
  applyOfflineProgress(secondsAway: number): string | null {
    this.lastAway = null;
    if (secondsAway < 5) return null;
    const seconds = Math.min(secondsAway, this.offlineCapSeconds);
    const levelsBefore = AllSkills.map(s => this.skills.level(s));
    const killsBefore = new Map(this.kills);
    const tasksBefore = this.slayerTasksDone;
    const clearsBefore = [...this.dungeonClears.values()].reduce((t, n) => t + n, 0);
    const petsBefore = new Set(this.pets);
    const c0 = { ...this.counters }, lostBefore = this.lootLostTotal, insp0 = this.inspiration;
    const repBefore = [...this.reputation.values()].reduce((t, v) => t + v, 0);
    const items = new Map<string, number>();
    const xp = new Map<SkillId, number>();
    const offItem = this.onItemGained.on((id, n) => items.set(id, (items.get(id) ?? 0) + n));
    const offXp = this.onXpGained.on((s, x) => xp.set(s, (xp.get(s) ?? 0) + x));
    const totalBefore = this.skills.totalLevel;
    const goldBefore = this.gold;
    try {
      this.tick(seconds);
    } finally {
      offItem();
      offXp();
    }

    const kills: { id: string; n: number }[] = [];
    for (const [id, n] of this.kills) if (n > (killsBefore.get(id) ?? 0)) kills.push({ id, n: n - (killsBefore.get(id) ?? 0) });
    this.lastAway = {
      seconds, capped: secondsAway > seconds,
      xp: [...xp].map(([skill, x]) => ({ skill, xp: x, levels: this.skills.level(skill) - levelsBefore[AllSkills.indexOf(skill)] })).sort((a, b) => b.xp - a.xp),
      items: [...items].map(([id, n]) => ({ id, n })).sort((a, b) => b.n * (this.def(b.id)?.value ?? 0) - a.n * (this.def(a.id)?.value ?? 0)),
      gold: this.gold - goldBefore, kills: kills.sort((a, b) => b.n - a.n),
      slayerTasks: this.slayerTasksDone - tasksBefore,
      dungeonClears: [...this.dungeonClears.values()].reduce((t, n) => t + n, 0) - clearsBefore,
      pets: [...this.pets].filter(p => !petsBefore.has(p)),
      defeats: this.counters.defeats - c0.defeats, lootLost: this.lootLostTotal - lostBefore, lootBanks: this.counters.lootBanks - c0.lootBanks,
      summons: this.counters.summons - c0.summons, encounters: this.counters.encounters - c0.encounters,
      reputation: [...this.reputation.values()].reduce((t, v) => t + v, 0) - repBefore, inspiration: this.inspiration - insp0,
      bagAtRisk: { items: this.lootBagSize, gold: Math.floor(this.lootBagGold) },
    };
    if (items.size === 0 && xp.size === 0) {
      if (this.lastAway.gold === 0) this.lastAway = null;
      return null;
    }
    const parts: string[] = [];
    for (const [s, x] of xp) parts.push(`+${fmt(x)} ${SkillInfo.name(s)} XP`);
    for (const [id, n] of items) parts.push(`${n} x ${this.def(id)?.name ?? id}`);
    const goldChange = this.gold - goldBefore;
    if (goldChange >= 1) parts.push(`+${fmt(goldChange)} gold`);
    else if (goldChange <= -1) parts.push(`${fmt(-goldChange)} gold spent`);
    if (this.lastAway.defeats > 0) parts.push(`beaten ${this.lastAway.defeats} time${this.lastAway.defeats > 1 ? "s" : ""} (${fmt(this.lastAway.lootLost)} gold of loot lost)`);
    const levelsGained = this.skills.totalLevel - totalBefore;
    let tail = levelsGained > 0 ? ` (+${levelsGained} skill levels)` : "";
    if (secondsAway > seconds) tail += ` Your offline cap is ${formatDuration(this.offlineCapSeconds)} (Endurance raises it).`;
    return `While you were away (${formatDuration(seconds)}): ${parts.join(", ")}${tail}`;
  }

  // ------------------------------------------------------------------ character

  increaseAbility(a: Ability): boolean {
    const ok = this.character.increase(a);
    if (ok) this.touch();
    return ok;
  }

  decreaseAbility(a: Ability): boolean {
    const ok = this.character.decrease(a);
    if (ok) this.touch();
    return ok;
  }

  confirmAbilities(): void {
    const wasCreation = !this.character.creationComplete;
    if (!this.character.confirm()) return;
    this.say(wasCreation ? `${this.character.name} is ready for adventure.` : "Ability points spent.");
    this.resetVitalsIfIdle();
    this.touch();
  }

  resetPendingAbilities(): void {
    this.character.clearPending();
    this.touch();
  }

  rename(name: string): void {
    name = (name ?? "").trim();
    if (name.length === 0 || name.length > 20) return;
    this.character.name = name;
    this.touch();
  }

  private resetVitalsIfIdle(): void {
    if (!this.inCombat) this.resetVitals();
  }

  // ================================================================== derived stats

  equipmentBonus(a: Ability): number {
    return this.equipment.worn().reduce((t, d) => t + (this.gearActive(d) ? d.bonus(a) : 0), 0);
  }

  effectiveScore(a: Ability): number {
    return this.character.baseScore(a) + this.equipmentBonus(a) + this.passiveInt(a as number as PassiveStat);
  }

  /** Total of a stat from your feats, running potions and active blessings. */
  passive(s: PassiveStat): number {
    if (this.equipment.version * 1000 + this.attuneVersion !== this.gearVersion) this.recalcGear();
    return this.feats.value(s) + this.boostTotals[s] + this.gearMods[s] + this.houseBonus.stats[s];
  }

  /** Stat bonuses from worn imbued jewellery, recomputed whenever equipment changes. */
  private gearMods: number[] = new Array(PassiveStatCount).fill(0);
  private gearVersion = -1;

  private recalcGear(): void {
    this.gearVersion = this.equipment.version * 1000 + this.attuneVersion;
    this.gearMods.fill(0);
    for (const d of this.equipment.worn()) if (this.gearActive(d)) for (const m of d.mods ?? []) this.gearMods[m.stat] += m.value;
  }

  passiveInt(s: PassiveStat): number {
    return Math.round(this.passive(s));
  }

  /** Recomputes potion and blessing bonuses after one starts or stops. */
  private recalcBoosts(): void {
    this.boostTotals.fill(0);
    for (const id of this.potionBuffs.keys()) for (const m of this.potionDef(id)?.mods ?? []) this.boostTotals[m.stat] += m.value;
    const grace = this.altarGraceLeft > 0 ? 1 + Altar.boost(this.altarGraceTier) : 1;
    if (this.prayerPoints > 0) for (const id of this.activeBlessings) for (const m of this.blessingDef(id)?.mods ?? []) this.boostTotals[m.stat] += m.value * grace;
  }

  private static styleDamageStat(style: CombatStyle): PassiveStat {
    switch (style) {
      case CombatStyle.Ranged: return PassiveStat.ArcheryDamage;
      case CombatStyle.Magic: return PassiveStat.SpellDamage;
      default: return PassiveStat.MeleeDamage;
    }
  }

  /** Multiplier on all damage you deal: passives, Glass Cannon and Hunter's Mark. */
  get damageMultiplier(): number {
    return (1 + this.passive(PassiveStat.DamagePct))
      * (this.feats.has(PassiveStat.KsGlassCannon) ? 1.4 : 1)
      * (this.isActive(ActiveSkills.HuntersMark) ? 1.2 : 1)
      * (this.maskActive ? 1.1 : 1)
      * (1 + (this.combatTarget ? this.monsterLore(this.combatTarget) : 0))
      * (hasDot(this.playerDots, DotKind.Poison) ? 1 - DotEffects.poisonWeaken : 1);
  }

  /** Monster lore: +1% damage against a monster per 100 of it you've killed (elites count), up to +10%. */
  monsterLore(m: MonsterDef): number {
    return Math.min(0.1, Math.floor(this.killCount(m.eliteOf ?? m.id) / 100) * 0.01);
  }

  /** Wearing the Slayer's mask while fighting your task. */
  private get maskActive(): boolean {
    const head = this.equipment.get(EquipSlot.Head);
    return (head === "slayers_mask" || head === "slayer_helm") && !!this.combatTarget && this.isOnTask(this.combatTarget);
  }

  mod(a: Ability): number {
    return AbilityInfo.modifier(this.effectiveScore(a));
  }

  private gearDefense(): number {
    return this.equipment.worn().reduce((t, d) => t + d.defense, 0);
  }

  static proficiency(skillLevel: number): number {
    return 2 + Math.floor(skillLevel / 10);
  }

  get maxHitpoints(): number {
    const base = 40 + 4 * this.character.level + 5 * (this.skills.level(SkillId.Vitality) - 1)
      + 10 * this.mod(Ability.Constitution) + 5 * this.mod(Ability.Endurance);
    return Math.max(10, Math.round(base * (1 + this.passive(PassiveStat.MaxHpPct)) * (this.feats.has(PassiveStat.KsGlassCannon) ? 0.75 : 1)));
  }

  get maxMana(): number {
    const base = 20 + 3 * this.skills.level(SkillId.Magic) + 10 * this.spellMod;
    return Math.max(10, Math.round(base * (1 + this.passive(PassiveStat.ManaPct))
      * (this.feats.has(PassiveStat.KsArcaneOverflow) ? 2 : 1) * (this.feats.has(PassiveStat.KsGracefulPlate) ? 0.85 : 1)));
  }

  get manaRegen(): number {
    return Math.max(0.2, 0.5 + 0.05 * this.skills.level(SkillId.Magic) + 0.25 * this.mod(Ability.Wisdom) + this.passive(PassiveStat.ManaRegen));
  }

  /** Heaviest armour category worn. */
  get heaviestArmour(): ArmourWeight {
    let w: ArmourWeight = ArmourWeight.None;
    for (const d of this.equipment.worn()) if (d.weight > w) w = d.weight;
    return w;
  }

  /** Pieces of heavy armour worn. Each costs -1 to spell attacks and spell save DC. */
  get heavyArmourPieces(): number {
    if (this.feats.has(PassiveStat.KsGracefulPlate)) return 0;
    return this.equipment.worn().filter(d => d.weight === ArmourWeight.Heavy).length;
  }

  /** Most DEX can add to AC: +3 in robes or no armour, +2 in leathers, 0 in any heavy armour. */
  get dexCapForAC(): number {
    if (this.feats.has(PassiveStat.KsGracefulPlate)) return 3;
    switch (this.heaviestArmour) {
      case ArmourWeight.Heavy: return 0;
      case ArmourWeight.Medium: return 2;
      default: return 3;
    }
  }

  /** Armor Class: 10 + DEX (capped by armour) + gear defense / 6 + Defense level / 10 + passives. */
  get armorClass(): number {
    return 10 + Math.min(this.dexCapForAC, this.mod(Ability.Dexterity)) + Math.floor(this.gearDefense() / 6)
      + Math.floor(this.skills.level(SkillId.Defense) / 10) + this.passiveInt(PassiveStat.ArmorClass)
      + (this.isActive(ActiveSkills.Shield) ? 5 : 0) + (this.unarmedStance === 2 ? 2 : 0) - this.curseStacks
      - (hasDot(this.playerDots, DotKind.Puncture)?.stacks ?? 0) * DotEffects.punctureAc
      // Mage Armour: casting without heavy armour on.
      + (this.style === CombatStyle.Magic && this.heaviestArmour !== ArmourWeight.Heavy ? 3 : 0)
      + (this.spellBuffUp("shield_of_faith") ? 2 : 0);
  }

  /** Saving throw bonus: ability modifier + Defense proficiency. */
  saveBonus(a: Ability): number {
    return this.mod(a) + EmberfallGame.proficiency(this.skills.level(SkillId.Defense)) + this.passiveInt(PassiveStat.SavingThrows);
  }

  get weapon(): ItemDef | null {
    return this.equipment.getDef(EquipSlot.MainHand);
  }

  /** No weapon in your main hand (a tool doesn't count): you fight with fists and feet. */
  get isUnarmed(): boolean {
    const w = this.weapon;
    return !w || w.style === CombatStyle.None;
  }

  /** Whose stances apply: your weapon's style, or CombatStyle.None (Strike, Kick, Block) when unarmed. */
  get stanceStyle(): CombatStyle {
    return this.isUnarmed ? CombatStyle.None : this.style;
  }

  /** The unarmed stance in use, or -1 if you're holding a weapon. 0 Strike, 1 Kick, 2 Block. */
  get unarmedStance(): number {
    return this.isUnarmed ? this.stances[CombatStyle.None] : -1;
  }

  /** Your combat style comes from your main-hand weapon (unarmed or a tool = Melee). */
  get style(): CombatStyle {
    const w = this.weapon;
    return !w || w.style === CombatStyle.None ? CombatStyle.Melee : w.style;
  }

  private styleLevel(style: CombatStyle): number {
    return this.skills.level(CombatStyles.skill(style));
  }

  /** Attack roll bonus: proficiency (2 + level/10) + ability modifier + weapon tier. */
  /** The ability that powers a style: Strength for melee, or Dexterity with a finesse weapon (or a monk's martial arts) if better. */
  private styleMod(style: CombatStyle): number {
    if (style === CombatStyle.Magic) return this.spellMod;
    const m = this.mod(CombatStyles.governingAbility(style));
    return style === CombatStyle.Melee && this.finesseActive ? Math.max(m, this.mod(Ability.Dexterity)) : m;
  }

  /** Finesse: a finesse weapon, or a monk's unarmed strikes and any melee weapon that isn't heavy. */
  get finesseActive(): boolean {
    const w = this.weapon;
    const melee = !w || w.style === CombatStyle.Melee || w.style === CombatStyle.None;
    if (!melee) return false;
    if (this.classId === "monk") return !w || !hasProp(w, "heavy");
    return !!w && hasProp(w, "finesse");
  }

  toHit(style: CombatStyle): number {
    const w = this.weapon;
    const weaponTier = w && w.style === style ? w.tier : 0;
    let bonus = EmberfallGame.proficiency(this.styleLevel(style)) + this.styleMod(style) + weaponTier
      + this.passiveInt(PassiveStat.AccuracyAll);
    // Small folk struggle with heavy weapons.
    if ((this.ancestryId === "halfling" || this.ancestryId === "gnome") && w && w.style === style && hasProp(w, "heavy")) bonus -= 2;
    if (style === CombatStyle.Magic) bonus -= this.heavyArmourPieces;
    if (style === CombatStyle.Melee && this.unarmedStance === 0) bonus += 2;
    if (this.maskActive) bonus += 2;
    return bonus;
  }

  /** Flat damage: ability modifier + level/10 (Strength for melee) + gear power/4 + passives. */
  damageBonus(style: CombatStyle): number {
    let power = 0;
    for (const def of this.equipment.worn()) {
      const matches = style === CombatStyle.Magic ? def.style === CombatStyle.Magic
        : style === CombatStyle.Ranged ? def.ranged
        : !def.ranged && def.style !== CombatStyle.Magic;
      if (matches) power += def.attack;
    }
    const damageLevel = style === CombatStyle.Melee ? this.skills.level(SkillId.Strength) : this.styleLevel(style);
    const rage = style === CombatStyle.Melee && this.isActive(ActiveSkills.Rage) ? 2 + Math.floor(this.skills.level(SkillId.Strength) / 30) : 0;
    return this.styleMod(style) + Math.floor(damageLevel / 10) + Math.floor(power / 4)
      + this.passiveInt(EmberfallGame.styleDamageStat(style)) + rage + (style === CombatStyle.Melee && this.unarmedStance === 1 ? 1 : 0);
  }

  /** Arcane Ward's remaining hit points. */
  wardHp = 0;

  /** Your spellcasting ability: Charisma for bards, warlocks and paladins, Wisdom for clerics, rangers and monks, otherwise Intelligence. */
  get spellAbility(): Ability {
    if (["bard", "warlock", "paladin"].includes(this.classId)) return Ability.Charisma;
    if (["cleric", "ranger", "monk"].includes(this.classId)) return Ability.Wisdom;
    return Ability.Intelligence;
  }

  get spellMod(): number {
    return this.mod(this.spellAbility);
  }

  get spellSaveDC(): number {
    return 8 + EmberfallGame.proficiency(this.skills.level(SkillId.Magic)) + this.spellMod - this.heavyArmourPieces
      + this.passiveInt(PassiveStat.SpellDC);
  }

  get damageReduction(): number {
    return clamp(0.01 * this.mod(Ability.Constitution) + this.passive(PassiveStat.DamageReduction) + (this.unarmedStance === 2 ? 0.1 : 0)
      + (this.spellBuffUp("stoneskin") ? 0.15 : 0), 0, 0.6);
  }

  get evasion(): number {
    if (this.feats.has(PassiveStat.KsUnwavering) || hasDot(this.playerDots, DotKind.Sear)) return 0;
    return clamp(0.02 * this.mod(Ability.Agility) + this.passive(PassiveStat.Evasion) + (this.isActive(ActiveSkills.PatientDefense) ? 0.3 : 0), 0, 0.6);
  }

  get attackSpeed(): number {
    return Math.max(0.5, 1 + 0.03 * this.mod(Ability.Agility) + this.passive(PassiveStat.AttackSpeed) + (this.spellBuffUp("haste") ? 0.3 : 0));
  }

  /** How many d20 faces crit: 1 (20 only), +1 per Perception modifier, up to 5 (16-20). */
  get critRange(): number {
    return Math.max(1, Math.min(5, 1 + this.mod(Ability.Perception)));
  }

  get critChance(): number {
    return this.critRange * 0.05;
  }

  get critDamage(): number {
    return Math.max(1.5, 2.0 + 0.1 * this.mod(Ability.Luck) + this.passive(PassiveStat.CritDamage));
  }

  get combatLevel(): number {
    const melee = Math.floor((this.skills.level(SkillId.Attack) + this.skills.level(SkillId.Strength)) / 2);
    const best = Math.max(melee, this.skills.level(SkillId.Archery), this.skills.level(SkillId.Magic));
    return Math.max(1, Math.floor((best + this.skills.level(SkillId.Defense) + this.skills.level(SkillId.Vitality)) / 3)
      + Math.floor(this.character.level / 4));
  }

  skillSpeed(skill: SkillId): number {
    let speed = 1 + 0.04 * this.mod(SkillInfo.governingAbility(skill)) + 0.015 * this.mod(Ability.Agility)
      + this.agilitySpeedBonus;
    const category = SkillInfo.category(skill);
    if (category === SkillCategory.Gathering) {
      speed += this.passive(PassiveStat.GatherSpeed);
      if (this.feats.has(PassiveStat.KsPatientGatherer)) speed -= 0.2;
    } else if (category === SkillCategory.Production) {
      speed += this.passive(PassiveStat.ProductionSpeed);
      if (this.feats.has(PassiveStat.KsMasterArtisan)) speed -= 0.15;
      if (this.isActive(ActiveSkills.ArtisansFocus)) speed += 0.5;
    }
    speed += this.houseBonus.skillSpeed[skill];
    speed += this.familiarSkillHelp(skill).speed;
    return Math.max(0.5, speed);
  }

  /** Every Agility level: +0.15% speed on all skilling (about +15% at 99). */
  get agilitySpeedBonus(): number {
    return 0.0015 * (this.skills.level(SkillId.Agility) - 1);
  }

  get xpMultiplier(): number {
    return Math.max(0.5, 1 + 0.03 * this.mod(Ability.Wisdom) + this.passive(PassiveStat.XpPct) + (this.bonfireLeft > 0 ? 0.03 : 0));
  }

  /** Chance this attempt fails: the method's base chance at its level requirement, falling to 0 over failSpan levels. Luck helps a little. */
  failChance(a: ActivityDef): number {
    if (a.failBase <= 0) return 0;
    const over = this.skills.level(a.skill) - a.level;
    const f = a.failBase * clamp(1 - over / a.failSpan, 0, 1) * Math.max(0.5, 1 - 0.03 * this.mod(Ability.Luck)) * (1 - this.masteryLevel(a) / 150);
    return clamp(f, 0, 0.95);
  }

  get bonusYieldChance(): number {
    if (this.isActive(ActiveSkills.BountifulHarvest)) return 1;
    return Math.max(0, 0.02 * this.mod(Ability.Luck) + this.passive(PassiveStat.YieldChance) + (this.feats.has(PassiveStat.KsPatientGatherer) ? 0.25 : 0));
  }

  get conservationChance(): number {
    return Math.min(0.75, Math.max(0, 0.02 * this.mod(Ability.Luck) + this.passive(PassiveStat.SaveMaterials)
      + (this.feats.has(PassiveStat.KsMasterArtisan) ? 0.25 : 0)));
  }

  get rareFindChance(): number {
    return EmberfallGame.BaseRareFindChance * Math.max(0.25, 1 + 0.15 * this.mod(Ability.Perception)) * (1 + this.passive(PassiveStat.RareFind));
  }

  get gemChance(): number {
    return EmberfallGame.BaseGemChance * Math.max(0.25, 1 + 0.15 * this.mod(Ability.Perception)) * (1 + this.passive(PassiveStat.RareFind));
  }

  get offlineCapSeconds(): number {
    return Math.max(4, EmberfallGame.BaseOfflineHours + EmberfallGame.OfflineHoursPerEndurance * this.mod(Ability.Endurance)
      + this.passive(PassiveStat.OfflineHours)) * 3600;
  }

  // ================================================================== items and equipment

  private slotsToClear(def: ItemDef): EquipSlot[] {
    const list: EquipSlot[] = [];
    const current = this.equipment.getStack(def.slot);
    const merge = def.stackable && !isEmpty(current) && current.itemId === def.id;
    if (!isEmpty(current) && !merge) list.push(def.slot);
    if (def.twoHanded && !this.equipment.isEmpty(EquipSlot.OffHand)) list.push(EquipSlot.OffHand);
    if (def.slot === EquipSlot.OffHand) {
      const main = this.equipment.getDef(EquipSlot.MainHand);
      if (main && main.twoHanded) list.push(EquipSlot.MainHand);
    }
    return list;
  }

  private canWear(def: ItemDef | null): def is ItemDef {
    if (!def || !def.isEquippable) {
      this.say("You can't wear that.");
      return false;
    }
    const problem = this.requirementProblem(def);
    if (problem) {
      this.say(problem);
      return false;
    }
    return true;
  }

  private putOn(def: ItemDef, count: number): void {
    const current = this.equipment.getStack(def.slot);
    if (def.stackable && !isEmpty(current) && current.itemId === def.id) count += current.count;
    this.equipment.set(def.slot, stack(def.id, def.stackable ? count : 1));
  }

  /** Wears an item from the bank by id (the whole stack for arrows). */
  equipItem(itemId: string): boolean {
    const i = this.bank.indexOf(itemId);
    if (i < 0) {
      this.say("You don't have that in your bank.");
      return false;
    }
    return this.equipFromBank(i);
  }

  equipFromBank(bankIndex: number): boolean {
    if (bankIndex < 0 || bankIndex >= this.bank.usedSlots) return false;
    const s = this.bank.get(bankIndex);
    const def = this.def(s.itemId);
    if (!this.canWear(def)) return false;
    const clear = this.slotsToClear(def);
    const stuck = clear.find(slot => this.isCursedId(this.equipment.get(slot)));
    if (stuck !== undefined) {
      this.say(`Your ${this.equipment.getDef(stuck)!.name.toLowerCase()} won't come off. Remove the curse first.`);
      return false;
    }
    for (const slot of clear) {
      if (!this.bank.canAdd(this.equipment.get(slot)!)) {
        this.say("Your bank is full.");
        return false;
      }
    }
    const count = def.stackable ? s.count : 1;
    this.bank.remove(def.id, count);
    for (const slot of clear) {
      const t = this.equipment.take(slot);
      this.bank.add(t.itemId, t.count);
    }
    this.putOn(def, count);
    this.autoAttune(def);
    this.clampVitals();
    this.touch();
    return true;
  }

  /** Takes off an item; it goes to the bank. */
  unequip(slot: EquipSlot): boolean {
    const s = this.equipment.getStack(slot);
    if (isEmpty(s)) return false;
    if (this.isCursedId(s.itemId)) {
      this.say(`Your ${this.def(s.itemId)?.name.toLowerCase()} won't come off. Remove the curse first (${RemoveCursePrayer} prayer points).`);
      return false;
    }
    if (!this.bank.add(s.itemId, s.count)) {
      this.say("Your bank is full.");
      return false;
    }
    this.equipment.take(slot);
    this.clampVitals();
    this.touch();
    return true;
  }

  private canBelt(def: ItemDef | null): def is ItemDef {
    if (!def || def.tool === ToolType.None) {
      this.say("Only gathering tools go on the toolbelt.");
      return false;
    }
    const current = this.toolbelt.getDef(def.tool);
    if (current && current.toolTier >= def.toolTier) {
      this.say(`Your toolbelt already has a ${current.name.toLowerCase()}.`);
      return false;
    }
    return true;
  }

  addToToolbeltFromBank(bankIndex: number): boolean {
    if (bankIndex < 0 || bankIndex >= this.bank.usedSlots) return false;
    const def = this.def(this.bank.get(bankIndex).itemId);
    if (!this.canBelt(def)) return false;
    const current = this.toolbelt.getDef(def.tool);
    this.bank.remove(def.id, 1);
    if (current) this.bank.add(current.id, 1);
    this.toolbelt.set(def.tool, def.id);
    this.say(`You add the ${def.name.toLowerCase()} to your toolbelt.`);
    this.touch();
    return true;
  }

  addToToolbeltFromEquipment(slot: EquipSlot): boolean {
    const def = this.equipment.getDef(slot);
    if (!this.canBelt(def)) return false;
    const current = this.toolbelt.getDef(def.tool);
    this.equipment.take(slot);
    if (current) this.equipment.set(slot, stack(current.id, 1));
    this.toolbelt.set(def.tool, def.id);
    this.say(`You add the ${def.name.toLowerCase()} to your toolbelt.`);
    this.touch();
    return true;
  }

  /** Takes a tool off the toolbelt into the bank. */
  takeFromToolbelt(type: ToolType): boolean {
    const id = this.toolbelt.get(type);
    if (!id) return false;
    if (!this.bank.add(id, 1)) {
      this.say("Your bank is full.");
      return false;
    }
    this.toolbelt.set(type, null);
    this.touch();
    return true;
  }

  /** Banks everything in every storage box. Returns how many kinds of item moved. */
  depositAll(): number {
    let moved = 0;
    for (const c of this.containers) moved += this.emptyContainerToBank(c);
    if (moved > 0) {
      this.say("You bank everything in your storage boxes.");
      this.touch();
    }
    return moved;
  }

  moveBank(from: number, to: number): void {
    this.bank.move(from, to);
    this.touch();
  }

  sortBank(): void {
    this.bank.sort();
    this.touch();
  }

  examine(itemId: string): void {
    const def = this.def(itemId);
    if (def) this.say(`${def.name}: ${def.description}`);
  }

  ownsItem(itemId: string): boolean {
    if (this.countAnywhere(itemId) > 0) return true;
    return AllEquipSlots.some(slot => this.equipment.get(slot) === itemId);
  }

  canClaimSkillcape(skill: SkillId): boolean {
    return this.skills.level(skill) >= MaxLevel && !this.ownsItem(GameContent.skillcapeId(skill));
  }

  claimSkillcape(skill: SkillId): boolean {
    if (!this.canClaimSkillcape(skill)) return false;
    const id = GameContent.skillcapeId(skill);
    this.bank.add(id, 1);
    this.say(`You claim the ${SkillInfo.name(skill)} mastery cloak. Congratulations!`);
    this.touch();
    return true;
  }

  // ================================================================== economy, feats, travel, containers, workers

  get sellMultiplier(): number {
    return Math.max(0.5, 1 + 0.02 * this.mod(Ability.Charisma) + this.passive(PassiveStat.SellPrice));
  }

  sellPrice(def: ItemDef | null): number {
    return def ? Math.max(1, Math.floor(def.value * this.sellMultiplier)) : 0;
  }

  sell(bankIndex: number, amount: number): number {
    if (bankIndex < 0 || bankIndex >= this.bank.usedSlots || amount <= 0) return 0;
    const s = this.bank.get(bankIndex);
    const def = this.def(s.itemId);
    if (!def) return 0;
    const sold = this.bank.remove(def.id, Math.min(amount, s.count));
    const earned = sold * this.sellPrice(def);
    this.gold += earned;
    this.say(`Sold ${fmt(sold)} x ${def.name} for ${fmt(earned)} gold.`);
    this.touch();
    return earned;
  }

  // ------------------------------------------------------------------ feats

  /** Feats earned so far: one at creation, one every 5 character levels, one per completed boss quest. */
  get featPicksEarned(): number {
    return 1 + Math.floor(this.character.level / EmberfallGame.FeatEveryLevels) + this.questFeats;
  }

  get featPicksLeft(): number {
    return Math.max(0, this.featPicksEarned - this.feats.count);
  }

  /** The character level that gives the next feat, or 0 past the last one. */
  get nextFeatLevel(): number {
    const next = (Math.floor(this.character.level / EmberfallGame.FeatEveryLevels) + 1) * EmberfallGame.FeatEveryLevels;
    return next <= MaxLevel ? next : 0;
  }

  /** Each prerequisite of a feat and whether you meet it. */
  featRequirements(f: FeatDef): { text: string; met: boolean }[] {
    const p = f.prereqs;
    const out: { text: string; met: boolean }[] = [];
    if (p.characterLevel) out.push({ text: `Character level ${p.characterLevel}`, met: this.character.level >= p.characterLevel });
    for (const [a, v] of p.abilities ?? []) out.push({ text: `${AbilityInfo.shortName(a)} ${v}`, met: this.character.baseScore(a) >= v });
    for (const [sk, v] of p.skills ?? []) out.push({ text: `${SkillInfo.name(sk)} ${v}`, met: this.skills.level(sk) >= v });
    for (const id of p.feats ?? []) out.push({ text: this.content.feats.get(id)?.name ?? id, met: this.feats.hasFeat(id) });
    return out;
  }

  /** Null if you can take the feat now, otherwise why not. */
  featProblem(id: string): string | null {
    const f = this.content.feats.get(id);
    if (!f) return "Unknown feat.";
    if (this.feats.hasFeat(id)) return "You already have it.";
    if (!this.character.creationComplete) return "Finish creating your character first.";
    const missing = this.featRequirements(f).filter(r => !r.met).map(r => r.text);
    if (missing.length > 0) return `Requires ${missing.join(", ")}.`;
    if (this.featPicksLeft <= 0)
      return this.nextFeatLevel > 0 ? `Your next feat comes at character level ${this.nextFeatLevel}.` : "You have no feats left to choose.";
    return null;
  }

  takeFeat(id: string): boolean {
    const problem = this.featProblem(id);
    if (problem) {
      this.say(problem);
      return false;
    }
    const f = this.content.feats.get(id)!;
    this.feats.add(id);
    const effects = FeatInfo.effects(f);
    this.say(`New feat: ${f.name}. ${effects.join(" ")}${f.activeSkillId ? " It's used automatically; switch it to manual on the Combat tab." : ""}`);
    this.clampVitals();
    this.touch();
    return true;
  }

  /** Gold to swap a feat back out for a new choice. */
  get featRetrainCost(): number {
    return 50 * Math.max(1, this.character.level);
  }

  /** Null if the feat can be retrained, otherwise why not. */
  retrainProblem(id: string): string | null {
    if (!this.feats.hasFeat(id)) return "You don't have that feat.";
    const dependent = this.feats.taken.map(t => this.content.feats.get(t)!).find(t => t.prereqs.feats?.includes(id));
    if (dependent) return `${dependent.name} needs it. Retrain that first.`;
    if (this.gold < this.featRetrainCost) return `Retraining a feat costs ${fmt(this.featRetrainCost)} gold.`;
    return null;
  }

  /** Gives a feat back (for gold) so you can choose again. */
  retrainFeat(id: string): boolean {
    const problem = this.retrainProblem(id);
    if (problem) {
      this.say(problem);
      return false;
    }
    const f = this.content.feats.get(id)!;
    this.gold -= this.featRetrainCost;
    this.feats.remove(id);
    if (f.activeSkillId) {
      this.buffs.delete(f.activeSkillId);
      if (f.activeSkillId === ActiveSkills.BrutalStrike || f.activeSkillId === ActiveSkills.DivineSmite
        || f.activeSkillId === ActiveSkills.StunningStrike || f.activeSkillId === ActiveSkills.SneakAttack || f.activeSkillId === ActiveSkills.Rend) this.pendingStrikes.delete(f.activeSkillId);
    }
    this.clampVitals();
    this.say(`You unlearn ${f.name}. Choose a new feat on the Feats tab.`);
    this.touch();
    return true;
  }

  // ------------------------------------------------------------------ travel

  get isTraveling(): boolean {
    return this.travelTarget !== null;
  }

  /** Null if you can travel there, otherwise why not. */
  regionProblem(r: RegionDef): string | null {
    if (this.character.level < r.minCharacterLevel) return `${r.name} needs character level ${r.minCharacterLevel}.`;
    return null;
  }

  travelSecondsTo(r: RegionDef): number {
    return this.content.regions.travelSeconds(this.region, r) * this.travelMultiplier;
  }

  /** Map table and portal focus: shorter journeys (never below 40% of the walk). */
  get travelMultiplier(): number {
    return Math.max(0.4, 1 - this.houseBonus.travel);
  }

  /** Sets off for a region. Optionally starts an activity or a fight on arrival. */
  travelTo(regionId: string, after: { kind: "activity" | "combat" | "guild" | "dungeon"; id: string } | null = null): boolean {
    const r = this.content.regions.get(regionId);
    if (!r) return false;
    if (!this.character.creationComplete) {
      this.say("Finish creating your character first (Character tab).");
      return false;
    }
    const problem = this.regionProblem(r);
    if (problem) {
      this.say(problem);
      return false;
    }
    if (r === this.region && !this.isTraveling) {
      this.afterTravel = null;
      if (after) this.startAfterTravel(after);
      return true;
    }
    this.stopActivity(null);
    this.stopCombat(null);
    this.guild = null;
    this.travelTarget = r;
    this.travelTotal = this.travelSecondsTo(r);
    this.travelLeft = this.travelTotal;
    this.afterTravel = after;
    this.encounterAt = this.travelTotal >= MinEncounterTrip && this.rng.nextDouble() < EncounterChance
      ? this.travelTotal * (0.15 + 0.7 * this.rng.nextDouble()) : -1;
    this.say(`You set off for ${r.name} (${Math.round(this.travelTotal)}s).`);
    this.touch();
    return true;
  }

  /** Turns back: you stay where you were. */
  cancelTravel(): void {
    if (!this.travelTarget) return;
    this.travelTarget = null;
    this.travelLeft = 0;
    this.travelTotal = 0;
    this.afterTravel = null;
    this.touch();
  }

  get travelProgress(): number {
    return this.isTraveling && this.travelTotal > 0 ? clamp(1 - this.travelLeft / this.travelTotal, 0, 1) : 0;
  }

  /** Advances travel; returns the seconds left over after arriving (0 if still on the road). */
  private tickTravel(seconds: number): number {
    if (!this.travelTarget) return seconds;
    this.travelLeft -= seconds;
    if (this.encounterAt >= 0 && this.travelLeft <= this.encounterAt) {
      this.encounterAt = -1;
      this.roadEncounter();
    }
    if (this.travelLeft > 0) return 0;
    const leftover = -this.travelLeft;
    const after = this.afterTravel;
    this.region = this.travelTarget;
    this.travelTarget = null;
    this.travelLeft = 0;
    this.travelTotal = 0;
    this.afterTravel = null;
    this.say(`You arrive in ${this.region.name}.`);
    if (after) this.startAfterTravel(after);
    this.touch();
    return leftover;
  }

  private startAfterTravel(after: { kind: "activity" | "combat" | "guild" | "dungeon"; id: string }): void {
    if (after.kind === "activity") this.startActivity(after.id);
    else if (after.kind === "guild") this.enterGuild(after.id);
    else if (after.kind === "dungeon") this.enterDungeon(after.id);
    else this.startCombat(after.id);
  }

  /** Regions where you can do this gathering activity; empty if it works anywhere. */
  regionsFor(a: ActivityDef): RegionDef[] {
    return this.content.regions.regionsFor(a.id);
  }

  /** True if the activity can be done where you are. */
  availableHere(a: ActivityDef): boolean {
    if (!this.isTraveling && a.isGathering && this.guildFor(a.skill)) return true;
    const regions = this.regionsFor(a);
    return regions.length === 0 || regions.includes(this.region);
  }

  monsterRegion(m: MonsterDef): RegionDef | null {
    return this.content.regions.byDisplayName(m.area);
  }

  /** The closest region you can reach that has this activity, or null. */
  nearestRegionFor(a: ActivityDef): RegionDef | null {
    let best: RegionDef | null = null;
    for (const r of this.regionsFor(a)) {
      if (this.regionProblem(r)) continue;
      if (!best || Math.abs(r.index - this.region.index) < Math.abs(best.index - this.region.index)) best = r;
    }
    return best;
  }

  /** Starts an activity, travelling first if it's found elsewhere. */
  goAndStartActivity(activityId: string): boolean {
    const a = this.content.activities.get(activityId);
    if (!a) return false;
    if (this.availableHere(a) && !this.isTraveling) return this.startActivity(activityId);
    const r = this.nearestRegionFor(a);
    if (!r) {
      this.say(`${a.name} is only found in ${this.regionsFor(a).map(x => x.name).join(" or ")}, which you can't reach yet.`);
      return false;
    }
    if (!this.levelMet(a)) {
      this.say(`Requires ${SkillInfo.name(a.skill)} level ${a.level}.`);
      return false;
    }
    return this.travelTo(r.id, { kind: "activity", id: activityId });
  }

  /** Starts a fight, travelling to the monster's region first if needed. */
  goAndFight(monsterId: string): boolean {
    const m = this.content.monsters.get(monsterId);
    if (!m) return false;
    const r = this.monsterRegion(m);
    if (!r || (r === this.region && !this.isTraveling)) return this.startCombat(monsterId);
    const problem = this.lockReason(m) ?? this.slayerFightProblem(m);
    if (problem) {
      this.say(problem);
      return false;
    }
    return this.travelTo(r.id, { kind: "combat", id: monsterId });
  }

  nextContainerTier(c: GatherContainer): ContainerTierDef | null {
    return c.tier >= ContainerInfo.MaxTier ? null : ContainerInfo.getTier(c.tier + 1);
  }

  /** Null if the next tier can be crafted now, otherwise why not. */
  craftContainerProblem(c: GatherContainer): string | null {
    const next = this.nextContainerTier(c);
    if (!next) return "Fully upgraded.";
    if (this.skills.level(SkillId.Smithing) < next.smithingLevel || this.skills.level(SkillId.Woodcutting) < next.woodcuttingLevel)
      return `Needs Smithing ${next.smithingLevel} and Woodcutting ${next.woodcuttingLevel}.`;
    for (const m of next.materials) {
      if (this.countAnywhere(m.itemId) < m.count) return `Needs ${m.count} ${this.def(m.itemId)?.name.toLowerCase() ?? m.itemId}.`;
    }
    return null;
  }

  craftContainer(skill: SkillId): boolean {
    const c = this.getContainer(skill);
    if (!c) return false;
    const problem = this.craftContainerProblem(c);
    if (problem) {
      this.say(problem);
      return false;
    }
    const next = this.nextContainerTier(c)!;
    for (const m of next.materials) this.consume(m.itemId, m.count);
    c.tier = next.tier;
    // Crafting is real work: it trains the skills that built it.
    this.skills.addXp(SkillId.Smithing, 25 * next.tier * this.xpMultiplier);
    this.skills.addXp(SkillId.Woodcutting, 15 * next.tier * this.xpMultiplier);
    this.say(`You build a ${ContainerInfo.tierName(c.tier).toLowerCase()} ${ContainerInfo.name(skill).toLowerCase()} (holds ${this.containerCapacity(c)}).`);
    this.touch();
    return true;
  }

  /** Banks as much of a box as fits. Returns how many kinds of item moved (in full or part). */
  private emptyContainerToBank(c: GatherContainer): number {
    let moved = 0;
    for (const s of [...c.items]) {
      const put = this.bank.addUpTo(s.itemId, s.count);
      if (put <= 0) continue;
      c.remove(s.itemId, put);
      moved++;
    }
    return moved;
  }

  // ------------------------------------------------------------------ bank space

  /** Gold for the next 10 bank slots. Each purchase costs 35% more than the last. */
  get bankSpaceCost(): number {
    const bought = Math.max(0, Math.round((this.bank.capacity - Bank.DefaultCapacity) / 10));
    return Math.round(250 * Math.pow(1.35, bought) / 10) * 10;
  }

  buyBankSpace(): boolean {
    if (this.bank.capacity >= Bank.MaxCapacity) {
      this.say("Your bank can't get any bigger.");
      return false;
    }
    const cost = this.bankSpaceCost;
    if (this.gold < cost) {
      this.say(`10 more bank slots cost ${fmt(cost)} gold.`);
      return false;
    }
    this.gold -= cost;
    this.bank.capacity = Math.min(Bank.MaxCapacity, this.bank.capacity + 10);
    this.say(`Your bank now holds ${this.bank.capacity} stacks.`);
    this.touch();
    return true;
  }

  /** Banks everything in one storage box. If you were gathering into it, you carry on. */
  emptyContainer(skill: SkillId): boolean {
    const c = this.getContainer(skill);
    if (!c || c.total === 0) return false;
    this.emptyContainerToBank(c);
    if (c.total > 0) this.say("Your bank is full.");
    this.touch();
    return true;
  }

  get workerSpeedMultiplier(): number {
    return Math.max(0.3, (1 + this.passive(PassiveStat.WorkerSpeed) + 0.03 * this.mod(Ability.Charisma))
      * (this.feats.has(PassiveStat.KsIronPurse) ? 0.65 : 1));
  }

  get wageMultiplier(): number {
    if (this.feats.has(PassiveStat.KsIronPurse)) return 0;
    return Math.max(0.4, 1 - this.passive(PassiveStat.WageReduction) - 0.03 * this.mod(Ability.Charisma));
  }

  workerWagePerHour(w: Worker): number {
    return WorkerInfo.wagePerHour(w.regionIndex) * this.wageMultiplier;
  }

  workerCycleSeconds(w: Worker, a: ActivityDef): number {
    return a.seconds / (WorkerInfo.speed(w.regionIndex) * this.workerSpeedMultiplier);
  }

  workerTitle(w: Worker): string {
    return `${this.content.regions.get(w.regionId)?.name ?? w.regionId} ${WorkerInfo.title(w.skill).toLowerCase()}`;
  }

  /** Null if the worker can do this activity, otherwise why not. */
  workerProblem(w: Worker, a: ActivityDef | null): string | null {
    if (!a || a.skill !== w.skill || !a.isGathering) return "They can't do that.";
    if (!this.content.regions.regionsFor(a.id).some(r => r.id === w.regionId)) return "That isn't found in their region.";
    if (a.toolTier > WorkerInfo.toolTier(w.regionIndex)) return "Their tools aren't good enough for that.";
    if (this.skills.level(a.skill) < a.level) return `You need ${SkillInfo.name(a.skill)} ${a.level} to show them how.`;
    return null;
  }

  /** Activities a worker could be given (whether or not you can show them yet). */
  workerActivities(w: Worker): ActivityDef[] {
    return this.content.activities.forSkill(w.skill).filter(a => this.content.regions.regionsFor(a.id).some(r => r.id === w.regionId)
      && a.toolTier <= WorkerInfo.toolTier(w.regionIndex));
  }

  private bestWorkerActivity(w: Worker): ActivityDef | null {
    let best: ActivityDef | null = null;
    for (const a of this.workerActivities(w)) if (!this.workerProblem(w, a) && (!best || a.level >= best.level)) best = a;
    return best;
  }

  /** Null if you can hire this worker now, otherwise why not. */
  hireProblem(w: Worker): string | null {
    if (w.hired) return "Already working for you.";
    if (!this.character.creationComplete) return "Finish creating your character first.";
    const r = this.content.regions.get(w.regionId)!;
    if (this.character.level < r.minCharacterLevel) return `Needs character level ${r.minCharacterLevel} (to reach ${r.name}).`;
    if (!this.bestWorkerActivity(w)) return "You can't show them anything yet.";
    const wage = this.workerWagePerHour(w);
    if (this.gold < wage) return `You need ${fmt(Math.ceil(wage))} gold (one hour's wages) to hire them.`;
    return null;
  }

  hireWorker(regionId: string, skill: SkillId): boolean {
    const w = this.getWorker(regionId, skill);
    if (!w) return false;
    const problem = this.hireProblem(w);
    if (problem) {
      this.say(problem);
      return false;
    }
    w.hired = true;
    w.paused = false;
    w.progress = 0;
    const best = this.bestWorkerActivity(w)!;
    w.activityId = best.id;
    this.say(`The ${this.workerTitle(w).toLowerCase()} joins you and starts on: ${best.name.toLowerCase()}.`);
    this.touch();
    return true;
  }

  dismissWorker(regionId: string, skill: SkillId): void {
    const w = this.getWorker(regionId, skill);
    if (!w || !w.hired) return;
    w.reset();
    this.say(`The ${this.workerTitle(w).toLowerCase()} heads home.`);
    this.touch();
  }

  resumeWorker(regionId: string, skill: SkillId): boolean {
    const w = this.getWorker(regionId, skill);
    if (!w || !w.hired || !w.paused) return false;
    if (this.gold < 1 && this.wageMultiplier > 0) {
      this.say("You can't pay them yet.");
      return false;
    }
    w.paused = false;
    this.touch();
    return true;
  }

  assignWorker(regionId: string, skill: SkillId, activityId: string): boolean {
    const w = this.getWorker(regionId, skill);
    const a = this.content.activities.get(activityId);
    if (!w || !w.hired) return false;
    const problem = this.workerProblem(w, a);
    if (problem) {
      this.say(problem);
      return false;
    }
    if (w.activityId !== a!.id) w.progress = 0;
    w.activityId = a!.id;
    this.touch();
    return true;
  }

  get hiredWorkers(): Worker[] {
    return this.workers.filter(w => w.hired);
  }

  private tickWorkers(deltaSeconds: number): void {
    for (const w of this.workers) {
      if (!w.hired || w.paused || !w.activityId) continue;
      const a = this.content.activities.get(w.activityId);
      const problem = this.workerProblem(w, a);
      if (problem || !a) {
        w.activityId = null;
        this.say(`The ${this.workerTitle(w).toLowerCase()} stopped: ${problem}`);
        this.touch();
        continue;
      }

      // Wages are charged continuously while they work. If you run out, they stop.
      const wagePerSecond = this.workerWagePerHour(w) / 3600;
      let time = deltaSeconds;
      let ranOut = false;
      if (wagePerSecond > 0 && this.gold < time * wagePerSecond) {
        time = this.gold / wagePerSecond;
        ranOut = true;
      }
      this.gold = Math.max(0, this.gold - time * wagePerSecond);

      w.progress += time / this.workerCycleSeconds(w, a);
      const cycles = Math.floor(w.progress);
      if (cycles > 0) {
        w.progress -= cycles;
        for (const output of a.outputs) {
          const amount = output.count * cycles;
          const put = this.bank.addUpTo(output.itemId, amount);
          if (put > 0) this.onItemGained.emit(output.itemId, put);
          if (put < amount) {
            w.paused = true;
            this.say(`The ${this.workerTitle(w).toLowerCase()} stopped: your bank is full.`);
            break;
          }
        }
        for (const x of a.extras) {
          let n = 0;
          for (let i = 0; i < Math.min(cycles, 1000); i++) if (this.rng.nextDouble() < x.chance) n += this.rng.next(x.min, x.max + 1);
          if (n > 0) this.bank.addUpTo(x.itemId, n);
        }
        this.touch();
      }
      if (ranOut) {
        w.paused = true;
        this.say(`The ${this.workerTitle(w).toLowerCase()} stopped working: you ran out of gold for wages.`);
        this.touch();
      }
    }
  }

  // ================================================================== combat

  private readonly stances = [0, 0, 0, 0];
  combatTarget: MonsterDef | null = null;
  monsterHp = 0;
  monsterAlive = false;
  playerHp = 1;
  mana = 0;
  selectedSpellId = "ember_bolt";
  autoEatThreshold = 0.5;
  private readonly kills = new Map<string, number>();

  private playerTimer = 0;
  private monsterTimer = 0;
  private respawnTimer = 0;
  private regen = 0;

  // Monster ability state, reset on each spawn.
  private breathTimer = Number.MAX_VALUE;
  private monsterRegen = 0;
  private regenBlocked = 0;
  monsterEnraged = false;

  /** Damage over time on you (from monsters) and on your target (from you). */
  readonly playerDots: Dot[] = [];
  readonly monsterDots: Dot[] = [];

  /** Strike abilities waiting for your next attack (Brutal Strike, Divine Smite, Stunning Strike, Sneak Attack). */
  private readonly pendingStrikes = new Set<string>();
  /** Monster attacks still lost to Stunning Strike. */
  private monsterStunnedAttacks = 0;

  get isPoisoned(): boolean {
    return this.playerDots.length > 0;
  }

  /** "Bleeding x2 6s" and so on, for the fight panel. */
  get playerDotStatus(): string[] {
    return describeDots(this.playerDots);
  }

  get monsterDotStatus(): string[] {
    return this.monsterAlive ? describeDots(this.monsterDots) : [];
  }

  private get nextDotEvent(): number {
    return Math.min(nextDotTick(this.playerDots), this.monsterAlive ? nextDotTick(this.monsterDots) : Number.MAX_VALUE);
  }

  /** A monster's DoT lands on you (after any save). Burning is cut by fire protection as it ticks. */
  private suffer(dot: Dot): void {
    addDot(this.playerDots, dot);
  }

  /** Your DoT lands on the target. Poison allows a save against your DC; an immune target ignores it. */
  inflictDot(kind: DotKind, name: string, count: number, sides: number, bonus: number, seconds: number, stacks: number, style: CombatStyle): boolean {
    const t = this.combatTarget;
    if (!t || !this.monsterAlive) return false;
    if (typeMultiplier(t, kind) === 0) {
      this.log(`${name}: the ${t.name} is immune to ${DamageTypeNames[kind].toLowerCase()}.`);
      return false;
    }
    if (kind === DotKind.Poison) {
      const dc = 8 + EmberfallGame.proficiency(this.styleLevel(style === CombatStyle.None ? CombatStyle.Melee : style)) + Math.max(this.mod(Ability.Dexterity), this.mod(Ability.Intelligence));
      const save = this.rng.next(1, 21) + t.saveBonus;
      if (save >= dc) {
        this.log(`The ${t.name} shrugs off the poison (${save} vs DC ${dc}).`);
        return false;
      }
    }
    const d = addDot(this.monsterDots, makeDot(kind, name, count, sides, bonus, seconds, stacks, style));
    this.log(`${name}: the ${t.name} is ${DotInfo.state(kind)}${d.stacks > 1 ? ` (x${d.stacks})` : ""}.`);
    return true;
  }

  private tickDotsOn(seconds: number): void {
    if (this.playerDots.length && !this.dying) tickDots(this.playerDots, seconds, this.rng, (d, dmg) => {
      if (!this.inCombat || this.dying) return;
      const amount = Math.max(1, Math.round(dmg * (d.kind === DotKind.Burn ? this.fireProtection : d.kind === DotKind.Poison && this.ancestryId === "dwarf" ? 0.5 : 1)));
      if (d.kind === DotKind.Shock) this.playerTimer += DotEffects.shockDelay;
      this.takeDamage(amount, `${DotInfo.name(d.kind)} (${d.name}): you take ${amount}${d.kind === DotKind.Shock ? " and flinch" : ""}.`, d.name.toLowerCase());
    });
    if (this.monsterAlive && this.monsterDots.length) tickDots(this.monsterDots, seconds, this.rng, (d, dmg) => {
      if (!this.inCombat || !this.monsterAlive) return;
      const t = this.combatTarget!;
      dmg = Math.round(dmg * typeMultiplier(t, d.kind));
      if (dmg <= 0) return;
      if (d.kind === DotKind.Shock) this.monsterTimer += DotEffects.shockDelay;
      this.log(`${DotInfo.name(d.kind)} (${d.name}): the ${t.name} takes ${dmg}${affinityTag(t, d.kind)}${d.kind === DotKind.Shock ? " and flinches" : ""}.`);
      // Burning spreads to others in the fight.
      if (d.kind === DotKind.Burn && this.rng.nextDouble() < DotEffects.burnSpread) {
        const a = this.adds.find(x => x.hp > 0 && typeMultiplier(x.def, DamageType.Fire) > 0);
        if (a) {
          const spread = Math.max(1, Math.round(dmg * typeMultiplier(a.def, DamageType.Fire) / Math.max(0.5, typeMultiplier(t, DamageType.Fire))));
          a.hp = Math.max(0, a.hp - spread);
          this.log(`The flames spread to the ${a.def.name.toLowerCase()} for ${spread}${a.hp <= 0 ? " (falls)" : ""}.`);
        }
      }
      this.dealDamage(d.style === CombatStyle.None ? CombatStyle.Melee : d.style, dmg, false, false, d.kind);
    });
  }

  /** CombatStyle.None is the unarmed stance (Strike, Kick or Block). */
  stance(style: CombatStyle): number {
    return this.stances[style];
  }

  setStance(style: CombatStyle, stance: number): void {
    this.stances[style] = clamp(Math.floor(stance), 0, TrainingStances.count(style) - 1);
    this.touch();
  }

  /** Gives combat XP: 25% to Vitality, the rest split evenly by the style's training stance. */
  private giveCombatXp(style: CombatStyle, total: number, quest: boolean): void {
    if (!(total > 0)) return;
    if (style === CombatStyle.None || (style === CombatStyle.Melee && this.isUnarmed)) style = this.stanceStyle;
    const vitality = total * TrainingStances.VitalityShare;
    const skills = TrainingStances.skills(style, this.stance(style));
    const each = (total - vitality) / skills.length;
    for (const s of skills) {
      if (quest) this.grantQuestXp(s, each);
      else this.awardCombatXp(s, each);
    }
    if (quest) this.grantQuestXp(SkillId.Vitality, vitality);
    else this.awardCombatXp(SkillId.Vitality, vitality);
  }

  /** HP regained per second in combat: 0.5% of max HP, +10% per CON modifier, plus passives. */
  get hpRegenPerSecond(): number {
    if (this.feats.has(PassiveStat.KsVampiric)) return 0;
    const regen = this.maxHitpoints * 0.005 * Math.max(0.5, 1 + 0.1 * this.mod(Ability.Constitution)) * (1 + this.passive(PassiveStat.HpRegenPct));
    return this.feats.has(PassiveStat.KsArcaneOverflow) ? regen / 2 : regen;
  }

  private get monsterAttackSeconds(): number {
    const t = this.combatTarget!;
    return (this.monsterEnraged ? t.attackSeconds / 1.3 : t.attackSeconds) * this.dotSlow(this.monsterDots);
  }

  /** Concussion and frostbite slow attacks. */
  private dotSlow(list: Dot[]): number {
    return (hasDot(list, DotKind.Concussion) ? 1 + DotEffects.concussionSlow : 1) * (hasDot(list, DotKind.Frostbite) ? 1 + DotEffects.frostbiteSlow : 1);
  }

  get inCombat(): boolean {
    return this.combatTarget !== null;
  }

  killCount(monsterId: string): number {
    return this.kills.get(monsterId) ?? 0;
  }

  get playerAttackSeconds(): number {
    const w = this.weapon;
    const base = w && w.style !== CombatStyle.None ? w.attackSeconds : this.unarmedStance === 1 ? 2.4 * 1.15 : 2.4;
    return (base / this.attackSpeed) * this.dotSlow(this.playerDots);
  }

  get playerSwingProgress(): number {
    return this.inCombat ? clamp(1 - this.playerTimer / this.playerAttackSeconds, 0, 1) : 0;
  }

  get monsterSwingProgress(): number {
    return this.inCombat && this.monsterAlive ? clamp(1 - this.monsterTimer / this.monsterAttackSeconds, 0, 1) : 0;
  }

  /** Seconds until the monster's breath attack, or -1 if it has none. */
  get breathCountdown(): number {
    return this.inCombat && this.monsterAlive && this.combatTarget!.findAbility(MonsterAbilityKind.Breath) ? this.breathTimer : -1;
  }

  /** Bosses stay locked until their quest is complete. Null if unlocked, otherwise why not. */
  lockReason(m: MonsterDef | null): string | null {
    if (m && m.eliteOf) {
      const kills = this.killCount(m.eliteOf);
      if (kills >= EliteUnlockKills) return null;
      const base = this.content.monsters.get(m.eliteOf);
      return `Defeat ${EliteUnlockKills} of the ${base ? base.name.toLowerCase() : m.eliteOf} to hunt its elite (${kills}/${EliteUnlockKills}). Elites also turn up at random.`;
    }
    if (m && m.dungeon && this.dungeonRun?.id !== m.dungeon)
      return `Only found at the bottom of ${Dungeons.find(d => d.id === m.dungeon)?.name ?? "a dungeon"} (Dungeons tab).`;
    if (!m || !m.unlockedByQuest) return null;
    if (this.questState(m.unlockedByQuest) === QuestStatus.Complete) return null;
    const q = this.content.quests.get(m.unlockedByQuest);
    return `Complete the quest "${q ? q.name : m.unlockedByQuest}" to face ${m.name}.`;
  }

  isUnlocked(m: MonsterDef | null): boolean {
    return this.lockReason(m) === null;
  }

  private log(line: string): void {
    this.onCombatLog.emit(line);
  }

  private resetVitals(): void {
    this.playerHp = this.maxHitpoints;
    this.mana = this.maxMana;
    this.playerDots.length = 0;
    this.monsterDots.length = 0;
  }

  /** Keeps HP and mana inside their maximums after gear or passives change. */
  private clampVitals(): void {
    if (this.playerHp > this.maxHitpoints) this.playerHp = this.maxHitpoints;
    if (this.mana > this.maxMana) this.mana = this.maxMana;
  }

  startCombat(monsterId: string): boolean {
    const m = this.content.monsters.get(monsterId);
    if (!m) return false;
    if (!this.character.creationComplete) {
      this.say("Finish creating your character first (Character tab).");
      return false;
    }
    const problem = this.lockReason(m) ?? this.slayerFightProblem(m) ?? this.regionFightProblem(m) ?? this.wearTrinketFor(m) ?? this.fightProblem();
    if (problem) {
      this.say(problem);
      return false;
    }
    this.stopActivity(null);
    if (!this.inCombat) {
      this.superiorityDice = this.maxSuperiorityDice;
      this.reactionTimer = 0;
    }
    this.combatTarget = m;
    this.huntTarget = m;
    this.spawnMonster();
    this.playerTimer = this.playerAttackSeconds;
    if (this.playerHp <= 0) this.playerHp = this.maxHitpoints;
    this.say(`You head out to fight: ${m.name} (level ${m.level}).`);
    this.touch();
    return true;
  }

  stopCombat(reason: string | null): void {
    if (!this.inCombat) return;
    if (this.dungeonRun) {
      const d = this.dungeonDef(this.dungeonRun.id);
      this.dungeonRun = null;
      if (d) this.say(`You leave ${d.name} without reaching the end.`);
    }
    this.combatTarget = null;
    this.huntTarget = null;
    this.monsterAlive = false;
    this.playerHp = this.maxHitpoints;
    this.playerDots.length = 0;
    this.monsterDots.length = 0;
    this.curseStacks = 0;
    this.bossAirborne = 0;
    this.bossGuard = 0;
    this.playerConditions.clear();
    this.monsterConditions.clear();
    this.adds.length = 0;
    this.relentlessUsed = false;
    this.spellBuffs.clear();
    this.supportRetry.clear();
    this.mirrorImages = 0;
    this.superiorityDice = this.maxSuperiorityDice;
    this.reactionTimer = 0;
    this.monsterDisarmed = 0;
    this.bankLootBag(true);
    this.killStreak = 0;
    this.dying = false;
    this.deathSuccesses = 0;
    this.deathFailures = 0;
    if (this.familiar) { this.familiar.down = false; this.familiar.hp = familiarMaxHp(this.familiarDef(this.familiar.id)!); }
    this.pendingRevive = false;
    this.endCombatBuffs();
    if (reason) this.say(reason);
    this.touch();
  }

  /** Null if the monster lives where you are, otherwise where to go. */
  regionFightProblem(m: MonsterDef): string | null {
    if (this.isTraveling) return `You're on the road to ${this.travelTarget!.name}.`;
    const r = this.monsterRegion(m);
    return r && r !== this.region ? `The ${m.name} lives in ${r.name}. Travel there first.` : null;
  }

  private fightProblem(): string | null {
    if (this.style === CombatStyle.Ranged && this.equipment.isEmpty(EquipSlot.Ammo)) return "You need arrows in your ammo slot to fight with a bow.";
    if (this.style === CombatStyle.Magic && !this.activeSpell) return "You need sigils in your bank to cast spells. Ember Bolt uses arcane sigils.";
    return null;
  }

  private spawnMonster(): void {
    const hunt = this.huntTarget ?? this.combatTarget!;
    let t = hunt;
    const eliteChance = EliteChance * (this.slayerUnlocks.has("elite_hunter") && this.isOnTask(hunt) ? 3 : 1);
    // Elites only turn up once you're within a few levels of them, so a new character isn't ambushed.
    const elite = hunt.eliteId ? this.content.monsters.get(hunt.eliteId) : null;
    const ready = !!elite && this.combatLevel >= elite.level - 4;
    if (!this.dungeonRun && !hunt.eliteOf && ready && this.rng.nextDouble() < eliteChance) {
      t = this.content.monsters.get(hunt.eliteId) ?? hunt;
      if (t !== hunt) this.log(`An ${t.name.toLowerCase()} appears!`);
    }
    // Packs and boss minions: everyone attacks; you fight the weakest first.
    const group: MonsterDef[] = [t];
    if (!this.dungeonRun) {
      for (const id of t.isBoss ? BossMinions[t.id] ?? [] : []) { const m = this.content.monsters.get(id); if (m) group.push(m); }
      if (!t.isBoss && !t.eliteOf && t.level >= 5) {
        const social = PackFamilies.has(familyOf(t) ?? "");
        const r = this.rng.nextDouble();
        const extra = social ? (r < PackChance.social3 ? 2 : r < PackChance.social3 + PackChance.social2 ? 1 : 0) : (r < PackChance.other2 ? 1 : 0);
        for (let i = 0; i < extra; i++) group.push(t);
      }
    }
    group.sort((a, b) => a.hitpoints - b.hitpoints);
    this.adds.length = 0;
    for (const m of group.slice(1)) this.adds.push({ def: m, hp: m.hitpoints, timer: m.attackSeconds * (0.6 + 0.8 * this.rng.nextDouble()) });
    if (this.adds.length) this.log(t.isBoss ? `${t.name} comes with ${this.adds.length > 1 ? this.adds.length + " minions" : "a minion"}!` : `A group of ${group.length} ${t.name.toLowerCase()}${t.name.endsWith("s") ? "" : "s"}!`);
    this.setFocus(group[0], group[0].hitpoints, group[0].attackSeconds);
    if (t.isBoss) this.log(`${t.name} appears!`);
  }

  /** Makes a creature the one you're fighting (the others keep attacking from the side). */
  private setFocus(t: MonsterDef, hp: number, timer: number): void {
    this.combatTarget = t;
    this.monsterHp = hp;
    this.monsterAlive = true;
    this.monsterEnraged = false;
    this.monsterTimer = timer;
    this.monsterDisarmed = 0;
    // Reach: you strike first.
    const reachW = this.weapon;
    if (reachW && reachW.style === this.style && hasProp(reachW, "reach")) this.monsterTimer += 1.5;
    this.monsterRegen = 0;
    this.regenBlocked = 0;
    this.monsterStunnedAttacks = 0;
    this.resetBoss(t);
    this.monsterDots.length = 0;
    this.monsterConditions.clear();
    this.legendaryLeft = legendaryCount(t);
    this.legendaryActions = this.legendaryLeft;
    if (this.familiar) this.familiar.timer = Math.max(this.familiar.timer, 0.5);
    const breath = t.findAbility(MonsterAbilityKind.Breath);
    this.breathTimer = breath ? breath.seconds : Number.MAX_VALUE;
  }

  /** The other creatures in the fight: they attack too, and you fight them once the current one falls. */
  readonly adds: { def: MonsterDef; hp: number; timer: number }[] = [];

  /** After a kill: the next creature in the group steps up (one already felled by a spell is finished off for its loot). */
  private focusNextAdd(): void {
    if (!this.inCombat || this.monsterAlive || !this.adds.length || this.dungeonRun) return;
    const next = this.adds.shift()!;
    this.setFocus(next.def, next.hp, Math.max(0.5, next.timer));
    if (next.hp <= 0) this.killMonster();
  }

  private nextAddEvent(): number {
    let next = Number.MAX_VALUE;
    for (const a of this.adds) if (a.hp > 0 && a.timer < next) next = Math.max(0, a.timer);
    return next;
  }

  /** A creature at the side attacks you (or a companion). */
  private addAttack(a: { def: MonsterDef; hp: number; timer: number }): void {
    const m = a.def;
    if (this.attackFamiliar(m)) return;
    if (this.mirrorImageTakes(m)) return;
    if (!this.playerConditions.has(Condition.Restrained) && !this.dying && this.rng.nextDouble() < this.evasion) {
      this.log(`You dodge the ${m.name}'s attack.`);
      return;
    }
    const roll = this.monsterD20(true);
    const ac = this.armorClass;
    if (roll === 1 || (roll !== 20 && roll + m.toHit < ac)) {
      this.log(`The ${m.name} misses you (${roll}+${m.toHit} vs your AC ${ac}).`);
      this.afterMiss();
      return;
    }
    if (this.defensiveReaction(m, roll + m.toHit, ac, roll === 20)) return;
    let damage = Dice.roll(this.rng, m.diceCount, m.diceSides) + m.damageBonus;
    if (roll === 20) damage += Dice.roll(this.rng, m.diceCount, m.diceSides);
    damage = Math.max(1, Math.round(damage * (1 - this.damageReduction) * this.attackDamageTakenMultiplier));
    this.takeDamage(damage, `${roll === 20 ? "CRITICAL! " : ""}The ${m.name} (at your side) hits you for ${damage}.`, `the ${m.name}`, roll === 20);
    if (this.inCombat && !this.dying) this.tryInflictCondition(m, conditionAttackOf(m), false);
    if (this.inCombat && !this.dying && a.hp > 0) this.afterHit(m, a);
  }

  /** Damage that also lands on the creatures at your side (area spells, cleaves). */
  private splash(amount: number, type: DamageType, what: string): void {
    const hit: string[] = [];
    for (const a of this.adds) {
      if (a.hp <= 0) continue;
      const d = Math.round(amount * typeMultiplier(a.def, type));
      if (d <= 0) continue;
      a.hp = Math.max(0, a.hp - d);
      hit.push(`${a.def.name.toLowerCase()} ${d}${a.hp <= 0 ? " (falls)" : ""}`);
    }
    if (hit.length) this.log(`${what} also hits ${hit.join(", ")}.`);
  }

  /** The others in the fight, for the combat panel. */
  get addsStatus(): string[] {
    return this.adds.map(a => `${a.def.name} ${a.hp > 0 ? `${a.hp}/${a.def.hitpoints}` : "down"}`);
  }

  private tickCombat(deltaSeconds: number): void {
    this.mana = Math.min(this.maxMana, this.mana + this.manaRegen * deltaSeconds);
    if (!this.inCombat) {
      this.superiorityDice = this.maxSuperiorityDice;
      this.reactionTimer = 0;
      // Out of combat you recover quickly: 3% of max HP and a prayer point every 4 seconds.
      if (this.playerHp < this.maxHitpoints) {
        // Thieving keeps you on edge: you heal at the in-combat rate.
        const rate = this.currentActivity?.skill === SkillId.Thieving ? this.hpRegenPerSecond : this.maxHitpoints * 0.03;
        this.outOfCombatRegen += rate * deltaSeconds;
        const whole = Math.floor(this.outOfCombatRegen);
        this.outOfCombatRegen -= whole;
        this.playerHp = Math.min(this.maxHitpoints, this.playerHp + whole);
      }
      // Prayer only comes back by itself while you rest (no activity).
      if (!this.currentActivity) this.restorePrayer(deltaSeconds / 4);
      return;
    }

    let remaining = deltaSeconds;
    let guard = 0;
    while (remaining > 0 && this.inCombat && guard++ < 1000000) {
      this.useCombatSkills();
      if (!this.inCombat) break;

      if (!this.monsterAlive) {
        let wait = Math.min(remaining, this.respawnTimer);
        if (this.isPoisoned) wait = Math.min(wait, nextDotTick(this.playerDots));
        this.respawnTimer -= wait;
        remaining -= wait;
        this.regenerate(wait);
        this.tickDotsOn(wait);
        if (this.inCombat && this.respawnTimer <= 0) this.spawnMonster();
        continue;
      }

      let step = Math.min(remaining, this.playerTimer, this.monsterTimer, this.breathTimer, this.nextFamiliarEvent(), this.nextAddEvent());
      step = Math.max(0, Math.min(step, this.nextActiveSkillEvent(), this.nextBossEvent(), this.nextDotEvent));
      this.playerTimer -= step;
      this.monsterTimer -= step;
      this.breathTimer -= step;
      if (this.familiar && !this.familiar.down) this.familiar.timer -= step;
      for (const a of this.adds) if (a.hp > 0) a.timer -= step;
      remaining -= step;
      this.regenerate(step);
      this.tickDotsOn(step);
      if (!this.inCombat || !this.monsterAlive) continue;
      this.drainPrayer(step, "combat");
      this.tickBoss(step);
      if (!this.inCombat || !this.monsterAlive) continue;

      if (this.playerTimer <= 0) {
        this.playerTimer += this.playerAttackSeconds;
        this.playerAttack();
        if (!this.inCombat || !this.monsterAlive) continue;
        this.legendaryAction();
        if (!this.inCombat || !this.monsterAlive) continue;
      }
      this.familiarAct();
      if (!this.inCombat || !this.monsterAlive) continue;
      if (this.breathTimer <= 0) {
        const breath = this.combatTarget!.findAbility(MonsterAbilityKind.Breath)!;
        this.breathTimer = breath.seconds;
        this.breathAttack(breath);
        if (!this.inCombat) continue;
      }
      if (this.monsterTimer <= 0) {
        this.monsterTimer += this.monsterAttackSeconds;
        this.monsterTurn();
        if (!this.inCombat || !this.monsterAlive) continue;
      }
      for (const a of this.adds) {
        if (a.hp <= 0 || a.timer > 0 || !this.inCombat || !this.monsterAlive) continue;
        a.timer += a.def.attackSeconds;
        this.addAttack(a);
      }
    }
  }

  /** Seconds of combat time until a buff or cooldown changes (keeps active skills responsive). */
  private nextActiveSkillEvent(): number {
    let next = Number.MAX_VALUE;
    for (const v of this.cooldowns.values()) if (v > 0 && v < next) next = v;
    for (const v of this.buffs.values()) if (v > 0 && v < next) next = v;
    return next < 0.05 ? 0.05 : next;
  }

  private regenerate(seconds: number): void {
    this.tickActiveSkills(seconds);
    this.tickConditions(seconds);
    this.regen += seconds * this.hpRegenPerSecond * (hasDot(this.playerDots, DotKind.Rot) ? 1 - DotEffects.rotHealing : 1);
    if (this.regen >= 1) {
      const whole = Math.floor(this.regen);
      this.regen -= whole;
      this.playerHp = Math.min(this.maxHitpoints, this.playerHp + whole);
    }

    const t = this.combatTarget;
    if (!this.monsterAlive || !t) return;
    const regen = t.findAbility(MonsterAbilityKind.Regenerate);
    if (!regen || hasDot(this.monsterDots, DotKind.Rot)) return;
    if (this.regenBlocked > 0) {
      this.regenBlocked -= seconds;
      return;
    }
    this.monsterRegen += seconds * regen.value;
    if (this.monsterRegen < 1) return;
    const heal = Math.floor(this.monsterRegen);
    this.monsterRegen -= heal;
    this.monsterHp = Math.min(t.hitpoints, this.monsterHp + heal);
  }

  /** A saving throw: d20 + ability modifier + Defense proficiency vs DC. Natural 20 always saves. */
  private playerSave(ability: Ability, dc: number, reroll = true): { saved: boolean; total: number } {
    let roll = this.rng.next(1, 21);
    if (roll === 1 && this.ancestryId === "halfling") roll = this.rng.next(1, 21);
    const total = roll + this.saveBonus(ability) + (this.isActive(ActiveSkills.Bless) ? this.rng.next(1, 5) : 0);
    const saved = roll === 20 || (roll !== 1 && total >= dc);
    if (!saved && reroll && this.spendInspiration("saves")) {
      this.log(`Inspiration: you reroll the failed ${AbilityInfo.shortName(ability)} save.`);
      return this.playerSave(ability, dc, false);
    }
    return { saved, total };
  }

  /** True while your attacks roll with advantage (Reckless Attack, Faerie Fire). */
  get hasAdvantage(): boolean {
    return this.isActive(ActiveSkills.RecklessAttack) || this.isActive(ActiveSkills.FaerieFire);
  }

  /** Flat and rolled bonuses from buffs on top of toHit(): Bardic Inspiration +2, Bless +1d4. */
  private buffAttackBonus(): number {
    return (this.isActive(ActiveSkills.BardicInspiration) ? 2 : 0) + (this.isActive(ActiveSkills.Bless) ? this.rng.next(1, 5) : 0);
  }

  /** d20 + bonus vs AC (two d20s, keep the higher, with advantage). Natural 1 misses; your crit range always hits and crits. */
  private rollAttack(bonus: number, ac: number): { hit: boolean; crit: boolean; roll: number } {
    let roll = this.rng.next(1, 21);
    if (roll === 1 && this.ancestryId === "halfling") roll = this.rng.next(1, 21);
    const adv = this.hasAdvantage || this.advantageOnTarget, dis = this.attacksDisadvantaged;
    if (adv && !dis) roll = Math.max(roll, this.rng.next(1, 21));
    else if (dis && !adv) roll = Math.min(roll, this.rng.next(1, 21));
    const crit = roll >= 21 - this.critRange;
    if (roll === 1) return { hit: false, crit: false, roll };
    if (crit) return { hit: true, crit, roll };
    return { hit: roll + bonus >= ac, crit: false, roll };
  }

  private playerAttack(): void {
    if (this.dying) {
      this.deathSave();
      return;
    }
    // A healing spell in your support slots comes before food.
    if (this.castSupportSpell(true)) return;
    // Eating is an action: below your auto-eat line, you eat instead of attacking.
    if (this.tryAutoEat(1) > 0) return;
    if (this.retreatWhenOutOfFood && this.playerHp < this.maxHitpoints * 0.3 && this.autoEatThreshold > 0) {
      this.stopCombat("You're out of food and badly hurt: you retreat with your loot.");
      return;
    }
    if (this.reviveFamiliarTurn()) return;
    if (this.playerConditions.has(Condition.Charmed)) {
      this.log(`You're charmed by the ${this.combatTarget!.name} and can't bring yourself to attack.`);
      return;
    }
    if (this.castSupportSpell()) return;
    const style = this.style;
    if (style === CombatStyle.Ranged && !this.spendArrow()) {
      this.stopCombat("You've run out of arrows. You retreat.");
      return;
    }
    if (style === CombatStyle.Magic && !this.activeSpell) {
      this.stopCombat("You've run out of sigils. You retreat.");
      return;
    }
    if (style === CombatStyle.Magic) this.castSpell();
    else this.weaponAttack(style, "", true);
    this.spiritualWeaponStrike();
  }

  /**
   * One weapon attack roll. With strikes on, it uses whatever strike abilities are waiting:
   * Brutal Strike (+5 to hit, damage dice twice), Divine Smite, Stunning Strike and Sneak Attack (on a hit).
   */
  private weaponAttack(style: CombatStyle, prefix: string, strikes: boolean, bonusDie = 0): void {
    if (!this.monsterAlive) return;
    const t = this.combatTarget!;
    const w = this.weapon;
    let count = w && w.style === style ? w.diceCount : 1;
    let sides = w && w.style === style ? w.diceSides : [4, 6, 3][this.unarmedStance] ?? 2;
    if (count <= 0) {
      count = 1;
      sides = 2;
    }
    const offHandFree = !this.equipment.get(EquipSlot.OffHand);
    if (w && w.style === style && hasProp(w, "versatile") && offHandFree) sides += 2;
    const melee = style === CombatStyle.Melee;
    const brutal = strikes && melee && this.pendingStrikes.delete(ActiveSkills.BrutalStrike);
    if (brutal) prefix += "Brutal Strike: ";
    const bonus = this.toHit(style) + (brutal ? 5 : 0) + this.buffAttackBonus();
    if (style === CombatStyle.Melee && this.bossAirborne > 0) {
      this.log(`${prefix}The ${t.name} is in the air, out of reach.`);
      return;
    }
    let r = this.rollAttack(bonus, this.targetAC);
    const vs = `${r.roll}+${bonus} vs AC ${this.targetAC}${this.rollModeText}`;
    const extras: string[] = [];
    let extra = bonusDie;
    if (bonusDie) extras.push(`superiority +${bonusDie}`);
    if (!r.hit && r.roll !== 1 && strikes) {
      const p = this.tryPrecision(style, r.roll + bonus, this.targetAC);
      if (p) {
        r = { hit: true, crit: false, roll: r.roll };
        extras.push(p);
      }
    }
    if (!r.hit) {
      this.log(`${prefix}You miss the ${t.name} (${vs}).`);
      return;
    }
    let dice = Dice.roll(this.rng, count, sides);
    if (brutal) dice += Dice.roll(this.rng, count, sides);
    if (r.crit && w && w.style === style && hasProp(w, "heavy")) {
      const d = Dice.roll(this.rng, count, sides);
      dice += d;
      extras.push(`heavy crit +${d}`);
    }
    const maneuver = strikes ? this.hitManeuver(style) : null;
    if (maneuver) {
      extra += maneuver.die;
      extras.push(`${maneuver.name} +${maneuver.die}`);
    }
    if (strikes && this.pendingStrikes.delete(ActiveSkills.SneakAttack)) {
      const d = Dice.roll(this.rng, 1 + Math.floor(this.styleLevel(style) / 15), 6);
      extra += d;
      extras.push(`sneak attack +${d}`);
    }
    // The weapon's own damage, by its type (slashing, piercing or bludgeoning).
    const physType = this.weaponDamageType(style);
    const physMult = typeMultiplier(t, physType);
    let damage = Math.max(1, dice + extra + this.damageBonus(style));
    if (r.crit) damage = Math.round(damage * this.critDamage);
    damage = physMult === 0 ? 0 : Math.max(1, Math.round(damage * this.damageMultiplier * physMult));
    extras.push(`${DamageTypeNames[physType].toLowerCase()}${affinityTag(t, physType)}`);
    // Typed extras on top, each by its own type.
    const typed = (type: DamageType, raw: number, label: string) => {
      const d = Math.round(raw * typeMultiplier(t, type) * this.damageMultiplier);
      damage += d;
      extras.push(`${label} +${d}${affinityTag(t, type)}`);
    };
    if (strikes && melee && this.pendingStrikes.delete(ActiveSkills.DivineSmite))
      typed(DamageType.Radiant, Dice.roll(this.rng, 2 + Math.floor(this.skills.level(SkillId.Attack) / 30), 8), "smite (radiant)");
    if (melee && this.classId === "paladin" && this.character.level >= 10) typed(DamageType.Radiant, Dice.roll(this.rng, 1, 8), "radiant");
    if (this.isActive(ActiveSkills.Hex)) typed(DamageType.Necrotic, Dice.roll(this.rng, 1, 6), "hex (necrotic)");
    const elemental = this.elementalHit(style, r.crit);
    if (elemental) {
      damage += elemental.amount;
      extras.push(elemental.text);
    }
    if (r.crit && melee && !this.monsterConditions.has(Condition.Prone)) {
      this.monsterConditions.set(Condition.Prone, 3);
      extras.push("knocked prone");
    }
    const detail = extras.length > 0 ? `, ${extras.join(", ")}` : "";
    this.log(`${prefix}${r.crit ? "CRITICAL! " : ""}You hit the ${t.name} for ${damage} (${vs}${detail}).`);
    const stunning = strikes && melee && this.pendingStrikes.delete(ActiveSkills.StunningStrike);
    const rend = strikes && melee && this.pendingStrikes.delete(ActiveSkills.Rend);
    const w2 = this.weapon;
    if (melee && w2 && w2.twoHanded && this.adds.some(a => a.hp > 0)) {
      const target = this.adds.find(a => a.hp > 0)!;
      const d = Math.max(1, Math.round(damage * CleaveShare));
      target.hp = Math.max(0, target.hp - d);
      this.log(`Cleave: you also hit the ${target.def.name} for ${d}${target.hp <= 0 ? " and it falls" : ""}.`);
    }
    this.dealDamage(style, damage, this.multiHit, false, physType);
    if (maneuver && this.monsterAlive && this.combatTarget === t) this.maneuverEffect(maneuver.id, t, maneuver.die);
    if (stunning && this.monsterAlive) this.tryStun(t);
    this.weaponDots(style, brutal, rend);
    // Critical hits leave a lingering wound of the weapon's type; elemental gear sometimes leaves its own.
    if (r.crit && this.monsterAlive && this.combatTarget === t) this.lingering(physType, style, "Critical wound");
    if (elemental && this.monsterAlive && this.combatTarget === t && this.rng.nextDouble() < 0.2) this.lingering(elemental.type, style, elemental.name);
    // Monk martial arts: a bonus strike (a third of the time; half from Flurry of Blows at level 10).
    if (strikes && style === CombatStyle.Melee && this.classId === "monk" && this.finesseActive && this.monsterAlive
      && this.rng.nextDouble() < (this.character.level >= 10 ? 0.5 : 1 / 3)) {
      const t2 = this.combatTarget!;
      const r2 = this.rollAttack(bonus, this.targetAC);
      if (r2.hit) {
        const die = Math.min(12, 6 + 2 * Math.floor(this.character.level / 20));
        const m2 = typeMultiplier(t2, DamageType.Bludgeoning);
        const d = Math.round((Dice.roll(this.rng, 1, die) + this.styleMod(style)) * this.damageMultiplier * m2);
        this.log(`Martial arts: a bonus strike hits the ${t2.name} for ${d}${affinityTag(t2, DamageType.Bludgeoning)}.`);
        this.dealDamage(style, d, this.multiHit, false, DamageType.Bludgeoning);
      }
    }
    // Light weapons: a quick off-hand jab when your other hand is free.
    if (strikes && w && w.style === style && style === CombatStyle.Melee && hasProp(w, "light") && offHandFree && this.monsterAlive && this.rng.nextDouble() < 1 / 3) {
      const t2 = this.combatTarget!;
      const r2 = this.rollAttack(bonus, this.targetAC);
      if (r2.hit) {
        const d = Math.round(Dice.roll(this.rng, 1, sides) * this.damageMultiplier * typeMultiplier(t2, physType));
        this.log(`Off-hand jab: you hit the ${t2.name} for ${d}${affinityTag(t2, physType)}.`);
        this.dealDamage(style, d, this.multiHit, false, physType);
      }
    }
  }

  // ------------------------------------------------------------------ damage kinds, maneuvers and reactions

  /** The damage type of your weapon attacks: the weapon's own (slashing, piercing or bludgeoning); arrows pierce; fists bludgeon. */
  weaponDamageType(style: CombatStyle = this.style): DamageType {
    if (style === CombatStyle.Magic) return SpellExtras[this.activeSpell?.id ?? ""]?.type ?? DamageType.Force;
    const w = this.weapon;
    if (style === CombatStyle.Ranged) return DamageType.Piercing;
    const k = w && w.style === style ? weaponKind(w)?.kind : null;
    return k === "slashing" ? DamageType.Slashing : k === "piercing" ? DamageType.Piercing : DamageType.Bludgeoning;
  }

  /** Leaves a lingering effect of a damage type on your target (critical wounds, elemental gear, spells). */
  lingering(type: DamageType, style: CombatStyle, name: string): boolean {
    if (type === DamageType.Force) return false;
    const lvl = style === CombatStyle.Magic ? this.skills.level(SkillId.Magic) : this.styleLevel(style === CombatStyle.None ? CombatStyle.Melee : style);
    const d = lingeringDice(lvl);
    return this.inflictDot(type, name, d.count, d.sides, d.bonus, 6, 1, style);
  }

  /** Battle Master maneuvers you've set (one slot; a second at Attack or Archery 40). */
  readonly maneuvers: string[] = [];
  superiorityDice = 0;
  private superiorityTimer = 0;
  monsterDisarmed = 0;
  reactionId = "auto";
  reactionTimer = 0;

  private get martialStyle(): CombatStyle | null {
    const s = this.style;
    return s === CombatStyle.Melee || s === CombatStyle.Ranged ? s : null;
  }

  get maneuverSlots(): number {
    const lvl = Math.max(this.skills.level(SkillId.Attack), this.skills.level(SkillId.Archery));
    return lvl >= 40 ? 2 : 1;
  }

  get maxSuperiorityDice(): number {
    const lvl = Math.max(this.skills.level(SkillId.Attack), this.skills.level(SkillId.Archery));
    const cls = this.classId === "fighter" ? 2 : ["barbarian", "paladin", "ranger", "rogue", "monk"].includes(this.classId) ? 1 : 0;
    return 2 + Math.floor(lvl / 30) + cls;
  }

  get superiorityDieSides(): number {
    const lvl = this.styleLevel(this.martialStyle ?? CombatStyle.Melee);
    return Math.min(12, 6 + 2 * Math.floor(lvl / 30));
  }

  private get maneuverDC(): number {
    const style = this.martialStyle ?? CombatStyle.Melee;
    return 8 + EmberfallGame.proficiency(this.styleLevel(style)) + Math.max(this.mod(Ability.Strength), this.mod(Ability.Dexterity));
  }

  /** Puts a maneuver in a slot (null empties it). */
  setManeuver(slot: number, id: string | null): boolean {
    if (slot < 0 || slot >= this.maneuverSlots) return false;
    if (id) {
      if (!Maneuvers.some(m => m.id === id)) return false;
      const other = this.maneuvers.indexOf(id);
      if (other >= 0) this.maneuvers.splice(other, 1);
    }
    while (this.maneuvers.length < slot) this.maneuvers.push("");
    if (id) this.maneuvers[slot] = id;
    else this.maneuvers.splice(slot, 1);
    while (this.maneuvers.length && !this.maneuvers[this.maneuvers.length - 1]) this.maneuvers.pop();
    this.touch();
    return true;
  }

  private spendSuperiorityDie(): number {
    if (this.superiorityDice <= 0) return 0;
    this.superiorityDice--;
    return Dice.roll(this.rng, 1, this.superiorityDieSides);
  }

  /** Precision Attack: after a miss, a superiority die on the attack roll. */
  private tryPrecision(style: CombatStyle, total: number, ac: number): string | null {
    if (style === CombatStyle.Magic || !this.maneuvers.slice(0, this.maneuverSlots).includes("precision") || this.superiorityDice <= 0) return null;
    if (ac - total > this.superiorityDieSides) return null;
    const d = this.spendSuperiorityDie();
    return total + d >= ac ? `Precision Attack +${d} to hit` : null;
  }

  /** The first maneuver that fits this hit (spends a superiority die). */
  private hitManeuver(style: CombatStyle): { id: string; name: string; die: number } | null {
    if (style === CombatStyle.Magic || this.superiorityDice <= 0) return null;
    for (const id of this.maneuvers.slice(0, this.maneuverSlots)) {
      const def = Maneuvers.find(m => m.id === id);
      if (!def || id === "precision" || (def.meleeOnly && style !== CombatStyle.Melee)) continue;
      if (id === "trip" && this.monsterConditions.has(Condition.Prone)) continue;
      if (id === "disarm" && this.monsterDisarmed > 0) continue;
      if (id === "menace" && this.monsterConditions.has(Condition.Frightened)) continue;
      if (id === "sweep" && !this.adds.some(a => a.hp > 0)) continue;
      return { id, name: def.name, die: this.spendSuperiorityDie() };
    }
    return null;
  }

  private maneuverEffect(id: string, t: MonsterDef, die: number): void {
    if (id === "sweep") {
      const a = this.adds.find(x => x.hp > 0);
      if (!a) return;
      a.hp = Math.max(0, a.hp - die);
      this.log(`Sweeping Attack: you also hit the ${a.def.name} for ${die}${a.hp <= 0 ? " and it falls" : ""}.`);
      return;
    }
    const s = this.monsterSave(this.maneuverDC);
    const name = Maneuvers.find(m => m.id === id)!.name;
    if (s.saved) {
      this.log(`${name}: the ${t.name} holds its ground (${s.text}).`);
      return;
    }
    if (id === "trip") this.monsterConditions.set(Condition.Prone, 4);
    if (id === "menace") this.monsterConditions.set(Condition.Frightened, 8);
    if (id === "disarm") this.monsterDisarmed = DisarmedSeconds;
    if (id === "push") this.monsterTimer += 1.5;
    const what: Record<string, string> = { trip: "is knocked prone", menace: "is frightened", disarm: "is disarmed (its hits do 40% less)", push: "is shoved back" };
    this.log(`${name}: the ${t.name} ${what[id] ?? ""} (${s.text}).`);
  }

  /** Reactions you could choose at all (your class, ancestry and skills allow them). */
  get knownReactions(): string[] {
    return Reactions.map(r => r.id).filter(id => {
      switch (id) {
        case "arcane_deflection": return this.skills.level(SkillId.Magic) >= 15;
        case "cutting_words": return this.classId === "bard";
        case "hellish_rebuke": return this.ancestryId === "tiefling" || this.classId === "warlock";
      }
      return true;
    });
  }

  /** Can you use this reaction right now (setting aside whether it's ready)? */
  reactionUsable(id: string): boolean {
    if (!this.knownReactions.includes(id)) return false;
    switch (id) {
      case "parry": return this.finesseActive && this.style === CombatStyle.Melee;
      case "riposte": return this.style === CombatStyle.Melee && this.superiorityDice > 0;
      case "arcane_deflection": return this.mana >= 3;
      case "cutting_words": return true;
      case "hellish_rebuke": return this.mana >= 4;
    }
    return false;
  }

  setReaction(id: string): boolean {
    if (id !== "auto" && id !== "none" && !Reactions.some(r => r.id === id)) return false;
    this.reactionId = id;
    this.touch();
    return true;
  }

  private reactionChoice(id: string): boolean {
    if (this.reactionTimer > 0 || this.dying || this.reactionId === "none") return false;
    return (this.reactionId === "auto" || this.reactionId === id) && this.reactionUsable(id);
  }

  private spendReaction(): void {
    this.reactionTimer = ReactionSeconds;
  }

  /** A hit is about to land: Cutting Words, Parry or Arcane Deflection may turn it into a miss. */
  private defensiveReaction(m: MonsterDef, total: number, ac: number, crit: boolean): boolean {
    if (crit) return false;
    if (this.reactionChoice("cutting_words")) {
      const sides = this.character.level >= 60 ? 10 : this.character.level >= 30 ? 8 : 6;
      if (total - sides < ac) {
        this.spendReaction();
        const d = Dice.roll(this.rng, 1, sides);
        if (total - d < ac) {
          this.log(`Cutting Words (-${d}): the ${m.name}'s attack goes wide (${total - d} vs your AC ${ac}).`);
          return true;
        }
        this.log(`Cutting Words (-${d}) isn't enough to put the ${m.name} off.`);
        return false;
      }
    }
    if (this.reactionChoice("parry")) {
      const p = EmberfallGame.proficiency(this.styleLevel(CombatStyle.Melee));
      if (total < ac + p) {
        this.spendReaction();
        this.log(`Parry! You turn the ${m.name}'s blow aside (${total} vs your AC ${ac}+${p}).`);
        return true;
      }
    }
    if (this.reactionChoice("arcane_deflection") && total < ac + 5) {
      this.spendReaction();
      this.mana -= 3;
      this.log(`Arcane Deflection! A flash of force stops the ${m.name}'s attack (${total} vs your AC ${ac}+5).`);
      return true;
    }
    return false;
  }

  /** A foe missed you: Riposte. */
  private afterMiss(): void {
    if (!this.monsterAlive || !this.reactionChoice("riposte")) return;
    this.spendReaction();
    const die = this.spendSuperiorityDie();
    this.weaponAttack(CombatStyle.Melee, "Riposte: ", false, die);
  }

  /** A foe hit you: Hellish Rebuke. */
  private afterHit(m: MonsterDef, add: { def: MonsterDef; hp: number } | null): void {
    if (!this.reactionChoice("hellish_rebuke")) return;
    this.spendReaction();
    this.mana -= 4;
    let dmg = Dice.roll(this.rng, 2 + Math.floor(this.skills.level(SkillId.Magic) / 30), 10);
    const s = this.monsterSave(this.spellSaveDC);
    if (s.saved) dmg = Math.floor(dmg / 2);
    dmg = Math.max(1, Math.round(dmg * typeMultiplier(m, DamageType.Fire) * this.damageMultiplier));
    this.log(`Hellish Rebuke: flames engulf the ${m.name} for ${dmg} (${s.saved ? "saved" : "failed save"}, ${s.text}).`);
    if (add) {
      add.hp = Math.max(0, add.hp - dmg);
      if (add.hp <= 0) this.log(`The ${m.name} falls.`);
    } else if (this.monsterAlive && this.combatTarget === m) this.dealDamage(CombatStyle.Magic, dmg);
  }


  /** Bleeding from Brutal Strike and Rend; poison from Envenom and weapon poison. */
  private weaponDots(style: CombatStyle, brutal: boolean, rend: boolean): void {
    if (!this.monsterAlive) return;
    const strength = Math.floor(this.skills.level(SkillId.Strength) / 20);
    if (rend) this.inflictDot(DotKind.Bleed, "Rend", 1, 6, strength, 10, 2, style);
    else if (brutal) this.inflictDot(DotKind.Bleed, "Brutal Strike", 1, 4, 0, 8, 1, style);
    if (!this.monsterAlive) return;
    const level = Math.floor(this.styleLevel(style) / 15);
    if (this.isActive(ActiveSkills.Envenom) && this.rng.nextDouble() < 0.5) this.inflictDot(DotKind.Poison, "Envenom", 2, 4, level, 12, 1, style);
    else if (this.potionBuffs.has("weapon_poison") && this.rng.nextDouble() < 0.25) this.inflictDot(DotKind.Poison, "Weapon poison", 1, 6, level, 10, 1, style);
  }

  /** Stunning Strike: the monster saves (d20 + its save bonus) against DC 8 + Attack proficiency + WIS modifier. */
  private tryStun(t: MonsterDef): void {
    const dc = 8 + EmberfallGame.proficiency(this.skills.level(SkillId.Attack)) + this.mod(Ability.Wisdom);
    const s = this.monsterSave(dc);
    if (s.saved) {
      this.log(`Stunning Strike: the ${t.name} shakes it off (${s.text}).`);
      return;
    }
    this.monsterStunnedAttacks = 2;
    this.log(`Stunning Strike: the ${t.name} is stunned and loses its next 2 attacks (${s.text}).`);
  }

  /** Spiritual Weapon: a sure hit for 1d8 + WIS modifier + 1 per 10 Magic levels after each of your attacks. */
  private spiritualWeaponStrike(): void {
    if (!this.isActive(ActiveSkills.SpiritualWeapon) || !this.inCombat || !this.monsterAlive) return;
    const dmg = Math.max(1, Math.round((Dice.roll(this.rng, 1, 8) + this.mod(Ability.Wisdom) + Math.floor(this.skills.level(SkillId.Magic) / 10))
      * this.damageMultiplier));
    this.log(`Your spiritual weapon strikes the ${this.combatTarget!.name} for ${dmg}.`);
    this.dealDamage(CombatStyle.Magic, dmg);
  }

  /** Chance an arrow (Ranged) or sigil (Magic) isn't used up, from the cape you wear. */
  ammoSaveChance(style: CombatStyle): number {
    const cape = this.def(this.equipment.getStack(EquipSlot.Cape).itemId);
    return cape && cape.ammoStyle === style ? cape.ammoSave : 0;
  }

  /** Arrows and sigils your cape has saved since you loaded the game. */
  ammoSaved = 0;

  /** Uses one arrow, unless your quiver saves it. False if the ammo slot is empty. */
  private spendArrow(): boolean {
    const ammo = this.equipment.getStack(EquipSlot.Ammo);
    if (isEmpty(ammo)) return false;
    if (this.rng.nextDouble() < this.ammoSaveChance(CombatStyle.Ranged)) this.ammoSaved++;
    else {
      const left = ammo.count - 1;
      this.equipment.set(EquipSlot.Ammo, left > 0 ? stack(ammo.itemId, left) : EmptyStack);
    }
    return true;
  }

  /** The spell you'll cast: your chosen one if you know it and can afford it, otherwise Ember Bolt. Null when you can't afford even that. */
  get activeSpell(): SpellDef | null {
    const cantrip = this.bestCantrip;
    let chosen = this.content.spells.get(this.selectedSpellId);
    if (!chosen || this.skills.level(SkillId.Magic) < chosen.level) chosen = cantrip;
    if (chosen && this.mana < chosen.mana) chosen = cantrip;
    if (chosen && chosen.sigil && this.countAnywhere(chosen.sigil) <= 0) chosen = cantrip;
    if (chosen && chosen.sigil && this.countAnywhere(chosen.sigil) <= 0) return null;
    return chosen;
  }

  /** The cantrip you fall back on without mana or sigils: the highest you know that you can cast. */
  get bestCantrip(): SpellDef | null {
    const magic = this.skills.level(SkillId.Magic);
    let best = this.content.spells.cantrip;
    for (const s of this.content.spells.all)
      if (s.isCantrip && !s.support && s.level <= magic && (!best || s.level > best.level) && (!s.sigil || this.countAnywhere(s.sigil) > 0)) best = s;
    return best;
  }

  selectSpell(spellId: string): boolean {
    const s = this.content.spells.get(spellId);
    if (!s) return false;
    if (s.support) return this.setSupportSpell(0, s.id);
    if (this.skills.level(SkillId.Magic) < s.level) {
      this.say(`${s.name} needs Magic level ${s.level}.`);
      return false;
    }
    this.selectedSpellId = s.id;
    this.touch();
    return true;
  }

  private castSpell(): void {
    const spell = this.activeSpell;
    const t = this.combatTarget!;
    if (!spell) return;
    this.mana -= spell.mana;
    if (spell.sigil) {
      if (this.rng.nextDouble() < this.ammoSaveChance(CombatStyle.Magic)) this.ammoSaved++;
      else this.consume(spell.sigil, 1);
    }

    const attackBonus = this.toHit(CombatStyle.Magic) + this.buffAttackBonus();
    // Cantrips add only half your spell damage bonus (they are free, after all).
    const flat = spell.isCantrip ? Math.floor(this.damageBonus(CombatStyle.Magic) / 2) : this.damageBonus(CombatStyle.Magic);
    let total = 0;
    const parts: string[] = [];
    const extra = SpellExtras[spell.id];
    // Cantrips gain a die at Magic 30, 60 and 90.
    const dice = spell.diceCount + (spell.isCantrip ? Math.floor(this.skills.level(SkillId.Magic) / 30) : 0);
    for (let i = 0; i < spell.hits; i++) {
      let dmg = Dice.roll(this.rng, dice, spell.diceSides) + spell.perHitBonus + (i === 0 ? flat : 0);
      let crit = false;
      if (spell.saveForHalf || spell.saveNegates) {
        const s = this.monsterSave(this.spellSaveDC);
        if (s.saved) {
          dmg = spell.saveNegates ? 0 : Math.trunc(dmg / 2);
          parts.push(`saved (${s.text})`);
        } else {
          parts.push(`failed save (${s.text})`);
          if (extra?.inflicts && i === 0 && this.monsterAlive) {
            this.monsterConditions.set(extra.inflicts.condition, extra.inflicts.seconds);
            parts.push(ConditionNames[extra.inflicts.condition].toLowerCase());
          }
        }
      } else if (!spell.autoHit) {
        const r = this.rollAttack(attackBonus, this.targetAC);
        if (!r.hit) {
          parts.push(`miss (${r.roll}+${attackBonus})`);
          continue;
        }
        crit = r.crit;
        parts.push(`${crit ? "crit" : "hit"} (${r.roll}+${attackBonus})`);
        if (spell.id === "frost_lance" && this.rng.nextDouble() < 0.3 && !this.monsterSave(this.spellSaveDC).saved) {
          this.monsterConditions.set(Condition.Restrained, 3);
          parts.push("frozen in place");
        }
        if (extra?.inflicts && i === 0 && (!extra.inflicts.save || !this.monsterSave(this.spellSaveDC).saved)) {
          this.monsterConditions.set(extra.inflicts.condition, extra.inflicts.seconds);
          parts.push(ConditionNames[extra.inflicts.condition].toLowerCase());
        }
        if (spell.id === "shocking_grasp") this.monsterTimer += 0.5;
      }
      if (crit) dmg = Math.round(dmg * this.critDamage);
      total += Math.max(0, dmg);
    }
    const type = extra?.type ?? DamageType.Force;
    const typeMult = typeMultiplier(t, type);
    parts.push(`${DamageTypeNames[type].toLowerCase()}${affinityTag(t, type)}`);
    total = Math.round(total * this.damageMultiplier * typeMult);
    if (total > 0 && this.isActive(ActiveSkills.Hex)) {
      const d = Math.round(Dice.roll(this.rng, 1, 6) * typeMultiplier(t, DamageType.Necrotic));
      total += d;
      parts.push(`hex +${d}`);
    }
    const detail = parts.length > 0 ? ` [${parts.join(", ")}]` : "";
    if (total <= 0) {
      this.log(`Your ${spell.name} ${typeMult === 0 ? "does nothing: the " + t.name + " is immune" : "fizzles against the " + t.name}${detail}.`);
      return;
    }
    this.log(`Your ${spell.name} hits the ${t.name} for ${total}${detail}.`);
    if (extra?.area && typeMult > 0) this.splash(Math.round(total / typeMult), type, `Your ${spell.name}`);
    if (extra?.drain) {
      const heal = Math.max(1, Math.round(Math.min(total, this.monsterHp) * extra.drain));
      this.playerHp = Math.min(this.maxHitpoints, this.playerHp + heal);
      this.log(`${spell.name}: you drain ${heal} HP.`);
    }
    this.dealDamage(CombatStyle.Magic, total, spell.hits > 1, false, type);
    if (this.monsterAlive && this.combatTarget === t && this.rng.nextDouble() < spellDotChance(spell)) this.lingering(type, CombatStyle.Magic, spell.name);
  }

  private dealDamage(style: CombatStyle, damage: number, multi = this.multiHit, companion = false, type: DamageType | null = null): void {
    const t = this.combatTarget!;
    const soaked = this.soakWithGuard(damage, multi);
    damage -= soaked;
    const dealt = Math.min(damage, this.monsterHp);
    this.monsterHp -= dealt;
    if (!companion) {
      this.giveCombatXp(style, (dealt + soaked) * EmberfallGame.XpPerDamage * (1 + this.dangerBonus(t)), false);
      this.bossReflect(style, dealt + soaked);
    }
    if (!this.inCombat) return;
    this.bossThresholds();

    if (!companion && this.feats.has(PassiveStat.KsVampiric) && dealt > 0)
      this.playerHp = Math.min(this.maxHitpoints, this.playerHp + Math.max(1, Math.round(dealt * EmberfallGame.VampiricShare)));

    const regen = t.findAbility(MonsterAbilityKind.Regenerate);
    if (regen && regen.stopType !== null && regen.stopType === type && dealt > 0) {
      if (this.regenBlocked <= 0) this.log(`The ${t.name} stops regenerating!`);
      this.regenBlocked = regen.seconds;
    }

    if (this.monsterHp <= 0) {
      this.killMonster();
    } else {
      const enrage = t.findAbility(MonsterAbilityKind.Enrage);
      if (enrage && !this.monsterEnraged && this.monsterHp <= t.hitpoints * enrage.value) {
        this.monsterEnraged = true;
        this.log(`${enrage.name}! The ${t.name} becomes enraged.`);
      }
    }
    this.touch();
  }

  private awardCombatXp(skill: SkillId, baseXp: number): void {
    const xp = baseXp * (this.xpMultiplier + this.passive(PassiveStat.CombatXpPct) + this.houseBonus.skillXp[skill] + this.repXpBonus);
    const levels = this.skills.addXp(skill, xp);
    this.onXpGained.emit(skill, xp);
    if (levels > 0) this.say(`Level up! ${SkillInfo.name(skill)} is now level ${this.skills.level(skill)}.`);
    this.giveCharacterXp(xp);
  }

  private killMonster(): void {
    const m = this.combatTarget!;
    this.monsterAlive = false;
    this.respawnTimer = m.respawnSeconds;
    this.monsterEnraged = false;
    this.kills.set(m.id, (this.kills.get(m.id) ?? 0) + 1);
    // An elite also counts as its normal monster (for quests and unlocks).
    if (m.eliteOf) this.kills.set(m.eliteOf, (this.kills.get(m.eliteOf) ?? 0) + 1);

    this.playerHp = Math.min(this.maxHitpoints, this.playerHp + Math.ceil(this.maxHitpoints * (EmberfallGame.HealOnKill + this.passive(PassiveStat.HealOnKill))));
    const onTask = this.isOnTask(m);
    // Risk and reward: a kill streak and fighting above your level both pay more.
    if (!this.dungeonRun) this.killStreak++;
    const bonus = this.streakBonus + this.dangerBonus(m);
    const gold = Math.round(this.rng.next(m.goldMin, m.goldMax + 1) * (1 + this.passive(PassiveStat.GoldFind) + this.repGoldBonus + bonus + (onTask && this.slayerUnlocks.has("coin_purse") ? 0.25 : 0)));
    this.bagGold(gold);
    const loot = [`${gold} gold`];
    const luck = Math.max(0.5, 1 + 0.1 * this.mod(Ability.Luck) + this.passive(PassiveStat.DropChance) + bonus + (onTask && this.slayerUnlocks.has("keen_eye") ? 0.1 : 0));
    const give = (itemId: string, min: number, max: number) => {
      const amount = this.rng.next(min, max + 1);
      if (itemId === "gold") {
        const coins = amount * Math.max(1, m.level);
        this.bagGold(coins);
        loot.push(`${coins} bonus gold`);
        return;
      }
      itemId = this.lootId(itemId);
      this.bagItem(itemId, amount);
      loot.push(`${amount} x ${this.def(itemId)?.name ?? itemId}`);
    };
    // 100% drops.
    for (const d of m.drops) if (d.table === "always" || (!d.table && d.chance >= 1)) give(d.itemId, d.min, d.max);
    // The main table: one weighted roll (elites always get something; bosses get two rolls).
    const main = m.drops.filter(d => d.table === "main");
    if (main.length) {
      const total = main.reduce((t, d) => t + d.chance * luck, 0);
      const nothing = m.isBoss || m.eliteOf ? 0 : Math.max(0, 1 - total);
      for (let r = 0; r < (m.isBoss ? 2 : 1); r++) {
        let pick = this.rng.nextDouble() * (total + nothing);
        for (const d of main) {
          pick -= d.chance * luck;
          if (pick < 0) { give(d.itemId, d.min, d.max); break; }
        }
      }
    }
    // Tertiary drops: seeds, uniques and other rare things, each rolled on its own.
    for (const d of m.drops) if (d.table === "tertiary" && this.rng.nextDouble() < d.chance * luck) give(d.itemId, d.min, d.max);
    // The rare drop table.
    if (m.level >= 20 && this.rng.nextDouble() < (m.isBoss ? 0.25 : m.eliteOf ? 1 / 16 : 1 / 64) * luck) {
      let pick = this.rng.nextDouble() * RareDropTable.reduce((t, e) => t + e.weight, 0);
      for (const e of RareDropTable) {
        pick -= e.weight;
        if (pick < 0) { give(e.itemId, e.min, e.max); loot[loot.length - 1] += " (rare drop table)"; break; }
      }
    }
    this.log(`The ${m.name} is defeated! Loot: ${loot.join(", ")}.`);
    if (m.isBoss) this.say(`${m.name} is defeated! Loot: ${loot.join(", ")}.`);
    if (onTask) this.slayerKill(m);
    this.afterKillTabletop(m);
    this.rollPet({ kind: "monster", id: m.id }, 0);
    if (this.dungeonRun) this.nextDungeonRoom();
    else this.useTrinket(m);
    this.checkQuestProgress();
    this.focusNextAdd();
  }

  /** Uses up a consumable trinket (salt, holy water) on a kill, and stops if you've run out. */
  private useTrinket(m: MonsterDef): void {
    const t = trinketFor(m);
    if (!t) return;
    if (!t.consumed) {
      if (!this.wearingTrinket(t) && this.combatTarget !== null && !this.pendingSlayerFight)
        this.stopCombat(`You took off your ${t.name.toLowerCase()}, so you can't keep fighting the ${m.name.toLowerCase()}.`);
      return;
    }
    if (this.countAnywhere(t.id) <= 0) return;
    this.consume(t.id, 1);
    if (this.countAnywhere(t.id) > 0 || this.combatTarget === null) return;
    if (this.pendingSlayerFight) return; // a new task is on its way; it'll check for itself
    this.stopCombat(`You've run out of ${t.name.toLowerCase()}. Buy more at the slayer store.`);
  }

  /** The monster's turn: one attack, or several with Multiattack. */
  private monsterTurn(): void {
    this.refreshLegendaryActions();
    if (this.monsterStunnedAttacks > 0) {
      this.monsterStunnedAttacks--;
      this.log(`The ${this.combatTarget!.name} is stunned and can't attack.`);
      return;
    }
    const multi = this.combatTarget!.findAbility(MonsterAbilityKind.Multiattack);
    const attacks = multi ? Math.max(1, Math.floor(multi.value)) : 1;
    for (let i = 0; i < attacks && this.inCombat && this.monsterAlive; i++) this.monsterAttack();
  }

  private monsterAttack(): void {
    const m = this.combatTarget!;
    const special = this.bossSpecialDue();
    if (special) {
      this.bossSpecial(special.name, special.mult, special.save, special.stun, special.fire);
      return;
    }
    if (this.isActive(ActiveSkills.MistyStep)) {
      this.buffs.delete(ActiveSkills.MistyStep);
      this.log(`Misty Step! You vanish and the ${m.name}'s attack hits only mist.`);
      return;
    }
    if (this.attackFamiliar(m)) return;
    if (this.mirrorImageTakes(m)) return;
    if (!this.playerConditions.has(Condition.Restrained) && !this.dying && this.rng.nextDouble() < this.evasion) {
      this.log(`You dodge the ${m.name}'s attack.`);
      return;
    }
    const toHit = m.toHit - (this.isActive(ActiveSkills.BardicInspiration) ? 2 : 0) + (this.isActive(ActiveSkills.RecklessAttack) ? 3 : 0)
      + (hasDot(this.playerDots, DotKind.Sear) ? DotEffects.searToHit : 0);
    const roll = this.monsterD20();
    const crit = roll === 20;
    const ac = this.armorClass;
    if (roll === 1 || (!crit && roll + toHit < ac)) {
      this.log(`The ${m.name} misses you (${roll}+${toHit} vs your AC ${ac}).`);
      this.afterMiss();
      return;
    }
    if (this.defensiveReaction(m, roll + toHit, ac, crit)) return;
    let damage = Dice.roll(this.rng, m.diceCount, m.diceSides) + m.damageBonus;
    if (crit) damage += Dice.roll(this.rng, m.diceCount, m.diceSides);
    if (this.monsterEnraged) damage = Math.round(damage * 1.5);
    damage = Math.max(1, Math.round(damage * this.bossDamageMultiplier * (1 - this.damageReduction) * this.attackDamageTakenMultiplier
      * (this.monsterDisarmed > 0 ? DisarmedDamage : 1) * (hasDot(this.monsterDots, DotKind.Poison) ? 1 - DotEffects.poisonWeaken : 1)));
    const taken = this.takeDamage(damage, `${crit ? "CRITICAL! " : ""}The ${m.name} hits you for ${damage}.`, `the ${m.name}`, crit);
    if (!this.inCombat || this.dying) return;
    this.tryInflictCondition(m, conditionAttackOf(m), false);
    if (!this.inCombat) return;

    const drain = m.findAbility(MonsterAbilityKind.Drain);
    if (drain && taken > 0 && !hasDot(this.monsterDots, DotKind.Rot)) {
      const heal = Math.max(1, Math.round(taken * drain.value));
      this.monsterHp = Math.min(m.hitpoints, this.monsterHp + heal);
      this.log(`${drain.name}: the ${m.name} heals ${heal}.`);
    }
    for (const poison of m.abilities) {
      if (poison.kind !== MonsterAbilityKind.Poison || this.rng.nextDouble() >= poison.chance || !this.inCombat) continue;
      const s = this.playerSave(poison.save, poison.dc);
      const save = `${AbilityInfo.shortName(poison.save)} save ${s.total} vs DC ${poison.dc}`;
      if (s.saved) this.log(`You resist the ${poison.name.toLowerCase()} (${save}).`);
      else {
        this.suffer(makeDot(poison.dot, poison.name, poison.diceCount, poison.diceSides, 0, poison.seconds));
        this.log(`${poison.name}: you are ${DotInfo.state(poison.dot)} (${save}).`);
      }
    }
    const stun = m.findAbility(MonsterAbilityKind.Stun);
    if (stun && this.rng.nextDouble() < stun.chance) {
      if (this.feats.has(PassiveStat.KsUnwavering)) {
        this.log(`${stun.name} has no effect: your stance is unwavering.`);
      } else {
        const s = this.playerSave(stun.save, stun.dc);
        const save = `${AbilityInfo.shortName(stun.save)} save ${s.total} vs DC ${stun.dc}`;
        if (s.saved) this.log(`You shrug off the ${stun.name.toLowerCase()} (${save}).`);
        else {
          this.playerTimer += stun.seconds;
          this.log(`${stun.name}: you are stunned for ${stun.seconds}s (${save}).`);
        }
      }
    }
    if (this.inCombat && !this.dying && this.combatTarget === m && this.monsterAlive) this.afterHit(m, null);
  }

  // ------------------------------------------------------------------ boss mechanics

  private bossAttacks = 0;
  private bossFightSeconds = 0;
  bossAirborne = 0;
  private bossFlightTimer = 0;
  bossGuard = 0;
  private bossGuardsUsed = 0;
  curseStacks = 0;
  private bossCurseTimer = 0;
  bossPhase = false;
  private bossBurn = 0;
  private multiHit = false;

  private mech<K extends BossMechanic["kind"]>(kind: K): Extract<BossMechanic, { kind: K }> | null {
    const t = this.combatTarget;
    return (t?.mechanics.find(m => m.kind === kind) as Extract<BossMechanic, { kind: K }>) ?? null;
  }

  private resetBoss(t: MonsterDef): void {
    this.bossAttacks = 0;
    this.bossFightSeconds = 0;
    this.bossAirborne = 0;
    this.bossGuard = 0;
    this.bossGuardsUsed = 0;
    this.curseStacks = 0;
    this.bossPhase = false;
    this.bossBurn = 0;
    const flight = t.mechanics.find(m => m.kind === "flight");
    this.bossFlightTimer = flight && flight.kind === "flight" ? flight.every : 0;
    const curse = t.mechanics.find(m => m.kind === "curse");
    this.bossCurseTimer = curse && curse.kind === "curse" ? curse.every : 0;
  }

  /** The target's Armor Class right now (phases can change it). */
  get targetAC(): number {
    const phase = this.mech("phase");
    return this.combatTarget!.armorClass + (phase && this.bossPhase ? phase.ac : 0)
      - (hasDot(this.monsterDots, DotKind.Puncture)?.stacks ?? 0) * DotEffects.punctureAc
      - (hasDot(this.monsterDots, DotKind.Sear) ? DotEffects.searToHit : 0);
  }

  /** Enrage timers and phases make a boss hit harder. */
  get bossDamageMultiplier(): number {
    let m = 1;
    const enrage = this.mech("enrage");
    if (enrage && this.bossFightSeconds > enrage.after) m += enrage.step * (1 + Math.floor((this.bossFightSeconds - enrage.after) / enrage.every));
    const phase = this.mech("phase");
    if (phase && this.bossPhase) m *= phase.damageMult;
    return m;
  }

  /** Fire is halved by an antifire draught and again by Ward against Flame. */
  get fireProtection(): number {
    let f = 1;
    if (this.potionBuffs.has("antifire_draught")) f *= 0.5;
    if (this.activeBlessings.has("fire_ward") && this.prayerPoints > 0) f *= 0.5;
    if (this.ancestryId === "tiefling") f *= 2 / 3;
    return f;
  }

  private nextBossEvent(): number {
    if (!this.monsterAlive) return Number.MAX_VALUE;
    let t = Number.MAX_VALUE;
    if (this.mech("flight")) t = Math.min(t, this.bossAirborne > 0 ? this.bossAirborne : this.bossFlightTimer);
    if (this.mech("curse")) t = Math.min(t, this.bossCurseTimer);
    return Math.max(0.05, t);
  }

  private tickBoss(seconds: number): void {
    const t = this.combatTarget;
    if (!t || !this.monsterAlive || t.mechanics.length === 0) return;
    this.bossFightSeconds += seconds;
    const flight = this.mech("flight");
    if (flight) {
      if (this.bossAirborne > 0) {
        this.bossAirborne -= seconds;
        if (this.bossAirborne <= 0) {
          this.bossAirborne = 0;
          this.bossSpecial(flight.landName, flight.landMult, flight.save, 0, false);
          if (!this.inCombat) return;
        }
      } else {
        this.bossFlightTimer -= seconds;
        if (this.bossFlightTimer <= 0) {
          this.bossFlightTimer = flight.every;
          this.bossAirborne = flight.duration;
          this.log(`The ${t.name} takes to the air!`);
        }
      }
    }
    const curse = this.mech("curse");
    if (curse) {
      this.bossCurseTimer -= seconds;
      if (this.bossCurseTimer <= 0) {
        this.bossCurseTimer = curse.every;
        if (this.activeBlessings.size > 0 && this.prayerPoints >= 5) {
          this.prayerPoints -= 5;
          this.log(`${curse.name}! Your blessings burn it away (5 prayer).`);
        } else if (this.curseStacks < curse.maxStacks) {
          this.curseStacks++;
          this.log(`${curse.name}! Your Armor Class drops (-${this.curseStacks}).`);
        }
      }
    }
    const phase = this.mech("phase");
    if (phase && this.bossPhase && phase.burn > 0) {
      this.bossBurn += this.maxHitpoints * phase.burn * seconds * this.fireProtection;
      const whole = Math.floor(this.bossBurn);
      if (whole > 0) {
        this.bossBurn -= whole;
        this.takeDamage(whole, `${phase.name}: you burn for ${whole}.`, `the ${t.name}`);
      }
    }
  }

  /** The special attack due now, if this attack is the boss's turn for it. */
  private bossSpecialDue(): Extract<BossMechanic, { kind: "special" }> | null {
    const special = this.mech("special");
    if (!special) return null;
    this.bossAttacks++;
    return this.bossAttacks % special.every === 0 ? special : null;
  }

  /** A heavy hit that can't miss. A save halves it and avoids its stun; fire protection cuts fire. */
  private bossSpecial(name: string, mult: number, save: Ability | null, stun: number, fire: boolean): void {
    const m = this.combatTarget!;
    let damage = (Dice.roll(this.rng, m.diceCount, m.diceSides) + m.damageBonus) * mult * this.bossDamageMultiplier;
    let saveText = "";
    let saved = false;
    if (save !== null) {
      const dc = 10 + Math.floor(m.level / 5);
      const s = this.playerSave(save, dc);
      saved = s.saved;
      if (saved) damage /= 2;
      saveText = ` (${AbilityInfo.shortName(save)} save ${s.total} vs DC ${dc}${saved ? ", half" : ""})`;
    }
    if (fire) damage *= this.fireProtection;
    damage = Math.max(1, Math.round(damage * (1 - this.damageReduction)));
    this.takeDamage(damage, `${name}! The ${m.name} hits you for ${damage}${saveText}.`, `the ${m.name}`);
    if (this.inCombat && stun > 0 && !saved && !this.feats.has(PassiveStat.KsUnwavering)) {
      this.playerTimer += stun;
      this.log(`You're stunned for ${stun}s.`);
    }
  }

  /** Stone guards soak damage first; multi-hit attacks count double against them. Returns damage soaked. */
  private soakWithGuard(damage: number, multi: boolean): number {
    if (this.bossGuard <= 0) return 0;
    const effective = multi ? damage * 2 : damage;
    const absorbed = Math.min(this.bossGuard, effective);
    this.bossGuard -= absorbed;
    if (this.bossGuard <= 0) this.log(`The ${this.combatTarget!.name}'s guard crumbles!`);
    return Math.min(damage, Math.round(multi ? absorbed / 2 : absorbed));
  }

  private bossReflect(style: CombatStyle, amount: number): void {
    const reflect = this.mech("reflect");
    if (!reflect || reflect.style !== style || amount <= 0) return;
    const back = Math.max(1, Math.round(amount * reflect.pct));
    this.takeDamage(back, `${reflect.name}: ${back} damage reflects back at you.`, `the ${this.combatTarget!.name}`);
  }

  /** Guards and phases that start at a share of the boss's HP. */
  private bossThresholds(): void {
    const t = this.combatTarget!;
    if (this.monsterHp <= 0) return;
    const share = this.monsterHp / t.hitpoints;
    const guard = this.mech("guard");
    if (guard && this.bossGuardsUsed < guard.thresholds.length && share <= guard.thresholds[this.bossGuardsUsed]) {
      this.bossGuardsUsed++;
      this.bossGuard = Math.round(t.hitpoints * guard.shield);
      this.log(`${guard.name}! The ${t.name} raises a guard (${this.bossGuard}).`);
    }
    const phase = this.mech("phase");
    if (phase && !this.bossPhase && share <= phase.below) {
      this.bossPhase = true;
      this.log(`${phase.name}! The ${t.name} changes.`);
    }
  }

  /** Short notes on the boss's state for the fight panel. */
  get bossStatus(): string[] {
    const t = this.combatTarget;
    if (!t || !this.monsterAlive || t.mechanics.length === 0) return [];
    const out: string[] = [];
    const special = this.mech("special");
    if (special) {
      const left = special.every - (this.bossAttacks % special.every);
      out.push(left === 1 ? `${special.name} next!` : `${special.name} in ${left} attacks`);
    }
    if (this.mech("flight")) out.push(this.bossAirborne > 0 ? `Airborne (${Math.ceil(this.bossAirborne)}s)` : `Takes off in ${Math.ceil(this.bossFlightTimer)}s`);
    if (this.bossGuard > 0) out.push(`Guard ${this.bossGuard}`);
    if (this.curseStacks > 0) out.push(`Cursed -${this.curseStacks} AC`);
    const enrage = this.mech("enrage");
    if (enrage) out.push(this.bossFightSeconds > enrage.after ? `Enraged +${Math.round((this.bossDamageMultiplier - 1) * 100)}%` : `Enrage in ${Math.ceil(enrage.after - this.bossFightSeconds)}s`);
    if (this.bossPhase) out.push(this.mech("phase")!.name);
    return out;
  }

  /** Rage (30% less) and Uncanny Dodge (half) on monster weapon attacks. */
  private get attackDamageTakenMultiplier(): number {
    return (this.isActive(ActiveSkills.Rage) ? 0.7 : 1) * (this.isActive(ActiveSkills.UncannyDodge) ? 0.5 : 1);
  }

  private breathAttack(breath: MonsterAbility): void {
    let damage = Dice.roll(this.rng, breath.diceCount, breath.diceSides);
    const s = this.playerSave(breath.save, breath.dc);
    if (s.saved) damage = Math.trunc(damage / 2);
    damage = Math.max(1, Math.round(damage * (1 - this.damageReduction)));
    this.takeDamage(damage, `${breath.name}! You take ${damage} (${AbilityInfo.shortName(breath.save)} save ${s.total} vs DC ${breath.dc}${s.saved ? ", half" : ", failed"}).`,
      `the ${this.combatTarget!.name}`);
  }

  /** Applies damage to you (through Mana Shield), eats food if needed, and handles defeat. Returns HP lost. */
  private takeDamage(damage: number, logLine: string, source: string, crit = false): number {
    if (this.dying) {
      this.deathFailures += crit ? 2 : 1;
      this.log(`${logLine} You're down: ${crit ? "two death save failures" : "a death save failure"} (${this.deathSuccesses} up, ${Math.min(3, this.deathFailures)} down).`);
      if (this.deathFailures >= 3) this.defeated(source);
      this.touch();
      return 0;
    }
    if (this.isActive(ActiveSkills.ArcaneWard) && this.wardHp > 0) {
      const absorbed = Math.min(damage, Math.floor(this.wardHp));
      this.wardHp -= absorbed;
      damage -= absorbed;
      logLine += ` (Arcane Ward absorbs ${absorbed}${this.wardHp <= 0 ? " and breaks" : ""})`;
    }
    this.playerHp -= damage;
    this.log(logLine);
    this.useLowHealthSkills();
    if (!this.inCombat) this.tryAutoEat();
    if (this.playerHp <= 0 && this.ancestryId === "half_orc" && !this.relentlessUsed) {
      this.relentlessUsed = true;
      this.playerHp = 1;
      this.log("Relentless endurance! You refuse to fall, and stay standing with 1 HP.");
    }
    if (this.playerHp <= 0) {
      this.playerHp = 0;
      this.fallUnconscious(source);
    }
    this.touch();
    return damage;
  }

  /** Eats banked food closest to the missing HP while below the auto-eat threshold. */
  /** Eats banked food while below the auto-eat line, up to `bites` items. In combat that's one bite, and it takes your turn. */
  private tryAutoEat(bites = Number.MAX_SAFE_INTEGER): number {
    if (this.autoEatThreshold <= 0) return 0;
    let eaten = 0;
    while (eaten < bites && this.playerHp > 0 && this.playerHp < this.maxHitpoints * this.autoEatThreshold) {
      const missing = this.maxHitpoints - this.playerHp;
      let best: ItemDef | null = null;
      for (let i = 0; i < this.bank.usedSlots; i++) {
        const s = this.bank.get(i);
        const def = isEmpty(s) ? null : this.def(s.itemId);
        if (!def || def.heals <= 0) continue;
        const better = !best
          || (def.heals <= missing && (best.heals > missing || def.heals > best.heals))
          || (def.heals > missing && best.heals > missing && def.heals < best.heals);
        if (better) best = def;
      }
      if (!best) return eaten;
      this.bank.remove(best.id, 1);
      const healed = hasDot(this.playerDots, DotKind.Rot) ? Math.round(best.heals * (1 - DotEffects.rotHealing)) : best.heals;
      this.playerHp = Math.min(this.maxHitpoints, this.playerHp + healed);
      eaten++;
      this.log(`You eat the ${best.name.toLowerCase()} (+${healed} HP${healed < best.heals ? ", rotting" : ""})${this.inCombat ? ", and that's your turn" : ""}.`);
    }
    return eaten;
  }

  setAutoEat(threshold: number): void {
    this.autoEatThreshold = clamp(threshold, 0, 0.9);
    this.touch();
  }

  // ================================================================== active skills

  private readonly cooldowns = new Map<string, number>();
  private readonly buffs = new Map<string, number>();
  private readonly manualOnly = new Set<string>();

  /** True if one of your feats grants this ability. */
  hasActiveSkill(id: string): boolean {
    const f = this.content.feats.forActiveSkill(id);
    return (!!f && this.feats.hasFeat(f.id)) || this.classGrants(id);
  }

  /** A class action: your class has reached the feature that grants this active skill. */
  classGrants(id: string): boolean {
    return !!this.classDef?.features.some(f => f.actives?.includes(id) && this.character.level >= f.level);
  }

  get unlockedActiveSkills(): ActiveSkillDef[] {
    return ActiveSkills.ids.filter(id => this.hasActiveSkill(id)).map(id => ActiveSkills.get(id)!);
  }

  isActive(id: string): boolean {
    return (this.buffs.get(id) ?? 0) > 0;
  }

  /** True while a strike ability is waiting for your next attack. */
  isPending(id: string): boolean {
    return this.pendingStrikes.has(id);
  }

  buffLeft(id: string): number {
    return Math.max(0, this.buffs.get(id) ?? 0);
  }

  cooldownLeft(id: string): number {
    return Math.max(0, this.cooldowns.get(id) ?? 0);
  }

  isAutoUse(id: string): boolean {
    return !this.manualOnly.has(id);
  }

  setAutoUse(id: string, auto: boolean): void {
    if (auto) this.manualOnly.delete(id);
    else this.manualOnly.add(id);
    this.touch();
  }

  /** Null if the ability can be used now, otherwise why not. */
  activeSkillProblem(id: string): string | null {
    const def = ActiveSkills.get(id);
    if (!def || !this.hasActiveSkill(id)) return "Take its feat first (Feats tab).";
    if (this.cooldownLeft(id) > 0) return `${def.name} is ready in ${Math.ceil(this.cooldownLeft(id))}s.`;
    if (this.pendingStrikes.has(id)) return `${def.name} is ready for your next attack.`;
    if (def.style !== CombatStyle.None && this.style !== def.style) return `${def.name} needs a ${CombatStyles.name(def.style).toLowerCase()} weapon.`;
    if (def.weaponOnly && this.style === CombatStyle.Magic) return `${def.name} needs a melee or ranged weapon.`;
    if (def.mana > 0 && this.mana < def.mana) return `${def.name} needs ${def.mana} mana.`;
    switch (def.trigger) {
      case ActiveSkillTrigger.Gathering:
        return this.currentActivity && this.currentActivity.isGathering ? null : "Use it while gathering.";
      case ActiveSkillTrigger.Production:
        return this.currentActivity && !this.currentActivity.isGathering ? null : "Use it while making things.";
      case ActiveSkillTrigger.LowHealth:
        if (!this.inCombat) return "Use it in a fight.";
        return this.playerHp >= this.maxHitpoints ? "You're at full health." : null;
      default:
        if (!this.inCombat) return "Use it in a fight.";
        if (id === ActiveSkills.Volley && this.equipment.isEmpty(EquipSlot.Ammo)) return "No arrows.";
        if (!this.monsterAlive) return "Wait for the next monster.";
        return null;
    }
  }

  /** Uses an ability by hand. */
  useActiveSkill(id: string): boolean {
    const problem = this.activeSkillProblem(id);
    if (problem) {
      this.say(problem);
      return false;
    }
    this.activate(ActiveSkills.get(id)!);
    this.touch();
    return true;
  }

  private heal(amount: number, what: string): void {
    const before = this.playerHp;
    this.playerHp = Math.min(this.maxHitpoints, this.playerHp + Math.max(1, Math.round(amount)));
    this.log(`${what}! You recover ${this.playerHp - before} HP.`);
  }

  private activate(def: ActiveSkillDef): void {
    this.cooldowns.set(def.id, def.cooldown);
    if (def.duration > 0) this.buffs.set(def.id, def.duration);
    if (def.id === ActiveSkills.ArcaneWard) this.wardHp = 2 * this.skills.level(SkillId.Magic) + 5 * Math.max(0, this.spellMod);
    if (def.mana > 0) this.mana = Math.max(0, this.mana - def.mana);
    switch (def.id) {
      case ActiveSkills.Immolate:
        this.inflictDot(DotKind.Burn, "Immolate", 2, 6, Math.floor(this.skills.level(SkillId.Magic) / 10), 12, 1, CombatStyle.Magic);
        break;
      case ActiveSkills.BrutalStrike:
      case ActiveSkills.DivineSmite:
      case ActiveSkills.StunningStrike:
      case ActiveSkills.SneakAttack:
      case ActiveSkills.Rend:
        this.pendingStrikes.add(def.id);
        this.log(`You ready ${def.name}.`);
        break;
      case ActiveSkills.ActionSurge:
        this.log("Action Surge!");
        for (let i = 0; i < 2 && this.inCombat && this.monsterAlive; i++) this.playerAttack();
        break;
      case ActiveSkills.Volley:
        this.log("You loose a Volley!");
        for (let i = 0; i < 3 && this.inCombat && this.monsterAlive; i++) {
          if (!this.spendArrow()) break;
          this.multiHit = true;
          this.weaponAttack(CombatStyle.Ranged, "Volley: ", false);
          this.multiHit = false;
        }
        break;
      case ActiveSkills.SecondWind:
        this.heal(this.maxHitpoints * EmberfallGame.SecondWindHeal, "Second Wind");
        break;
      case ActiveSkills.LayOnHands:
        this.heal(5 * this.character.level, "Lay on Hands");
        break;
      case ActiveSkills.HealingWord:
        this.heal(Dice.roll(this.rng, 2, 4) + 3 * Math.max(0, this.mod(Ability.Wisdom)) + this.skills.level(SkillId.Magic) / 2, "Healing Word");
        break;
      case ActiveSkills.ArtisansFocus:
      case ActiveSkills.BountifulHarvest:
        this.say(`${def.name}! ${def.description}`);
        break;
      default:
        this.log(`${def.name}! ${def.description}`);
    }
  }

  private tickActiveSkills(seconds: number): void {
    for (const map of [this.cooldowns, this.buffs]) {
      for (const [key, value] of [...map]) {
        const left = value - seconds;
        if (left <= 0) map.delete(key);
        else map.set(key, left);
      }
    }
    let expired = false;
    for (const [id, value] of [...this.potionBuffs]) {
      const left = value - seconds;
      if (left <= 0) {
        this.potionBuffs.delete(id);
        expired = true;
      } else this.potionBuffs.set(id, left);
    }
    if (expired) this.recalcBoosts();
  }

  /** Auto-uses combat abilities that are ready. Healing waits for low health. */
  private useCombatSkills(): void {
    if (!this.inCombat) return;
    this.keepPotionsUp("combat");
    for (const id of ActiveSkills.ids) {
      const def = ActiveSkills.get(id)!;
      if (def.trigger !== ActiveSkillTrigger.InCombat || !this.isAutoUse(id) || !this.hasActiveSkill(id)) continue;
      if (!this.activeSkillProblem(id)) this.activate(def);
      if (!this.inCombat) return;
    }
    this.useLowHealthSkills();
  }

  /** Below 40% HP, uses ready healing abilities one at a time until you're back above it. */
  private useLowHealthSkills(): void {
    for (const id of ActiveSkills.ids) {
      if (!this.inCombat || this.playerHp <= 0 || this.playerHp >= this.maxHitpoints * EmberfallGame.SecondWindThreshold) return;
      const def = ActiveSkills.get(id)!;
      if (def.trigger !== ActiveSkillTrigger.LowHealth || !this.isAutoUse(id) || !this.hasActiveSkill(id)) continue;
      if (!this.activeSkillProblem(id)) this.activate(def);
    }
  }

  private useSkillingSkills(): void {
    if (!this.currentActivity) return;
    for (const id of [ActiveSkills.ArtisansFocus, ActiveSkills.BountifulHarvest]) {
      if (!this.isAutoUse(id) || !this.hasActiveSkill(id)) continue;
      if (!this.activeSkillProblem(id)) this.activate(ActiveSkills.get(id)!);
    }
  }

  private get hasSkillingSkill(): boolean {
    return this.hasActiveSkill(ActiveSkills.ArtisansFocus) || this.hasActiveSkill(ActiveSkills.BountifulHarvest);
  }

  /** Combat buffs and readied strikes end when the fight does. Cooldowns keep running. */
  private endCombatBuffs(): void {
    this.pendingStrikes.clear();
    this.monsterStunnedAttacks = 0;
    for (const id of ActiveSkills.ids) {
      const def = ActiveSkills.get(id)!;
      if (def.trigger === ActiveSkillTrigger.InCombat) this.buffs.delete(id);
    }
  }

  private resetActiveSkills(): void {
    this.cooldowns.clear();
    this.buffs.clear();
    this.pendingStrikes.clear();
  }

  // ================================================================== potions

  potionDef(id: string): PotionDef | null {
    return this.content.potions.find(p => p.id === id) ?? null;
  }

  /** Seconds left on a potion's effect (0 if it isn't running). */
  potionLeft(id: string): number {
    return Math.max(0, this.potionBuffs.get(id) ?? 0);
  }

  get runningPotions(): { def: PotionDef; left: number }[] {
    return [...this.potionBuffs].map(([id, left]) => ({ def: this.potionDef(id)!, left })).filter(p => p.def);
  }

  /** Drinks a potion from the bank. Healing potions heal now, prayer potions restore prayer, the rest run for 5 minutes. */
  drinkPotion(id: string, quiet = false): boolean {
    const p = this.potionDef(id);
    if (!p || this.bank.count(id) <= 0) {
      if (!quiet) this.say("You don't have that potion in your bank.");
      return false;
    }
    this.bank.remove(id, 1);
    if (p.heals > 0) {
      this.playerHp = Math.min(this.maxHitpoints, this.playerHp + p.heals);
      this.log(`You drink the ${p.name.toLowerCase()} (+${p.heals} HP).`);
    } else if (p.prayer > 0) {
      const before = this.prayerPoints;
      this.restorePrayer(this.maxPrayer * p.prayer + 5);
      this.log(`You drink a ${p.name.toLowerCase()} (+${Math.round(this.prayerPoints - before)} prayer).`);
    } else {
      this.potionBuffs.set(id, p.duration * (1 + this.houseBonus.potion));
      this.recalcBoosts();
      if (!quiet) this.say(`You drink the ${p.name.toLowerCase()}.`);
      else this.log(`You drink the ${p.name.toLowerCase()}.`);
    }
    this.clampVitals();
    this.touch();
    return true;
  }

  setAutoPotion(id: string, on: boolean): void {
    if (on) this.autoPotions.add(id);
    else this.autoPotions.delete(id);
    this.touch();
  }

  /** Re-drinks kept-up potions that ran out, if they're in the bank. Prayer potions wait until prayer is low. */
  private keepPotionsUp(context: "combat" | "skilling"): void {
    for (const id of this.autoPotions) {
      const p = this.potionDef(id);
      if (!p || p.heals > 0 || this.bank.count(id) <= 0) continue;
      if (p.prayer > 0) continue; // drunk by refillPrayer when prayer runs low
      if (p.context === context && !this.potionBuffs.has(id)) this.drinkPotion(id, true);
    }
  }

  // ================================================================== prayer

  get maxPrayer(): number {
    return 10 + this.skills.level(SkillId.Prayer);
  }

  blessingDef(id: string): BlessingDef | null {
    return this.content.blessings.find(b => b.id === id) ?? null;
  }

  /** Offer bones from the bank automatically when prayer runs low. */
  autoOffer = true;
  /** Bones offered automatically since the game loaded. */
  bonesOffered = 0;

  /** Blessings you can keep on at once: 1, plus 1 per 20 Prayer levels (5 at level 80). */
  get blessingSlots(): number {
    return Math.min(5, 1 + Math.floor(this.skills.level(SkillId.Prayer) / 20));
  }

  /** Higher Prayer makes blessings cheaper: -0.5% drain per level. */
  get prayerDrainMultiplier(): number {
    return 0.5 * (1 - this.skills.level(SkillId.Prayer) / 200) * Math.max(0.2, 1 - this.houseBonus.prayerDrain);
  }

  /** Prayer points a second used by your active blessings of one kind, while they're in use. */
  prayerDrainFor(context: "combat" | "skilling"): number {
    let d = 0;
    for (const id of this.activeBlessings) {
      const b = this.blessingDef(id);
      if (b && b.context === context) d += b.drain;
    }
    return d * this.prayerDrainMultiplier;
  }

  /** What your blessings are using right now. */
  get prayerDrain(): number {
    if (this.inCombat) return this.prayerDrainFor("combat");
    if (this.currentActivity && !this.gatheringPaused) return this.prayerDrainFor("skilling");
    return 0;
  }

  /** Why a blessing can't be switched on, or null. */
  blessingProblem(id: string): string | null {
    const b = this.blessingDef(id);
    if (!b) return "Unknown blessing.";
    if (this.activeBlessings.has(id)) return null;
    if (this.skills.level(SkillId.Prayer) < b.level) return `${b.name} needs Prayer level ${b.level}.`;
    if (this.activeBlessings.size >= this.blessingSlots)
      return `You can keep ${this.blessingSlots} blessing${this.blessingSlots > 1 ? "s" : ""} on at Prayer ${this.skills.level(SkillId.Prayer)}. Switch one off first.`;
    return null;
  }

  /** Switches a blessing on or off. */
  toggleBlessing(id: string): boolean {
    const b = this.blessingDef(id);
    if (!b) return false;
    if (this.activeBlessings.has(id)) this.activeBlessings.delete(id);
    else {
      const problem = this.blessingProblem(id);
      if (problem) {
        this.say(problem);
        return false;
      }
      this.activeBlessings.add(id);
    }
    this.recalcBoosts();
    this.touch();
    return true;
  }

  setAutoOffer(on: boolean): void {
    this.autoOffer = on;
    this.touch();
  }

  /** Bones in the bank that can be offered, cheapest first. */
  get offerableBones(): string[] {
    const lvl = this.skills.level(SkillId.Prayer);
    return Object.keys(BonePrayer).filter(id => this.bank.count(id) > 0 && lvl >= (BoneLevels[id] ?? 1));
  }

  private drainPrayer(seconds: number, context: "combat" | "skilling"): void {
    const d = this.prayerDrainFor(context);
    if (d <= 0) return;
    if (this.prayerPoints < this.maxPrayer * 0.3) this.refillPrayer();
    if (this.prayerPoints <= 0) return;
    this.prayerPoints = Math.max(0, this.prayerPoints - d * seconds);
    if (this.prayerPoints < this.maxPrayer * 0.3) this.refillPrayer();
    if (this.prayerPoints <= 0) {
      this.log("You've run out of prayer points. Your blessings fade until you rest, offer bones or drink a prayer restore.");
      this.recalcBoosts();
    }
  }

  /** Tops prayer up from the bank: kept-up prayer potions first, then bones (if auto-offer is on). */
  private refillPrayer(): void {
    const low = () => this.prayerPoints < this.maxPrayer * 0.3;
    for (const id of this.autoPotions) {
      if (!low()) return;
      const p = this.potionDef(id);
      if (p && p.prayer > 0 && this.bank.count(id) > 0) this.drinkPotion(id, true);
    }
    if (!this.autoOffer) return;
    let guard = 0;
    while (low() && guard++ < 20) {
      const bone = this.offerableBones[0];
      if (!bone) return;
      this.bank.remove(bone, 1);
      this.restorePrayer(BonePrayer[bone]);
      this.bonesOffered++;
      this.gainSkillXp(SkillId.Prayer, BoneXp[bone] ?? 0);
    }
  }

  private restorePrayer(points: number): void {
    if (this.prayerPoints >= this.maxPrayer) return;
    const wasEmpty = this.prayerPoints <= 0;
    this.prayerPoints = Math.min(this.maxPrayer, this.prayerPoints + points);
    if (wasEmpty && this.prayerPoints > 0) this.recalcBoosts();
  }

  // ================================================================== house (Construction)

  /** -1 until you buy the shack, then an index into HouseTiers. */
  houseTier = -1;
  readonly houseRooms: { room: string; builds: Record<string, number> }[] = [];
  altarGraceLeft = 0;
  altarGraceTier = 0;
  /** Pray at the altar again by itself when its grace runs out (if you can reach it and have a blessing on). */
  autoAltar = true;
  private houseBonus = EmberfallGame.emptyHouseBonus();
  /** Bank slots the strongbox has added so far. */
  private houseBankSlots = 0;

  private static emptyHouseBonus() {
    return {
      stats: new Array<number>(PassiveStatCount).fill(0), skillSpeed: new Array<number>(SkillCount).fill(0),
      skillXp: new Array<number>(SkillCount).fill(0), travel: 0, potion: 0, prayerDrain: 0, growth: 0, bank: 0, altar: 0, portal: false,
    };
  }

  get hasHouse(): boolean {
    return this.houseTier >= 0;
  }

  get houseTierDef(): HouseTierDef | null {
    return this.hasHouse ? HouseTiers[this.houseTier] : null;
  }

  get nextHouseTier(): HouseTierDef | null {
    return HouseTiers[this.houseTier + 1] ?? null;
  }

  get roomSlots(): number {
    return this.houseTierDef?.rooms ?? 0;
  }

  roomDef(id: string): RoomDef | null {
    return Rooms.find(r => r.id === id) ?? null;
  }

  /** The house's combined bonuses (read-only view for the UI). */
  get houseBonuses(): Readonly<ReturnType<typeof EmberfallGame.emptyHouseBonus>> {
    return this.houseBonus;
  }

  /** Why you can't pay for a build (level, gold, materials in the bank), or null. */
  buildCostProblem(cost: BuildCost): string | null {
    if (this.skills.level(SkillId.Construction) < cost.level) return `Needs Construction ${cost.level}.`;
    if (this.gold < cost.gold) return `Needs ${fmt(cost.gold)} gold.`;
    const missing = cost.materials.filter(m => this.bank.count(m.itemId) < m.count);
    if (missing.length) return "Needs " + missing.map(m => `${m.count - this.bank.count(m.itemId)} more ${this.def(m.itemId)?.name.toLowerCase() ?? m.itemId}`).join(", ") + ".";
    return null;
  }

  private payBuild(cost: BuildCost): void {
    this.gold -= cost.gold;
    for (const m of cost.materials) this.bank.remove(m.itemId, m.count);
    if (cost.xp > 0) this.gainSkillXp(SkillId.Construction, cost.xp);
  }

  houseProblem(): string | null {
    const next = this.nextHouseTier;
    if (!next) return "Your keep can't get any grander.";
    return this.buildCostProblem(next);
  }

  /** Buys the shack, or upgrades the house to its next tier. */
  upgradeHouse(): boolean {
    const problem = this.houseProblem();
    if (problem) {
      this.say(problem);
      return false;
    }
    const next = this.nextHouseTier!;
    this.payBuild(next);
    this.houseTier++;
    this.say(this.houseTier === 0 ? `You buy a ${next.name.toLowerCase()} in Ashfield. It's yours now, leaks and all.`
      : `Your house is now a ${next.name.toLowerCase()}, with room for ${next.rooms} rooms.`);
    this.touch();
    return true;
  }

  roomProblem(id: string): string | null {
    const r = this.roomDef(id);
    if (!r) return "Unknown room.";
    if (!this.hasHouse) return "Buy a house first.";
    if (this.houseRooms.some(x => x.room === id)) return "You already have one.";
    if (this.houseRooms.length >= this.roomSlots) return "No free room space. Upgrade your house or tear a room down.";
    return this.buildCostProblem(r);
  }

  buildRoom(id: string): boolean {
    const problem = this.roomProblem(id);
    if (problem) {
      this.say(problem);
      return false;
    }
    const r = this.roomDef(id)!;
    this.payBuild(r);
    this.houseRooms.push({ room: id, builds: {} });
    this.say(`You build a ${r.name.toLowerCase()}. Now furnish it.`);
    this.touch();
    return true;
  }

  /** Tears a room down. Its builds and their bonuses are lost (nothing is refunded). */
  demolishRoom(index: number): boolean {
    const r = this.houseRooms[index];
    if (!r) return false;
    this.houseRooms.splice(index, 1);
    this.recalcHouse(true);
    this.say(`You tear down the ${this.roomDef(r.room)?.name.toLowerCase() ?? "room"}.`);
    this.touch();
    return true;
  }

  /** Tiers built of a hotspot in a room (0 = nothing yet). */
  builtTier(index: number, hotspotId: string): number {
    return this.houseRooms[index]?.builds[hotspotId] ?? 0;
  }

  hotspotDef(index: number, hotspotId: string): HotspotDef | null {
    const r = this.houseRooms[index];
    return r ? this.roomDef(r.room)?.hotspots.find(h => h.id === hotspotId) ?? null : null;
  }

  nextBuild(index: number, hotspotId: string): BuildTierDef | null {
    return this.hotspotDef(index, hotspotId)?.tiers[this.builtTier(index, hotspotId)] ?? null;
  }

  buildProblem(index: number, hotspotId: string): string | null {
    const next = this.nextBuild(index, hotspotId);
    if (!next) return this.hotspotDef(index, hotspotId) ? "Fully built." : "Nothing to build there.";
    return this.buildCostProblem(next);
  }

  /** Builds (or upgrades) a piece of furniture in one of your rooms. */
  build(index: number, hotspotId: string): boolean {
    const problem = this.buildProblem(index, hotspotId);
    if (problem) {
      this.say(problem);
      return false;
    }
    const next = this.nextBuild(index, hotspotId)!;
    this.payBuild(next);
    this.houseRooms[index].builds[hotspotId] = this.builtTier(index, hotspotId) + 1;
    this.recalcHouse(true);
    this.say(`You build a ${next.name.toLowerCase()}.`);
    this.touch();
    return true;
  }

  /** Adds up every build's bonus. Strongbox slots are added to (or taken from) the bank. */
  private recalcHouse(adjustBank: boolean): void {
    const b = EmberfallGame.emptyHouseBonus();
    const sources: HouseBonus[][] = Pets.filter(p => this.pets.has(p.id)).map(p => p.bonuses);
    // Class features you've reached, and your ancestry's traits.
    for (const f of this.classDef?.features ?? []) if (this.character.level >= f.level) sources.push(f.bonuses);
    for (const t of this.ancestryDef?.traits ?? []) sources.push(t.bonuses);
    for (const r of this.houseRooms) {
      const room = this.roomDef(r.room);
      for (const h of room?.hotspots ?? []) {
        const tier = r.builds[h.id] ?? 0;
        if (tier > 0) sources.push(h.tiers[tier - 1].bonuses);
      }
    }
    for (const x of sources.flat()) {
      switch (x.kind) {
        case "stat": b.stats[x.stat] += x.value; break;
        case "skillSpeed": b.skillSpeed[x.skill] += x.value; break;
        case "skillXp": b.skillXp[x.skill] += x.value; break;
        case "travel": b.travel += x.value; break;
        case "potion": b.potion += x.value; break;
        case "prayerDrain": b.prayerDrain += x.value; break;
        case "growth": b.growth += x.value; break;
        case "bank": b.bank += x.value; break;
        case "altar": b.altar = Math.max(b.altar, x.value); break;
        case "portal": b.portal = true; break;
      }
    }
    this.houseBonus = b;
    if (adjustBank) this.bank.capacity = Math.max(Bank.DefaultCapacity, this.bank.capacity + b.bank - this.houseBankSlots);
    this.houseBankSlots = b.bank;
    this.recalcBoosts();
  }

  private loadHouse(h: SaveData["house"]): void {
    this.houseRooms.length = 0;
    this.houseTier = h ? clamp(Math.floor(h.tier), -1, HouseTiers.length - 1) : -1;
    for (const r of h?.rooms ?? []) {
      const room = this.roomDef(r.room);
      if (!room || this.houseRooms.some(x => x.room === r.room) || this.houseRooms.length >= this.roomSlots) continue;
      const builds: Record<string, number> = {};
      for (const hs of room.hotspots) {
        const t = Math.floor(r.builds?.[hs.id] ?? 0);
        if (t > 0) builds[hs.id] = Math.min(t, hs.tiers.length);
      }
      this.houseRooms.push({ room: r.room, builds });
    }
    this.altarGraceLeft = Math.max(0, h?.graceLeft ?? 0);
    this.altarGraceTier = clamp(h?.graceTier ?? 0, 0, 5);
    this.autoAltar = h?.autoAltar ?? true;
    this.recalcHouse(false); // the saved bank capacity already includes strongbox slots
  }

  get altarTier(): number {
    return this.houseBonus.altar;
  }

  /** Why you can't pray at your altar right now, or null. */
  altarProblem(): string | null {
    if (this.altarTier <= 0) return "Build an altar in a chapel first.";
    if (this.isTraveling) return "You're on the road.";
    if (!this.houseBonus.portal && this.region.id !== HouseRegion) return "Your house is in Ashfield Outskirts. Go home, or build a portal focus to reach it from anywhere.";
    if (this.altarGraceLeft > 0) return `The altar's grace is still on you (${formatDuration(this.altarGraceLeft)} left).`;
    return null;
  }

  /** Refills prayer and strengthens your blessings for a while. */
  prayAtAltar(quiet = false): boolean {
    const problem = this.altarProblem();
    if (problem) {
      if (!quiet) this.say(problem);
      return false;
    }
    const tier = this.altarTier;
    this.prayerPoints = this.maxPrayer;
    this.altarGraceTier = tier;
    this.altarGraceLeft = Altar.minutes(tier) * 60;
    this.recalcBoosts();
    const text = `You pray at your altar. Prayer restored, and your blessings are ${Math.round(Altar.boost(tier) * 100)}% stronger for ${Altar.minutes(tier)} minutes.`;
    if (quiet) this.log(text);
    else this.say(text);
    this.touch();
    return true;
  }

  setAutoAltar(on: boolean): void {
    this.autoAltar = on;
    this.touch();
  }

  private tickAltar(seconds: number): void {
    if (this.altarGraceLeft > 0) {
      this.altarGraceLeft = Math.max(0, this.altarGraceLeft - seconds);
      if (this.altarGraceLeft > 0) return;
      this.recalcBoosts();
    }
    if (this.autoAltar && this.activeBlessings.size > 0 && this.altarTier > 0) this.prayAtAltar(true);
  }

  // ================================================================== tutorial and away summary

  readonly tutorialDone = new Set<string>();
  tutorialDismissed = false;

  /** Kills of every monster, all told. */
  get combatKills(): number {
    let n = 0;
    for (const [id, k] of this.kills) if (!this.content.monsters.get(id)?.eliteOf) n += k;
    return n;
  }

  get questsTaken(): number {
    return this.quests.size;
  }

  /** The first tutorial step not done yet, or null. */
  get tutorialStep(): TutorialStep | null {
    if (this.tutorialDismissed) return null;
    return TutorialSteps.find(s => !this.tutorialDone.has(s.id)) ?? null;
  }

  /** Marks finished steps (in order) and pays their rewards. */
  private checkTutorial(): void {
    let step = this.tutorialStep;
    let guard = 0;
    while (step && step.done(this) && guard++ < TutorialSteps.length) {
      this.tutorialDone.add(step.id);
      this.gold += step.gold;
      for (const i of step.items) this.store(i.itemId, i.count, null);
      const reward = [step.gold ? `${step.gold} gold` : "", ...step.items.map(i => `${i.count} x ${this.def(i.itemId)?.name ?? i.itemId}`)].filter(x => x).join(", ");
      this.say(`Tutorial: ${step.title} - done!${reward ? ` (+${reward})` : ""}`);
      step = this.tutorialStep;
      if (!step) this.say("That's the tutorial finished. The Wiki tab explains everything else. Good luck!");
    }
  }

  dismissTutorial(): void {
    this.tutorialDismissed = true;
    this.touch();
  }

  /** What happened during the last offline catch-up, for the welcome-back screen. */
  lastAway: {
    seconds: number; capped: boolean; xp: { skill: SkillId; xp: number; levels: number }[]; items: { id: string; n: number }[];
    gold: number; kills: { id: string; n: number }[]; slayerTasks: number; dungeonClears: number; pets: string[];
    defeats: number; lootLost: number; lootBanks: number; summons: number; encounters: number; reputation: number; inspiration: number;
    bagAtRisk: { items: number; gold: number };
  } | null = null;

  // ================================================================== pets

  readonly pets = new Set<string>();

  /** Rolls for the pet that matches a source. Skill pets pass their own chance; the others carry theirs. */
  private rollPet(source: { kind: "skill"; skill: SkillId } | { kind: "monster" | "dungeon"; id: string } | { kind: "slayer" }, skillChance: number): void {
    let pet: PetDef | undefined;
    let chance = skillChance;
    for (const p of Pets) {
      const s = p.source;
      if (s.kind !== source.kind || this.pets.has(p.id)) continue;
      if (s.kind === "skill" && source.kind === "skill" && s.skill === source.skill) { pet = p; break; }
      if ((s.kind === "monster" || s.kind === "dungeon") && "id" in source && s.id === source.id) { pet = p; chance = s.chance; break; }
      if (s.kind === "slayer") { pet = p; chance = s.chance; break; }
    }
    if (!pet || chance <= 0) return;
    const luck = Math.max(0.5, 1 + 0.05 * this.mod(Ability.Luck));
    if (this.rng.nextDouble() >= chance * luck) return;
    this.pets.add(pet.id);
    this.recalcHouse(false);
    this.say(`You have a funny feeling you're being followed... ${pet.name} the pet has joined you! (${pet.description})`);
    this.touch();
  }

  // ================================================================== mastery

  /** Mastery XP per activity (recipe, rock, tree, stall...). */
  readonly masteryXp = new Map<string, number>();

  masteryLevel(a: ActivityDef): number {
    return Math.min(MaxLevel, XpTable.levelForXp(this.masteryXp.get(a.id) ?? 0));
  }

  /** +0.2% speed per mastery level. */
  masterySpeed(a: ActivityDef): number {
    return 0.002 * this.masteryLevel(a);
  }

  /** Gathering: chance of a double haul. Production: chance to keep the materials. +0.25% per level. */
  masteryBonusChance(a: ActivityDef): number {
    return 0.0025 * this.masteryLevel(a);
  }

  /** +5% XP from mastery 50, +10% at 99. */
  masteryXpBonus(a: ActivityDef): number {
    const l = this.masteryLevel(a);
    return l >= 99 ? 0.1 : l >= 50 ? 0.05 : 0;
  }

  /** 20 mastery XP per second the action takes. */
  private gainMastery(a: ActivityDef): void {
    const before = this.masteryLevel(a);
    this.masteryXp.set(a.id, (this.masteryXp.get(a.id) ?? 0) + a.seconds * 20);
    const after = this.masteryLevel(a);
    if (after > before && (after % 10 === 0 || after === 50 || after === MaxLevel))
      this.say(`Mastery ${after} in ${a.name.toLowerCase()}!${after === 50 ? " +5% XP from now on." : after === MaxLevel ? " Mastered: +10% XP." : ""}`);
  }

  /** Progress to the next mastery level, 0..1. */
  masteryProgress(a: ActivityDef): number {
    const l = this.masteryLevel(a);
    if (l >= MaxLevel) return 1;
    const xp = this.masteryXp.get(a.id) ?? 0;
    return (xp - XpTable.xpForLevel(l)) / (XpTable.xpForLevel(l + 1) - XpTable.xpForLevel(l));
  }

  // ================================================================== dungeons

  /** The dungeon you're in: which one, and which room you're on. */
  dungeonRun: { id: string; room: number } | null = null;
  readonly dungeonClears = new Map<string, number>();
  /** Go straight back in after a clear. */
  autoDungeon = true;

  dungeonDef(id: string): DungeonDef | null {
    return Dungeons.find(d => d.id === id) ?? null;
  }

  dungeonProblem(d: DungeonDef): string | null {
    if (this.combatLevel < d.combatLevel) return `${d.name} needs combat level ${d.combatLevel}.`;
    const r = this.content.regions.get(d.regionId);
    if (r && this.regionProblem(r)) return this.regionProblem(r);
    return this.fightProblem();
  }

  /** Enters a dungeon (travelling there first if needed). */
  enterDungeon(id: string): boolean {
    const d = this.dungeonDef(id);
    if (!d) return false;
    const problem = this.dungeonProblem(d);
    if (problem) {
      this.say(problem);
      return false;
    }
    if (this.region.id !== d.regionId || this.isTraveling) return this.travelTo(d.regionId, { kind: "dungeon", id });
    this.stopCombat(null);
    this.dungeonRun = { id, room: 0 };
    const first = d.rooms[0];
    if (!this.startCombat(first)) {
      this.dungeonRun = null;
      return false;
    }
    this.say(`You descend into ${d.name}. ${d.rooms.length} rooms to the bottom.`);
    return true;
  }

  setAutoDungeon(on: boolean): void {
    this.autoDungeon = on;
    this.touch();
  }

  private nextDungeonRoom(): void {
    const run = this.dungeonRun!;
    const d = this.dungeonDef(run.id)!;
    run.room++;
    if (run.room < d.rooms.length) {
      this.huntTarget = this.content.monsters.get(d.rooms[run.room]) ?? this.huntTarget;
      return;
    }
    this.openDungeonChest(d);
    if (this.autoDungeon) {
      run.room = 0;
      this.huntTarget = this.content.monsters.get(d.rooms[0]) ?? this.huntTarget;
      this.log(`You head back down into ${d.name}.`);
    } else {
      this.dungeonRun = null;
      this.stopCombat(null);
    }
  }

  private openDungeonChest(d: DungeonDef): void {
    this.dungeonClears.set(d.id, (this.dungeonClears.get(d.id) ?? 0) + 1);
    const luck = Math.max(0.5, 1 + 0.1 * this.mod(Ability.Luck) + this.passive(PassiveStat.DropChance));
    const gold = Math.round(this.rng.next(d.gold[0], d.gold[1] + 1) * (1 + this.passive(PassiveStat.GoldFind)));
    this.gold += gold;
    const got = [`${fmt(gold)} gold`];
    const total = d.loot.reduce((t, e) => t + e.weight, 0);
    for (let i = 0; i < d.rolls; i++) {
      let pick = this.rng.nextDouble() * total;
      for (const e of d.loot) {
        pick -= e.weight;
        if (pick < 0) {
          const n = this.rng.next(e.min, e.max + 1);
          this.store(e.itemId, n, null);
          got.push(`${n} x ${this.def(e.itemId)?.name ?? e.itemId}`);
          break;
        }
      }
    }
    if (this.rng.nextDouble() < d.uniqueChance * luck) {
      const id = this.lootId(d.unique);
      this.store(id, 1, null);
      got.push(`${this.def(id)?.name} (unique!)`);
    }
    this.addRep(d.regionId, RepPerDungeon);
    this.gainInspiration(1, `clearing ${d.name}`);
    this.say(`${d.name} cleared (${this.dungeonClears.get(d.id)})! The chest holds: ${got.join(", ")}.`);
    this.rollPet({ kind: "dungeon", id: d.id }, 0);
  }

  // ================================================================== tabletop rules (see core/dnd.ts)

  readonly playerConditions = new Map<Condition, number>();
  readonly monsterConditions = new Map<Condition, number>();
  dying = false;
  deathSuccesses = 0;
  deathFailures = 0;
  legendaryLeft = 0;
  private legendaryActions = 0;
  readonly attuned = new Set<string>();
  private attuneVersion = 0;
  identifyCooldown = 0;
  inspiration = 0;
  readonly inspireOn = new Set<InspireUse>(["death", "checks"]);
  /** Your summoned familiar: minutes left, HP, attack timer, knocked out or not. */
  familiar: { id: string; left: number; hp: number; timer: number; down: boolean } | null = null;
  /** Summon another familiar from your pouches when one's time runs out. */
  autoResummon = true;
  /** Spend your turn getting a knocked-out familiar back up, without being asked. */
  autoRevive = true;
  /** You asked to revive your familiar on your next turn. */
  pendingRevive = false;
  /** Market stock left, by "region:item". Missing means fully stocked. */
  readonly marketStock = new Map<string, number>();
  readonly reputation = new Map<string, number>();
  /** Boss and dungeon uniques you've ever owned (for the collection log). */
  readonly collected = new Set<string>();
  private encounterAt = -1;
  /** The last road encounter, for the travel panel. */
  lastEncounter = "";

  private resetTabletop(): void {
    this.playerConditions.clear();
    this.monsterConditions.clear();
    this.dying = false;
    this.deathSuccesses = 0;
    this.deathFailures = 0;
    this.attuned.clear();
    this.attuneVersion++;
    this.identifyCooldown = 0;
    this.inspiration = 0;
    this.inspireOn.clear();
    this.inspireOn.add("death");
    this.inspireOn.add("checks");
    this.familiar = null;
    this.lootBag.clear();
    this.lootBagGold = 0;
    this.killStreak = 0;
    this.bankEvery = 50;
    this.retreatWhenOutOfFood = true;
    this.classId = "";
    this.ancestryId = "";
    this.supportSpells.length = 0;
    this.maneuvers.length = 0;
    this.maneuvers.push("precision");
    this.reactionId = "auto";
    this.lootLostTotal = 0;
    Object.assign(this.counters, { defeats: 0, lootBanks: 0, summons: 0, marketDeals: 0, encounters: 0 });
    this.autoResummon = true;
    this.autoRevive = true;
    this.pendingRevive = false;
    this.marketStock.clear();
    this.reputation.clear();
    this.collected.clear();
    this.encounterAt = -1;
    this.lastEncounter = "";
  }

  // ------------------------------------------------------------------ damage types

  /** Extra elemental dice from your weapon (melee) or arrows (archery), after the target's weakness or resistance. */
  private elementalHit(style: CombatStyle, crit: boolean): { amount: number; text: string; type: DamageType; name: string } | null {
    const id = style === CombatStyle.Ranged ? this.equipment.get(EquipSlot.Ammo) : style === CombatStyle.Melee ? this.equipment.get(EquipSlot.MainHand) : null;
    const gear = id ? ElementalGear[id] : undefined;
    if (!gear) return null;
    const [type, count, sides] = gear;
    let d = Dice.roll(this.rng, count * (crit ? 2 : 1), sides);
    const t = this.combatTarget!;
    d = Math.round(d * typeMultiplier(t, type) * this.damageMultiplier);
    return { amount: d, type, name: this.content.items.get(id!)?.name ?? "Elemental", text: `${DamageTypeNames[type].toLowerCase()} +${d}${affinityTag(t, type)}` };
  }

  /** The damage type your current attacks add (for display). */
  get attackDamageType(): DamageType {
    return this.weaponDamageType(this.style);
  }

  // ------------------------------------------------------------------ conditions

  private tickConditions(seconds: number): void {
    if (this.monsterDisarmed > 0) this.monsterDisarmed = Math.max(0, this.monsterDisarmed - seconds);
    if (this.reactionTimer > 0) this.reactionTimer = Math.max(0, this.reactionTimer - seconds);
    if (this.superiorityDice < this.maxSuperiorityDice) {
      this.superiorityTimer += seconds;
      while (this.superiorityTimer >= SuperiorityRecharge && this.superiorityDice < this.maxSuperiorityDice) {
        this.superiorityTimer -= SuperiorityRecharge;
        this.superiorityDice++;
      }
    } else this.superiorityTimer = 0;
    for (const map of [this.spellBuffs, this.supportRetry])
      for (const [k, left] of map) {
        if (left - seconds <= 0) map.delete(k);
        else map.set(k, left - seconds);
      }
    for (const map of [this.playerConditions, this.monsterConditions])
      for (const [c, left] of map) {
        if (left - seconds <= 0) map.delete(c);
        else map.set(c, left - seconds);
      }
  }

  /** Your attacks roll with disadvantage (you're frightened, poisoned, blinded or restrained). */
  get attacksDisadvantaged(): boolean {
    const p = this.playerConditions;
    return p.has(Condition.Frightened) || p.has(Condition.Poisoned) || p.has(Condition.Blinded) || p.has(Condition.Restrained);
  }

  /** Your attacks have advantage from the monster's conditions (restrained or blinded, or prone against melee). */
  get advantageOnTarget(): boolean {
    const m = this.monsterConditions;
    return m.has(Condition.Restrained) || m.has(Condition.Blinded) || (m.has(Condition.Prone) && this.style !== CombatStyle.Ranged && this.style !== CombatStyle.Magic);
  }

  private get rollModeText(): string {
    const adv = this.hasAdvantage || this.advantageOnTarget, dis = this.attacksDisadvantaged;
    return adv && !dis ? ", advantage" : dis && !adv ? ", disadvantage" : "";
  }

  /** A monster's d20 to hit you, with advantage or disadvantage from conditions on either side. */
  private monsterD20(side = false): number {
    const p = this.playerConditions, m = side ? new Map<Condition, number>() : this.monsterConditions;
    const adv = this.dying || p.has(Condition.Prone) || p.has(Condition.Restrained) || p.has(Condition.Blinded);
    const dis = m.has(Condition.Frightened) || m.has(Condition.Prone) || m.has(Condition.Restrained) || m.has(Condition.Blinded) || m.has(Condition.Poisoned);
    const a = this.rng.next(1, 21);
    if (adv === dis) return a;
    const b = this.rng.next(1, 21);
    return adv ? Math.max(a, b) : Math.min(a, b);
  }

  /** A monster's hit may inflict its condition on you (you get a save). */
  private tryInflictCondition(m: MonsterDef, c: ReturnType<typeof conditionAttackOf>, certain: boolean): void {
    if (!c || this.playerConditions.has(c.condition) || (!certain && this.rng.nextDouble() >= c.chance)) return;
    if (c.condition === Condition.Charmed && this.ancestryId === "elf") {
      this.log(`${c.name}: your fey blood shrugs off the charm.`);
      return;
    }
    const s = this.playerSave(c.save, c.dc);
    const save = `${AbilityInfo.shortName(c.save)} save ${s.total} vs DC ${c.dc}`;
    if (s.saved) {
      this.log(`You resist the ${m.name}'s ${c.name.toLowerCase()} (${save}).`);
      return;
    }
    this.playerConditions.set(c.condition, c.seconds);
    this.log(`${c.name}: you are ${ConditionNames[c.condition].toLowerCase()} for ${c.seconds}s (${save}).`);
  }

  get playerConditionText(): string {
    return [...this.playerConditions].map(([c, s]) => `${ConditionNames[c]} ${Math.ceil(s)}s`).join(", ");
  }

  get monsterConditionText(): string {
    return [...this.monsterConditions].map(([c, s]) => `${ConditionNames[c]} ${Math.ceil(s)}s`).join(", ");
  }

  // ------------------------------------------------------------------ monster saves and legendary bosses

  /** A monster's saving throw against your DC. Bosses can turn a failure into a success with Legendary Resistance. */
  private monsterSave(dc: number): { saved: boolean; text: string } {
    const t = this.combatTarget!;
    const total = this.rng.next(1, 21) + t.saveBonus;
    if (total >= dc) return { saved: true, text: `${total} vs DC ${dc}` };
    if (this.legendaryLeft > 0) {
      this.legendaryLeft--;
      this.log(`Legendary Resistance! ${t.name} chooses to succeed (${this.legendaryLeft} left).`);
      return { saved: true, text: `legendary, ${total} vs DC ${dc}` };
    }
    return { saved: false, text: `${total} vs DC ${dc}` };
  }

  /** Between your turns a boss may spend a legendary action: a quick swipe, or its signature condition. */
  private legendaryAction(): void {
    const t = this.combatTarget;
    if (!t || !t.isBoss || this.legendaryActions <= 0 || this.rng.nextDouble() >= LegendaryActionChance) return;
    this.legendaryActions--;
    const cond = conditionAttackOf(t);
    if (cond && !this.dying && !this.playerConditions.has(cond.condition) && this.rng.nextDouble() < 0.5) {
      this.log(`Legendary action: ${t.name} uses ${cond.name}!`);
      this.tryInflictCondition(t, cond, true);
      return;
    }
    const roll = this.monsterD20();
    const ac = this.armorClass;
    if (roll === 1 || (roll !== 20 && roll + t.toHit < ac)) {
      this.log(`Legendary action: ${t.name} swipes at you and misses (${roll}+${t.toHit} vs AC ${ac}).`);
      return;
    }
    const damage = Math.max(1, Math.round((Dice.roll(this.rng, t.diceCount, t.diceSides) + t.damageBonus) * 0.6 * this.bossDamageMultiplier * (1 - this.damageReduction)));
    this.takeDamage(damage, `Legendary action: ${t.name} swipes you for ${damage}.`, t.name, roll === 20);
  }

  /** Called at the start of each monster turn: a boss's legendary actions come back. */
  private refreshLegendaryActions(): void {
    if (this.combatTarget) this.legendaryActions = legendaryCount(this.combatTarget);
  }

  // ------------------------------------------------------------------ death saves

  private fallUnconscious(source: string): void {
    this.dying = true;
    this.deathSuccesses = 0;
    this.deathFailures = 0;
    this.playerDots.length = 0;
    this.playerConditions.clear();
    this.log(`You fall unconscious! Death saving throws: three successes and you get back up, three failures and you're carried off (${source}).`);
    this.reviveWithFamiliar();
  }

  /** On your turn while down: d20 + CON modifier vs 10. A natural 20 gets you straight up; a natural 1 counts twice. */
  private deathSave(reroll = true): void {
    const roll = this.rng.next(1, 21);
    const total = roll + this.mod(Ability.Constitution);
    if (roll === 20) {
      this.standUp(Math.max(1, Math.round(this.maxHitpoints * StabiliseShare)), "Natural 20 on your death save!");
      return;
    }
    const success = roll !== 1 && total >= DeathSaveDC;
    if (!success && reroll && this.spendInspiration("death")) {
      this.log(`Inspiration: you reroll the death save (${roll}).`);
      this.deathSave(false);
      return;
    }
    if (success) this.deathSuccesses++;
    else this.deathFailures += roll === 1 ? 2 : 1;
    this.log(`Death save: ${roll}${this.mod(Ability.Constitution) >= 0 ? "+" : ""}${this.mod(Ability.Constitution)} = ${total} vs ${DeathSaveDC}, ${success ? "success" : roll === 1 ? "two failures" : "failure"} (${this.deathSuccesses} up, ${Math.min(3, this.deathFailures)} down).`);
    if (this.deathFailures >= 3) this.defeated(this.combatTarget ? `the ${this.combatTarget.name}` : "your wounds");
    else if (this.deathSuccesses >= 3) this.standUp(Math.max(1, Math.round(this.maxHitpoints * StabiliseShare)), "Three successes:");
  }

  private standUp(hp: number, why: string): void {
    this.dying = false;
    this.deathSuccesses = 0;
    this.deathFailures = 0;
    this.playerHp = Math.min(this.maxHitpoints, hp);
    this.log(`${why} You get back on your feet with ${this.playerHp} HP.`);
  }

  private defeated(source: string): void {
    this.dying = false;
    const lost = this.dropHalfTheBag();
    this.counters.defeats++;
    this.stopCombat(`You were defeated by ${source}! You're carried back to safety${lost ? `, but half your loot bag is left behind (${lost})` : ""}.`);
  }

  // ------------------------------------------------------------------ attunement and magic items

  isMagicItem(def: ItemDef | null): boolean {
    return !!def && def.isEquippable && (!!def.mods?.length || isUniqueText(def.description));
  }

  /** Magic gear only gives its ability bonuses and effects while you're attuned to it. */
  gearActive(def: ItemDef): boolean {
    return !this.isMagicItem(def) || this.attuned.has(def.id);
  }

  get attunementSlots(): number {
    return AttunementSlots + (this.character.level >= ExtraAttunementLevel ? 1 : 0);
  }

  /** Magic items you're wearing and attuned to (attunement ends when an item comes off). */
  get attunedWorn(): string[] {
    const worn = new Set(this.equipment.worn().map(d => d.id));
    for (const id of [...this.attuned]) if (!worn.has(id)) {
      this.attuned.delete(id);
      this.attuneVersion++;
    }
    return [...this.attuned];
  }

  attune(itemId: string): boolean {
    const def = this.def(itemId);
    if (!this.isMagicItem(def) || !this.equipment.worn().some(d => d.id === itemId)) return false;
    if (this.attunedWorn.length >= this.attunementSlots) {
      this.say(`You can only be attuned to ${this.attunementSlots} magic items. End an attunement first.`);
      return false;
    }
    this.attuned.add(itemId);
    this.attuneVersion++;
    this.say(`You attune to your ${def!.name.toLowerCase()}.`);
    this.touch();
    return true;
  }

  unattune(itemId: string): void {
    if (this.attuned.delete(itemId)) this.attuneVersion++;
    this.touch();
  }

  private autoAttune(def: ItemDef): void {
    if (!this.isMagicItem(def) || this.attuned.has(def.id)) return;
    if (this.attunedWorn.length < this.attunementSlots) {
      this.attuned.add(def.id);
      this.attuneVersion++;
    } else this.say(`Your ${def.name.toLowerCase()} is magic, but your ${this.attunementSlots} attunement slots are full: its magic stays asleep until you attune to it.`);
  }

  /** Records a unique (or its cursed twin) for the collection log. */
  private noteCollected(itemId: string): void {
    const base = itemId.startsWith(CursedPrefix) ? itemId.substring(CursedPrefix.length) : itemId;
    const def = this.def(base);
    if (def && !def.imbueOf && isUniqueText(def.description)) this.collected.add(base);
  }

  isCursedId(id: string | null | undefined): boolean {
    return !!id && id.startsWith(CursedPrefix);
  }

  /** Boss and dungeon uniques drop unidentified. */
  private lootId(itemId: string): string {
    return this.content.items.get(UnidentifiedPrefix + itemId) ? UnidentifiedPrefix + itemId : itemId;
  }

  identifyDC(unidId: string): number {
    return IdentifyBaseDC + (this.def(unidId)?.tier ?? 0);
  }

  identifyBonus(): number {
    return this.mod(Ability.Intelligence) + EmberfallGame.proficiency(this.skills.level(SkillId.Magic));
  }

  sageFee(unidId: string): number {
    const real = this.def(unidId.substring(UnidentifiedPrefix.length));
    return Math.max(100, Math.round((real?.value ?? 0) * SageFeeShare));
  }

  /** Identifies an unidentified item: study it (an INT check, with a cooldown on failure) or pay a sage. */
  identify(unidId: string, sage: boolean): boolean {
    if (!unidId.startsWith(UnidentifiedPrefix) || this.bank.count(unidId) <= 0) return false;
    const realId = unidId.substring(UnidentifiedPrefix.length);
    if (sage) {
      const fee = this.sageFee(unidId);
      if (this.gold < fee) {
        this.say(`The sage wants ${fmt(fee)} gold.`);
        return false;
      }
      this.gold -= fee;
    } else {
      if (this.identifyCooldown > 0) {
        this.say(`Your head is still spinning. Try again in ${Math.ceil(this.identifyCooldown)}s, or pay a sage.`);
        return false;
      }
      const dc = this.identifyDC(unidId);
      let roll = this.rng.next(1, 21);
      if (roll + this.identifyBonus() < dc && this.spendInspiration("identify")) roll = this.rng.next(1, 21);
      if (roll + this.identifyBonus() < dc) {
        this.identifyCooldown = IdentifyCooldownSeconds;
        this.say(`You can't make sense of it yet (${roll}+${this.identifyBonus()} vs DC ${dc}). Try again in a minute.`);
        this.touch();
        return false;
      }
    }
    const cursed = this.rng.nextDouble() < CurseChance;
    const id = cursed ? CursedPrefix + realId : realId;
    this.bank.remove(unidId, 1);
    this.store(id, 1, null);
    this.say(`It's ${cursed ? "a cursed " : "a "}${this.def(realId)?.name}!${cursed ? " Stronger than most, but once worn it won't come off until the curse is lifted." : ""}`);
    this.touch();
    return true;
  }

  /** Lifts the curse from a worn item (it becomes the normal version), for prayer points. */
  removeCurse(slot: EquipSlot): boolean {
    const id = this.equipment.get(slot);
    if (!this.isCursedId(id)) return false;
    if (this.prayerPoints < RemoveCursePrayer) {
      this.say(`Remove curse needs ${RemoveCursePrayer} prayer points.`);
      return false;
    }
    this.prayerPoints -= RemoveCursePrayer;
    const clean = id!.substring(CursedPrefix.length);
    const wasAttuned = this.attuned.delete(id!);
    this.equipment.set(slot, stack(clean, 1));
    if (wasAttuned) this.attuned.add(clean);
    this.attuneVersion++;
    this.say(`The curse lifts from your ${this.def(clean)?.name.toLowerCase()}.`);
    this.touch();
    return true;
  }

  // ------------------------------------------------------------------ support spells

  /** Support spells in your slots, cast by themselves when useful (1 slot, 2 from Magic 50). */
  readonly supportSpells: string[] = [];
  readonly spellBuffs = new Map<string, number>();
  private readonly supportRetry = new Map<string, number>();
  mirrorImages = 0;

  get supportSlots(): number {
    return this.skills.level(SkillId.Magic) >= 50 ? 2 : 1;
  }

  spellBuffUp(id: string): boolean {
    return (this.spellBuffs.get(id) ?? 0) > 0;
  }

  /** Puts a support spell in a slot (null empties it). */
  setSupportSpell(slot: number, id: string | null): boolean {
    if (slot < 0 || slot >= this.supportSlots) return false;
    if (id) {
      const s = this.content.spells.get(id);
      if (!s || !s.support) return false;
      if (this.skills.level(SkillId.Magic) < s.level) {
        this.say(`${s.name} needs Magic level ${s.level}.`);
        return false;
      }
      const other = this.supportSpells.indexOf(id);
      if (other >= 0) this.supportSpells.splice(other, 1);
    }
    while (this.supportSpells.length < slot) this.supportSpells.push("");
    if (id) this.supportSpells[slot] = id;
    else this.supportSpells.splice(slot, 1);
    while (this.supportSpells.length && !this.supportSpells[this.supportSpells.length - 1]) this.supportSpells.pop();
    this.touch();
    return true;
  }

  /** Why a support spell wouldn't be cast right now (or null if it would). */
  private supportBlocked(id: string): boolean {
    const s = this.content.spells.get(id);
    const x = SpellExtras[id];
    if (!s || !x || this.skills.level(SkillId.Magic) < s.level || this.mana < s.mana) return true;
    if (s.sigil && this.countAnywhere(s.sigil) <= 0) return true;
    const t = this.combatTarget;
    switch (x.use) {
      case "heal": return this.playerHp >= this.maxHitpoints * Math.max(x.below ?? 0.5, this.autoEatThreshold);
      case "buff": return id === "mirror_image" ? this.mirrorImages > 0 : this.spellBuffUp(id);
      case "control": {
        if (!t || this.supportRetry.has(id) || this.monsterStunnedAttacks > 0) return true;
        if (x.control!.maxLevel && t.level >= x.control!.maxLevel) return true;
        return !!x.control!.condition && this.monsterConditions.has(x.control!.condition);
      }
    }
    return true;
  }

  /** On your turn: cast the first support spell that's useful right now. Returns true if your turn went on it. */
  private castSupportSpell(healsOnly = false): boolean {
    for (const id of this.supportSpells.slice(0, this.supportSlots)) {
      if (!id || (healsOnly && (SpellExtras[id]?.use !== "heal" || this.expectedHeal(id) < this.maxHitpoints * 0.15)) || this.supportBlocked(id)) continue;
      const s = this.content.spells.get(id)!;
      const x = SpellExtras[id]!;
      this.mana -= s.mana;
      if (s.sigil) {
        if (this.rng.nextDouble() < this.ammoSaveChance(CombatStyle.Magic)) this.ammoSaved++;
        else this.consume(s.sigil, 1);
      }
      const t = this.combatTarget!;
      switch (x.use) {
        case "heal": {
          const heal = x.healShare ? Math.round(this.maxHitpoints * x.healShare)
            : Dice.roll(this.rng, Math.max(1, Math.floor(this.skills.level(SkillId.Magic) / 10)) * (x.healDicePer10 ?? 1), 8) + Math.max(0, this.spellMod);
          this.playerHp = Math.min(this.maxHitpoints, this.playerHp + heal);
          this.log(`You cast ${s.name} and heal ${heal} HP.`);
          break;
        }
        case "buff":
          if (id === "mirror_image") this.mirrorImages = MirrorImages;
          this.spellBuffs.set(id, x.seconds ?? 20);
          this.log(`You cast ${s.name}.`);
          break;
        case "control": {
          this.supportRetry.set(id, ControlRetrySeconds);
          const c = x.control!;
          const save = this.monsterSave(this.spellSaveDC);
          if (save.saved) {
            this.log(`You cast ${s.name}, but the ${t.name} resists (${save.text}).`);
            break;
          }
          if (c.stun) this.monsterStunnedAttacks = Math.max(this.monsterStunnedAttacks, c.stun);
          if (c.condition !== undefined) this.monsterConditions.set(c.condition, c.seconds ?? 6);
          this.log(`You cast ${s.name}: the ${t.name} ${c.stun ? `is held for ${c.stun} attacks` : `is ${ConditionNames[c.condition!].toLowerCase()}`} (${save.text}).`);
          break;
        }
      }
      return true;
    }
    return false;
  }

  /** Average HP a healing spell restores. */
  private expectedHeal(id: string): number {
    const x = SpellExtras[id];
    if (!x) return 0;
    if (x.healShare) return this.maxHitpoints * x.healShare;
    return Math.max(1, Math.floor(this.skills.level(SkillId.Magic) / 10)) * (x.healDicePer10 ?? 1) * 4.5 + Math.max(0, this.mod(Ability.Wisdom));
  }

  /** Mirror Image: an attack may strike one of your illusory copies instead. */
  private mirrorImageTakes(m: MonsterDef): boolean {
    if (this.mirrorImages <= 0 || !this.spellBuffUp("mirror_image") || this.rng.nextDouble() >= MirrorImageChance) return false;
    this.mirrorImages--;
    this.log(`The ${m.name} strikes one of your mirror images, which vanishes (${this.mirrorImages} left).`);
    return true;
  }

  // ------------------------------------------------------------------ class and ancestry

  classId = "";
  ancestryId = "";
  /** Half-orcs: relentless endurance used this fight. */
  private relentlessUsed = false;

  get classDef(): ClassDef | null {
    return Classes.find(c => c.id === this.classId) ?? null;
  }

  get ancestryDef(): AncestryDef | null {
    return Ancestries.find(a => a.id === this.ancestryId) ?? null;
  }

  /** Gold to change class (free the first time). */
  get classChangeCost(): number {
    return this.classId ? Math.max(ClassChangeMinimum, ClassChangeCostPerLevel * this.character.level) : 0;
  }

  get ancestryChangeCost(): number {
    return this.ancestryId ? Math.max(ClassChangeMinimum, ClassChangeCostPerLevel * this.character.level) * AncestryChangeFactor : 0;
  }

  chooseClass(id: string): boolean {
    if (!Classes.some(c => c.id === id) || id === this.classId) return false;
    const cost = this.classChangeCost;
    if (this.gold < cost) {
      this.say(`Retraining as a new class costs ${fmt(cost)} gold.`);
      return false;
    }
    this.gold -= cost;
    this.classId = id;
    this.recalcHouse(false);
    this.say(`You are now a ${this.classDef!.name.toLowerCase()}${cost ? ` (${fmt(cost)} gold to retrain)` : ""}.`);
    this.touch();
    return true;
  }

  chooseAncestry(id: string): boolean {
    if (!Ancestries.some(a => a.id === id) || id === this.ancestryId) return false;
    const cost = this.ancestryChangeCost;
    if (this.gold < cost) {
      this.say(`A change of ancestry needs a powerful spell: ${fmt(cost)} gold.`);
      return false;
    }
    this.gold -= cost;
    this.ancestryId = id;
    this.recalcHouse(false);
    this.say(`Your ancestry: ${this.ancestryDef!.name}${cost ? ` (${fmt(cost)} gold)` : ""}.`);
    this.touch();
    return true;
  }

  // ------------------------------------------------------------------ risk and reward: the loot bag, kill streaks, danger

  /** Loot from kills waits here until it's banked: by leaving combat safely, every few kills, or by hand. Lose a fight and half of it is gone. */
  readonly lootBag = new Map<string, number>();
  lootBagGold = 0;
  /** Kills in a row since you last banked your loot (or were beaten). */
  killStreak = 0;
  /** Bank the bag by itself after this many kills (0 = only by hand or when you stop fighting). */
  bankEvery = 50;
  /** Retreat (keeping your loot) when you're out of food and under 30% HP. */
  retreatWhenOutOfFood = true;

  setRetreatWhenOutOfFood(on: boolean): void {
    this.retreatWhenOutOfFood = on;
    this.touch();
  }

  /** +1% gold and drop chance per kill in your streak, up to +50%. */
  get streakBonus(): number {
    return Math.min(MaxStreakBonus, this.killStreak * StreakBonusPerKill);
  }

  /** +4% XP, gold and drops per level a monster is above your combat level, up to +60%. */
  dangerBonus(m: MonsterDef | null): number {
    if (!m) return 0;
    return clamp((m.level - this.combatLevel) * DangerBonusPerLevel, 0, MaxDangerBonus);
  }

  private bagGold(n: number): void {
    if (this.dungeonRun) this.gold += n;
    else this.lootBagGold += n;
  }

  /** Uniques (and unidentified uniques) go straight to the bank, so a death never costs one. */
  private bagItem(itemId: string, n: number): void {
    const def = this.def(itemId);
    if (this.dungeonRun || itemId.startsWith(UnidentifiedPrefix) || (def && isUniqueText(def.description))) {
      this.store(itemId, n, null);
      return;
    }
    this.lootBag.set(itemId, (this.lootBag.get(itemId) ?? 0) + n);
    if (this.bankEvery > 0 && this.killStreak > 0 && this.killStreak % this.bankEvery === 0) this.bankLootBag(false);
  }

  get lootBagSize(): number {
    let n = 0;
    for (const v of this.lootBag.values()) n += v;
    return n;
  }

  /** Sends the bag home: everything goes to the bank. Banking by hand (or automatically mid-fight) ends your streak. */
  bankLootBag(quiet: boolean): void {
    if (!this.lootBag.size && this.lootBagGold <= 0) return;
    for (const [id, n] of this.lootBag) this.store(id, n, null);
    this.gold += this.lootBagGold;
    if (!quiet) this.log(`You send your loot home (${this.lootBagSize} items, ${fmt(Math.round(this.lootBagGold))} gold). Your streak starts again.`);
    this.counters.lootBanks++;
    this.lootBag.clear();
    this.lootBagGold = 0;
    if (!quiet) this.killStreak = 0;
    this.touch();
  }

  setBankEvery(n: number): void {
    this.bankEvery = Math.max(0, Math.floor(n));
    this.touch();
  }

  /** Beaten: half of every stack in the bag (and half the gold) is left behind. Returns a short description. */
  private dropHalfTheBag(): string {
    if (!this.lootBag.size && this.lootBagGold <= 0) return "";
    let items = 0;
    for (const [id, n] of [...this.lootBag]) {
      const keep = Math.floor(n / 2);
      items += n - keep;
      if (keep > 0) this.lootBag.set(id, keep);
      else this.lootBag.delete(id);
    }
    const goldLost = Math.ceil(this.lootBagGold / 2);
    this.lootBagGold -= goldLost;
    this.lootLostTotal += goldLost;
    return `${items} items and ${fmt(goldLost)} gold`;
  }

  /** Gold lost from loot bags over the whole game (for the away summary and the curious). */
  lootLostTotal = 0;
  /** Running counts for the tutorial and the away summary. */
  readonly counters = { defeats: 0, lootBanks: 0, summons: 0, marketDeals: 0, encounters: 0 };

  // ------------------------------------------------------------------ summoning: familiars

  familiarDef(id: string | null | undefined): FamiliarDef | null {
    return Familiars.find(f => f.id === id) ?? null;
  }

  summonProblem(id: string): string | null {
    const d = this.familiarDef(id);
    if (!d) return "Unknown familiar.";
    if (this.skills.level(SkillId.Summoning) < d.level) return `Needs Summoning ${d.level}.`;
    if (this.countAnywhere(pouchId(id)) <= 0) return `You need a ${d.name.toLowerCase()} pouch (infuse one with Summoning).`;
    return null;
  }

  /** Summons a familiar from a pouch, replacing the one you have. */
  summon(id: string, quiet = false): boolean {
    const problem = this.summonProblem(id);
    if (problem) {
      if (!quiet) this.say(problem);
      return false;
    }
    const d = this.familiarDef(id)!;
    this.consume(pouchId(id), 1);
    this.familiar = { id, left: d.minutes * 60, hp: familiarMaxHp(d), timer: d.every ?? 3, down: false };
    this.gainSkillXp(SkillId.Summoning, d.xp / 10);
    this.counters.summons++;
    this.say(`You summon a ${d.name.toLowerCase()} (${d.minutes} minutes).`);
    this.touch();
    return true;
  }

  dismissFamiliar(): void {
    if (this.familiar) this.say(`Your ${this.familiarDef(this.familiar.id)!.name.toLowerCase()} fades away.`);
    this.familiar = null;
    this.touch();
  }

  setAutoResummon(on: boolean): void {
    this.autoResummon = on;
    this.touch();
  }

  setAutoRevive(on: boolean): void {
    this.autoRevive = on;
    this.touch();
  }

  /** A familiar's time runs down all the time; when it runs out, another is summoned from your pouches if you like. */
  private tickFamiliar(seconds: number): void {
    const f = this.familiar;
    if (!f) return;
    f.left -= seconds;
    if (f.left > 0) return;
    const d = this.familiarDef(f.id)!;
    this.familiar = null;
    if (this.autoResummon && this.summon(d.id, true)) return;
    this.say(`Your ${d.name.toLowerCase()} returns to the spirit realm.`);
    this.touch();
  }

  /** The active skilling familiar's help for a skill: speed bonus and extra-item chance. */
  familiarSkillHelp(skill: SkillId): { speed: number; extra: number } {
    const d = this.familiarDef(this.familiar?.id);
    if (!d || d.role !== "skill" || !d.skills?.includes(skill)) return { speed: 0, extra: 0 };
    return { speed: d.speed ?? 0, extra: d.extra ?? 0 };
  }

  private get combatFamiliar(): { f: NonNullable<EmberfallGame["familiar"]>; d: FamiliarDef } | null {
    const f = this.familiar;
    const d = this.familiarDef(f?.id);
    return f && d && d.role !== "skill" ? { f, d } : null;
  }

  private nextFamiliarEvent(): number {
    const c = this.combatFamiliar;
    return c && !c.f.down && this.monsterAlive ? Math.max(0, c.f.timer) : Number.MAX_VALUE;
  }

  private familiarAct(): void {
    const c = this.combatFamiliar;
    if (!c || c.f.down || c.f.timer > 0 || !this.inCombat || !this.monsterAlive) return;
    const { f, d } = c;
    f.timer += d.every ?? 3;
    const t = this.combatTarget!;
    if (d.role === "healer") {
      if (this.dying) this.reviveWithFamiliar();
      else if (this.playerHp < this.maxHitpoints * 0.75) {
        const heal = Dice.roll(this.rng, d.heal![0], d.heal![1]) + Math.floor(d.level / 5);
        this.playerHp = Math.min(this.maxHitpoints, this.playerHp + heal);
        this.log(`Your ${d.name.toLowerCase()} heals you for ${heal}.`);
      }
      return;
    }
    const toHit = 2 + Math.floor(this.skills.level(SkillId.Summoning) / 8);
    const roll = this.rng.next(1, 21);
    if (!d.fire && (roll === 1 || (roll !== 20 && roll + toHit < this.targetAC))) {
      this.log(`Your ${d.name.toLowerCase()} misses the ${t.name}.`);
      return;
    }
    let dmg = Dice.roll(this.rng, d.dice![0], d.dice![1]) + Math.floor(this.skills.level(SkillId.Summoning) / 12);
    if (roll === 20) dmg *= 2;
    const type = d.fire ? DamageType.Fire : DamageType.Force;
    const mult = typeMultiplier(t, type);
    dmg = Math.round(dmg * mult);
    this.log(`Your ${d.name.toLowerCase()} hits the ${t.name} for ${dmg}${d.fire ? ` fire${affinityTag(t, type)}` : ""}.`);
    this.dealDamage(CombatStyle.Melee, dmg, false, true, type);
  }

  /** A phoenix gets you back up when you go down. */
  private reviveWithFamiliar(): void {
    const c = this.combatFamiliar;
    if (!c || c.f.down || !c.d.revives || !this.dying) return;
    const heal = Dice.roll(this.rng, 3, 8) + Math.floor(c.d.level / 4);
    this.standUp(heal, `Your ${c.d.name.toLowerCase()} bursts into healing flame!`);
  }

  /** A monster attack may go at your familiar instead (tanks step in front on purpose). Returns true if it did. */
  private attackFamiliar(m: MonsterDef): boolean {
    const c = this.combatFamiliar;
    if (!c || c.f.down) return false;
    const chance = c.d.guard ?? FamiliarTargetChance;
    if (this.rng.nextDouble() >= chance) return false;
    const { f, d } = c;
    const ac = 12 + Math.floor(this.skills.level(SkillId.Summoning) / 6);
    const roll = this.rng.next(1, 21);
    if (roll === 1 || (roll !== 20 && roll + m.toHit < ac)) {
      this.log(`The ${m.name} attacks your ${d.name.toLowerCase()} and misses.`);
      return true;
    }
    const dmg = Math.max(1, Math.round((Dice.roll(this.rng, m.diceCount, m.diceSides) + m.damageBonus) * this.bossDamageMultiplier));
    f.hp -= dmg;
    if (f.hp <= 0) {
      f.hp = 0;
      f.down = true;
      this.log(`The ${m.name} hits your ${d.name.toLowerCase()} for ${dmg}. It's knocked out! Spend a turn to get it back up.`);
    } else this.log(`The ${m.name} hits your ${d.name.toLowerCase()} for ${dmg}.`);
    return true;
  }

  /** On your turn: if your familiar is down (and auto-revive is on, or you asked), you spend the turn reviving it. */
  private reviveFamiliarTurn(): boolean {
    const c = this.combatFamiliar;
    const asked = this.pendingRevive;
    this.pendingRevive = false;
    if (!c || !c.f.down || (!this.autoRevive && !asked)) return false;
    c.f.down = false;
    c.f.hp = Math.max(1, Math.ceil(familiarMaxHp(c.d) * FamiliarReviveShare));
    c.f.timer = Math.max(c.f.timer, c.d.every ?? 3);
    this.log(`You spend your turn reviving your ${c.d.name.toLowerCase()} (${c.f.hp} HP).`);
    return true;
  }

  /** Asks you to revive your knocked-out familiar on your next turn. */
  reviveFamiliar(): void {
    if (this.familiar?.down) this.pendingRevive = true;
    this.touch();
  }

  private afterKillTabletop(m: MonsterDef): void {
    const r = this.monsterRegion(m);
    if (r && !this.dungeonRun) this.addRep(r.id, Math.max(0.5, m.level / 20) * (m.isBoss ? 10 : m.eliteOf ? 2 : 1));
  }

  // ------------------------------------------------------------------ where things come from

  /** Short hints on how to get an item: the skills that make or gather it, markets that sell it, creatures that drop it, seeds. */
  sourcesOf(itemId: string): string[] {
    const out: string[] = [];
    const acts = this.content.activities.all.filter(a => a.outputs.some(o => o.itemId === itemId)).sort((a, b) => a.level - b.level);
    for (const a of acts.slice(0, 2)) out.push(`${SkillInfo.name(a.skill)} ${a.level} (${a.name})`);
    for (const m of Markets) if (m.stock.some(x => x.itemId === itemId)) out.push(`bought at ${m.name} (${this.content.regions.get(m.regionId)?.name})`);
    const seedDef = this.allSeeds().find(sd => sd.product === itemId);
    const seed = seedDef ? this.def(seedDef.id) : null;
    if (seed) out.push(`grown from ${seed.name.toLowerCase()} (Farming)`);
    const droppers = this.content.monsters.all.filter(m => !m.eliteOf && m.drops.some(d => d.itemId === itemId)).sort((a, b) => b.drops.find(d => d.itemId === itemId)!.chance - a.drops.find(d => d.itemId === itemId)!.chance);
    if (itemId.startsWith("uncut_")) out.push("found now and then while mining");
    if (droppers.length) out.push("dropped by " + droppers.slice(0, 2).map(m => m.name.toLowerCase()).join(", "));
    return out;
  }

  private allSeeds(): { id: string; product: string }[] {
    const seen = new Map<string, { id: string; product: string }>();
    for (const p of this.patches) for (const sd of this.seedsFor(p.type)) seen.set(sd.id, sd);
    return [...seen.values()];
  }

  /** Where a creature can be found and what you need to fight it. */
  whereToFight(m: MonsterDef): string {
    const r = this.monsterRegion(m);
    const parts = [`level ${m.level}${r ? `, ${r.name}` : ""}`];
    if (m.dungeon) parts.push(`bottom of ${Dungeons.find(d => d.id === m.dungeon)?.name ?? "a dungeon"}`);
    const lock = slayerLock(m);
    if (lock) parts.push(`needs Slayer ${lock}`);
    const t = trinketFor(m);
    if (t) parts.push(`needs ${t.name.toLowerCase()} (Slayer store)`);
    return parts.join(", ");
  }

  // ------------------------------------------------------------------ markets

  /** The market where you are, if any (none while travelling). */
  get market() {
    return this.isTraveling ? null : marketFor(this.region.id);
  }

  marketStockLeft(regionId: string, itemId: string): number {
    const m = marketFor(regionId);
    const max = m?.stock.find(x => x.itemId === itemId)?.max ?? 0;
    return Math.floor(this.marketStock.get(`${regionId}:${itemId}`) ?? max);
  }

  /** Stock comes back to full over an hour. */
  private restockMarkets(seconds: number): void {
    for (const [key, left] of this.marketStock) {
      const [regionId, itemId] = key.split(":");
      const max = marketFor(regionId)?.stock.find(x => x.itemId === itemId)?.max ?? 0;
      const next = left + max * seconds / 3600;
      if (next >= max) this.marketStock.delete(key);
      else this.marketStock.set(key, next);
    }
  }

  /** Discount from the local faction's favour and your Charisma, up to 30%. */
  marketDiscount(regionId: string): number {
    return clamp(this.rankFor(regionId) * RankDiscount + Math.max(0, this.mod(Ability.Charisma)) * CharismaDiscount, 0, MaxDiscount);
  }

  marketBuyPrice(regionId: string, itemId: string): number {
    const def = this.def(itemId);
    if (!def) return 0;
    const price = Math.ceil(def.value * MarkUp * (1 - this.marketDiscount(regionId)));
    // Never less than you could sell it back for.
    return Math.max(price, Math.ceil(this.marketSellPrice(regionId, def) * 1.25) + 1);
  }

  marketSellPrice(regionId: string, def: ItemDef): number {
    const m = marketFor(regionId);
    const wanted = !!m && demandOf(def) === m.demand;
    return Math.max(1, Math.floor(this.sellPrice(def) * (wanted ? 1 + DemandBonus : 1)));
  }

  marketBuyProblem(itemId: string, count: number): string | null {
    const m = this.market;
    if (!m) return this.isTraveling ? "You're on the road." : "There's no market here.";
    if (!m.stock.some(x => x.itemId === itemId)) return "They don't sell that here.";
    if (this.marketStockLeft(m.regionId, itemId) < count) return "Not enough in stock.";
    if (this.gold < this.marketBuyPrice(m.regionId, itemId) * count) return "Not enough gold.";
    if (!this.bank.canAdd(itemId)) return "Your bank is full.";
    return null;
  }

  /** Buys from the market where you are. Returns how many you got. */
  buyFromMarket(itemId: string, count: number): number {
    const problem = this.marketBuyProblem(itemId, 1);
    if (problem) {
      this.say(problem);
      return 0;
    }
    const m = this.market!;
    const price = this.marketBuyPrice(m.regionId, itemId);
    const n = Math.min(count, this.marketStockLeft(m.regionId, itemId), Math.floor(this.gold / price));
    const got = this.bank.addUpTo(itemId, n);
    if (got <= 0) return 0;
    this.gold -= got * price;
    this.marketStock.set(`${m.regionId}:${itemId}`, this.marketStockLeft(m.regionId, itemId) - got);
    this.say(`Bought ${fmt(got)} x ${this.def(itemId)!.name} for ${fmt(got * price)} gold.`);
    this.counters.marketDeals++;
    this.touch();
    return got;
  }

  /** Sells from your bank at the market where you are (it pays extra for what the region wants). */
  sellAtMarket(itemId: string, count: number): number {
    const m = this.market;
    const def = this.def(itemId);
    if (!m || !def || count <= 0) return 0;
    if (this.isCursedId(itemId)) return 0;
    const sold = this.bank.remove(itemId, Math.min(count, this.bank.count(itemId)));
    const earned = sold * this.marketSellPrice(m.regionId, def);
    this.gold += earned;
    if (sold > 0) this.say(`Sold ${fmt(sold)} x ${def.name} to ${m.name} for ${fmt(earned)} gold.`);
    if (sold > 0) this.counters.marketDeals++;
    this.touch();
    return earned;
  }

  // ------------------------------------------------------------------ road encounters

  /** A random event on the road, settled by an ability check. */
  private roadEncounter(): void {
    const e = Encounters[this.rng.next(0, Encounters.length)];
    this.counters.encounters++;
    const dest = this.travelTarget!;
    const L = Math.max(1, dest.minCharacterLevel);
    const dc = 12 + Math.floor(L / 3);
    const bonus = this.mod(e.ability) + 2 + Math.floor(this.character.level / 20);
    let roll = this.rng.next(1, 21);
    let note = "";
    if (roll + bonus < dc && this.spendInspiration("checks")) {
      roll = this.rng.next(1, 21);
      note = ", inspired reroll";
    }
    const ok = roll + bonus >= dc;
    const check = `${AbilityInfo.name(e.ability)} check ${roll}+${bonus} vs DC ${dc}${note}`;
    let result = "";
    switch (e.id) {
      case "ambush": {
        if (ok) { const g = 20 * L + 50; this.gold += g; result = `+${fmt(g)} gold`; }
        else { const g = Math.min(this.gold, Math.round(Math.min(this.gold * 0.05, 30 * L + 50))); this.gold -= g; result = `-${fmt(g)} gold`; }
        break;
      }
      case "bridge":
      case "storm": {
        if (ok && e.id === "bridge") { this.travelLeft *= 0.7; result = "faster journey"; }
        else if (!ok) { const extra = e.id === "bridge" ? 15 : 20; this.travelLeft += extra; this.travelTotal += extra; result = `+${extra}s on the road`; }
        break;
      }
      case "merchant":
        if (ok) { const g = 15 * L + 40; this.gold += g; result = `+${fmt(g)} gold`; }
        break;
      case "pilgrim":
        if (ok) { this.gainInspiration(1, null); result = "+1 inspiration"; }
        break;
      case "shrine":
        if (ok) { this.restorePrayer(this.maxPrayer); result = "prayer restored"; }
        break;
      case "satchel":
        if (ok) { const g = 25 * L + 30; this.gold += g; result = `+${fmt(g)} gold`; }
        break;
      case "wolves":
        if (!ok) { const hp = Math.max(1, Math.round(this.maxHitpoints * 0.2)); this.playerHp = Math.max(1, this.playerHp - hp); result = `-${hp} HP`; }
        break;
    }
    if (ok) this.addRep(dest.id, RepPerEncounter, true);
    this.lastEncounter = `${e.name}: ${ok ? e.success : e.failure} (${check})${result ? `: ${result}` : ""}.`;
    this.say(`On the road. ${e.intro} ${this.lastEncounter}`);
  }

  // ------------------------------------------------------------------ factions

  factionFor(regionId: string) {
    return Factions.find(f => f.regionId === regionId) ?? null;
  }

  repFor(regionId: string): number {
    const f = this.factionFor(regionId);
    return f ? this.reputation.get(f.id) ?? 0 : 0;
  }

  rankFor(regionId: string): number {
    return factionRank(this.repFor(regionId));
  }

  addRep(regionId: string, amount: number, quiet = false): void {
    const f = this.factionFor(regionId);
    if (!f || amount <= 0) return;
    const before = this.reputation.get(f.id) ?? 0;
    const after = before + amount;
    this.reputation.set(f.id, after);
    const r0 = factionRank(before), r1 = factionRank(after);
    if (r1 > r0 && !quiet) this.say(`The ${f.name} now see you as ${FactionRanks[r1].name}!`);
    else if (r1 > r0) this.say(`${f.name}: ${FactionRanks[r1].name}.`);
  }

  /** Extra gold while you're in a region whose faction likes you. */
  get repGoldBonus(): number {
    return this.isTraveling ? 0 : this.rankFor(this.region.id) * RepGoldPerRank;
  }

  get repXpBonus(): number {
    return this.isTraveling ? 0 : this.rankFor(this.region.id) * RepXpPerRank;
  }

  // ------------------------------------------------------------------ faction quartermasters

  factionRewardProblem(r: FactionReward): string | null {
    const f = Factions.find(x => x.id === r.factionId)!;
    if (factionRank(this.reputation.get(f.id) ?? 0) < r.rank) return `Needs ${FactionRanks[r.rank].name} with the ${f.name}.`;
    if (this.isTraveling || this.region.id !== f.regionId) return `Their quartermaster is in ${this.content.regions.get(f.regionId)?.name}.`;
    if (this.gold < r.price) return `Needs ${fmt(r.price)} gold.`;
    if (!this.bank.canAdd(r.itemId)) return "Your bank is full.";
    return null;
  }

  buyFactionReward(itemId: string): boolean {
    const r = FactionRewards.find(x => x.itemId === itemId);
    if (!r) return false;
    const problem = this.factionRewardProblem(r);
    if (problem) {
      this.say(problem);
      return false;
    }
    this.gold -= r.price;
    this.bank.add(r.itemId, 1);
    this.say(`The quartermaster hands you a ${this.def(r.itemId)!.name.toLowerCase()}.`);
    this.touch();
    return true;
  }

  // ------------------------------------------------------------------ inspiration

  gainInspiration(n: number, why: string | null): void {
    const before = this.inspiration;
    this.inspiration = Math.min(MaxInspiration, this.inspiration + n);
    if (this.inspiration > before && why) this.say(`You feel inspired (${why}). Inspiration ${this.inspiration}/${MaxInspiration}.`);
  }

  private spendInspiration(use: InspireUse): boolean {
    if (this.inspiration <= 0 || !this.inspireOn.has(use)) return false;
    this.inspiration--;
    return true;
  }

  setInspireUse(use: InspireUse, on: boolean): void {
    if (on) this.inspireOn.add(use);
    else this.inspireOn.delete(use);
    this.touch();
  }

  // ================================================================== slayer

  slayerTask: { masterId: string; monsterId: string; left: number; total: number } | null = null;
  slayerPoints = 0;
  /** Spent at the slayer store. */
  slayerTokens = 0;
  slayerStreak = 0;
  slayerTasksDone = 0;
  readonly slayerBlocks = new Set<string>();
  readonly slayerUnlocks = new Set<string>();
  /** Take a new task from the same master and go fight it when one is done. */
  autoSlayer = true;
  private pendingSlayerFight = false;

  isOnTask(m: MonsterDef): boolean {
    const t = this.slayerTask;
    if (!t) return false;
    if (m.id === t.monsterId || m.eliteOf === t.monsterId) return true;
    // Bosses of the same kind count too: an undead boss for an undead task.
    const target = this.content.monsters.get(t.monsterId);
    return m.isBoss && !!target && familyOf(m) !== null && familyOf(m) === familyOf(target);
  }

  /** How many kills toward your task a monster is worth. */
  taskKillValue(m: MonsterDef): number {
    const t = this.slayerTask;
    if (!t || !this.isOnTask(m)) return 0;
    if (m.isBoss && m.id !== t.monsterId) return BossTaskKills;
    return m.eliteOf && this.slayerUnlocks.has("elite_hunter") ? 3 : 1;
  }

  /** Why you can't fight a monster for Slayer reasons (its Slayer level or a missing trinket), or null. Not checked in dungeons. */
  slayerFightProblem(m: MonsterDef): string | null {
    if (this.dungeonRun) return null;
    const lock = slayerLock(m);
    if (this.skills.level(SkillId.Slayer) < lock) return `Only a trained slayer can fight the ${m.name.toLowerCase()}: it needs Slayer ${lock}.`;
    const t = trinketFor(m);
    if (t && !this.wearingTrinket(t) && this.countAnywhere(t.id) <= 0)
      return `You need ${t.consumed ? "some " : "a "}${t.name.toLowerCase()} to fight ${m.isBoss ? m.name : "the " + m.name.toLowerCase()}. Buy it at the slayer store (Slayer tab).`;
    return null;
  }

  /** Whether a gear trinket is worn or wielded right now (consumables count if you have any). */
  wearingTrinket(t: SlayerTrinket): boolean {
    if (t.consumed) return this.countAnywhere(t.id) > 0;
    const worn = this.equipment.get(t.slot);
    return worn === t.id || (worn === "slayer_helm" && SlayerHelmParts.includes(t.id));
  }

  /** Whether you own a piece (worn, in the bank or storage), counting a Slayer helm for its parts. */
  ownsSlayerPiece(id: string): boolean {
    const own = (x: string) => this.countAnywhere(x) > 0 || AllEquipSlots.some(s => this.equipment.get(s) === x);
    return own(id) || (SlayerHelmParts.includes(id) && own("slayer_helm"));
  }

  slayerHelmProblem(): string | null {
    if (!this.slayerUnlocks.has("slayer_helm")) return "Unlock Slayer helm in the rewards shop first.";
    if (this.skills.level(SkillId.Slayer) < 55) return "Needs Slayer 55.";
    const missing = SlayerHelmParts.filter(id => this.bank.count(id) <= 0 && this.equipment.get(EquipSlot.Head) !== id);
    if (missing.length) return "Needs " + missing.map(id => this.def(id)?.name.toLowerCase() ?? id).join(", ") + " in your bank.";
    return null;
  }

  /** Joins the mask, earmuffs and respirator into a Slayer helm (worn parts are taken off first). */
  assembleSlayerHelm(): boolean {
    const problem = this.slayerHelmProblem();
    if (problem) {
      this.say(problem);
      return false;
    }
    const head = this.equipment.get(EquipSlot.Head) ?? "";
    const wasWorn = SlayerHelmParts.includes(head);
    if (wasWorn) this.equipment.take(EquipSlot.Head);
    for (const id of SlayerHelmParts) if (id !== head) this.bank.remove(id, 1);
    if (wasWorn) this.equipment.set(EquipSlot.Head, { itemId: "slayer_helm", count: 1 });
    else this.bank.add("slayer_helm", 1);
    this.clampVitals();
    this.say("You join the mask, earmuffs and respirator into a Slayer helm.");
    this.touch();
    return true;
  }

  /** Puts on the trinket a fight needs if it's in your bank. Null if you're ready, otherwise why not. */
  private wearTrinketFor(m: MonsterDef): string | null {
    const t = trinketFor(m);
    if (!t || this.dungeonRun || this.wearingTrinket(t)) return null;
    const pieceId = this.bank.count(t.id) > 0 ? t.id : SlayerHelmParts.includes(t.id) && this.bank.count("slayer_helm") > 0 ? "slayer_helm" : "";
    if (pieceId) {
      const def = this.def(pieceId)!;
      const problem = this.requirementProblem(def);
      if (problem) return `You can't ${t.slot === EquipSlot.MainHand ? "wield" : "wear"} your ${t.name.toLowerCase()}: ${problem}`;
      if (this.equipItem(t.id)) {
        this.say(`You ${t.slot === EquipSlot.MainHand ? "wield" : "put on"} your ${t.name.toLowerCase()} for the ${m.name.toLowerCase()}.`);
        return null;
      }
    }
    return `You need to ${t.slot === EquipSlot.MainHand ? "wield" : "wear"} a ${t.name.toLowerCase()} to fight ${m.isBoss ? m.name : "the " + m.name.toLowerCase()}.`;
  }

  slayerTrinketProblem(t: SlayerTrinket): string | null {
    if (this.skills.level(SkillId.Slayer) < t.slayerLevel) return `Needs Slayer ${t.slayerLevel}.`;
    if (!t.consumed && this.ownsSlayerPiece(t.id)) return "You already have one.";
    if (this.slayerTokens < t.price) return `Needs ${fmt(t.price)} slayer tokens (you have ${fmt(this.slayerTokens)}).`;
    if (!this.bank.canAdd(t.id)) return "Your bank is full.";
    return null;
  }

  /** Buys a trinket (or a pack of a consumable one) from the slayer store. */
  buySlayerTrinket(id: string): boolean {
    const t = SlayerTrinkets.find(x => x.id === id);
    if (!t) return false;
    const problem = this.slayerTrinketProblem(t);
    if (problem) {
      this.say(problem);
      return false;
    }
    this.slayerTokens -= t.price;
    this.bank.add(t.id, t.pack);
    this.say(`Bought ${t.pack > 1 ? t.pack + " x " : "a "}${t.name.toLowerCase()}.`);
    this.touch();
    return true;
  }

  slayerMaster(id: string): SlayerMaster | null {
    return SlayerMasters.find(m => m.id === id) ?? null;
  }

  /** Monsters a master could give you right now. */
  slayerOptions(master: SlayerMaster): MonsterDef[] {
    const lvl = this.skills.level(SkillId.Slayer);
    return this.content.monsters.all.filter(m => {
      if (m.eliteOf || m.dungeon || this.slayerBlocks.has(m.id)) return false;
      if (m.isBoss && !(master.id === "ashen_ranger" && this.slayerUnlocks.has("boss_bounties"))) return false;
      if (!m.isBoss && (m.level < master.minLevel || m.level > master.maxLevel)) return false;
      if (slayerRequirement(m) > lvl || this.lockReason(m)) return false;
      // Never a task you can't even start: its gear must be owned or affordable right now.
      const gear = trinketFor(m);
      if (gear && !this.ownsSlayerPiece(gear.id) && this.slayerTokens < gear.price) return false;
      const r = this.monsterRegion(m);
      return !r || !this.regionProblem(r);
    });
  }

  slayerMasterProblem(master: SlayerMaster): string | null {
    if (this.combatLevel < master.combatLevel) return `${master.name} needs combat level ${master.combatLevel}.`;
    if (this.skills.level(SkillId.Slayer) < master.slayerLevel) return `${master.name} needs Slayer ${master.slayerLevel}.`;
    if (this.slayerTask) return "Finish (or skip) your current task first.";
    if (this.slayerOptions(master).length === 0) return "They have nothing for you right now.";
    return null;
  }

  /** Takes a task from a master. */
  takeSlayerTask(masterId: string, quiet = false): boolean {
    const master = this.slayerMaster(masterId);
    if (!master) return false;
    const problem = this.slayerMasterProblem(master);
    if (problem) {
      if (!quiet) this.say(problem);
      return false;
    }
    const options = this.slayerOptions(master);
    const m = options[this.rng.next(0, options.length)];
    let total = m.isBoss ? this.rng.next(3, 9) : this.rng.next(master.amount[0], master.amount[1] + 1);
    if (this.slayerUnlocks.has("bigger_bounties")) total = Math.round(total * 1.5);
    this.slayerTask = { masterId, monsterId: m.id, left: total, total };
    this.say(`${master.name}: "Go and slay ${total} ${m.name.toLowerCase()}${total > 1 && !m.name.endsWith("s") ? "s" : ""}."`);
    this.touch();
    return true;
  }

  /** Goes to fight your task monster. */
  fightSlayerTask(): boolean {
    return !!this.slayerTask && this.goAndFight(this.slayerTask.monsterId);
  }

  setAutoSlayer(on: boolean): void {
    this.autoSlayer = on;
    this.touch();
  }

  private slayerKill(m: MonsterDef): void {
    const task = this.slayerTask!;
    const counts = this.taskKillValue(m);
    task.left = Math.max(0, task.left - counts);
    this.gainSkillXp(SkillId.Slayer, m.isBoss ? m.hitpoints : m.hitpoints * counts);
    if (task.left > 0) return;
    const master = this.slayerMaster(task.masterId)!;
    this.slayerStreak++;
    this.slayerTasksDone++;
    const points = Math.round(master.points * streakMultiplier(this.slayerStreak) * (this.slayerUnlocks.has("bigger_bounties") ? 1.5 : 1));
    this.slayerPoints += points;
    const tokens = this.slayerTaskTokens(task);
    this.slayerTokens += tokens;
    this.addRep(master.regionId, RepPerSlayerTask);
    this.slayerTask = null;
    this.say(`Slayer task complete! +${points} points and ${fmt(tokens)} slayer tokens (streak ${this.slayerStreak}).`);
    this.rollPet({ kind: "slayer" }, 0);
    if (this.autoSlayer && this.takeSlayerTask(master.id, true)) this.pendingSlayerFight = true;
  }

  /** Slayer tokens a task pays when it's finished (for the slayer store). */
  slayerTaskTokens(task: { masterId: string; monsterId: string; total: number }): number {
    const m = this.content.monsters.get(task.monsterId);
    const master = this.slayerMaster(task.masterId);
    return m && master ? slayerTokens(master, m, task.total) : 0;
  }

  slayerRewardProblem(id: string): string | null {
    const r = SlayerRewards.find(x => x.id === id);
    if (!r) return "Unknown reward.";
    if (!r.repeatable && this.slayerUnlocks.has(id)) return "You already have it.";
    if (this.skills.level(SkillId.Slayer) < r.slayerLevel) return `Needs Slayer ${r.slayerLevel}.`;
    if (this.slayerPoints < r.cost) return `Needs ${r.cost} points.`;
    if ((id === "skip" || id === "block") && !this.slayerTask) return "You have no task.";
    if (id === "block" && this.slayerBlocks.size >= MaxSlayerBlocks) return `You can only block ${MaxSlayerBlocks} monsters. Unblock one first.`;
    if (id === "slayers_mask" && !this.bank.canAdd("slayers_mask")) return "Your bank is full.";
    return null;
  }

  buySlayerReward(id: string): boolean {
    const problem = this.slayerRewardProblem(id);
    if (problem) {
      this.say(problem);
      return false;
    }
    const r = SlayerRewards.find(x => x.id === id)!;
    this.slayerPoints -= r.cost;
    const task = this.slayerTask;
    if (id === "skip" || id === "block") {
      if (id === "block") this.slayerBlocks.add(task!.monsterId);
      const master = task!.masterId;
      this.slayerTask = null;
      if (this.inCombat && this.combatTarget && (this.combatTarget.id === task!.monsterId || this.combatTarget.eliteOf === task!.monsterId)) this.stopCombat(null);
      this.say(id === "block" ? "Blocked. You'll never be sent after them again." : "Task skipped.");
      this.takeSlayerTask(master, true);
    } else {
      if (id === "slayers_mask") this.bank.add("slayers_mask", 1);
      this.slayerUnlocks.add(id);
      this.say(`Unlocked: ${r.name}.`);
    }
    this.touch();
    return true;
  }

  unblockMonster(id: string): void {
    this.slayerBlocks.delete(id);
    this.touch();
  }

  // ================================================================== imbuing (the Sigilcraft altar)

  /** The plain piece an item was made from (itself if it isn't imbued), if it can go on the altar. */
  imbueBase(itemId: string): ItemDef | null {
    const d = this.def(itemId);
    if (!d || !isImbuable(d)) return null;
    return d.imbueOf ? this.def(d.imbueOf) : d;
  }

  imbueCostFor(itemId: string): ImbueCost | null {
    const base = this.imbueBase(itemId);
    return base ? imbueCost(imbuePower(base)) : null;
  }

  /** Why you can't imbue (or re-roll) one of these from your bank right now, or null. */
  imbueProblem(itemId: string): string | null {
    const base = this.imbueBase(itemId);
    const cost = this.imbueCostFor(itemId);
    if (!base || !cost) return "Only rings, amulets and charms can be imbued.";
    if (this.bank.count(itemId) <= 0) return "Put it in your bank first.";
    if (this.skills.level(SkillId.Sigilcraft) < cost.level) return `Needs Sigilcraft ${cost.level}.`;
    if (this.gold < cost.gold) return `Needs ${fmt(cost.gold)} gold.`;
    if (this.bank.count(cost.sigil) < cost.sigils) return `Needs ${cost.sigils} ${this.def(cost.sigil)!.name.toLowerCase()}s.`;
    return null;
  }

  /** Imbues a piece from the bank with a random effect (a different one, if it's already imbued). Returns the new item's id. */
  imbue(itemId: string): string | null {
    const problem = this.imbueProblem(itemId);
    if (problem) {
      this.say(problem);
      return null;
    }
    const base = this.imbueBase(itemId)!;
    const cost = this.imbueCostFor(itemId)!;
    const current = this.def(itemId)!.imbueEffect;
    const options = ImbueEffects.filter(e => e.id !== current);
    const effect = options[this.rng.next(0, options.length)];
    const newId = imbuedId(base.id, effect.id);
    this.bank.remove(itemId, 1);
    if (!this.bank.canAdd(newId, 1)) {
      this.bank.add(itemId, 1);
      this.say("Your bank is full. Make a slot free first.");
      return null;
    }
    this.bank.add(newId, 1);
    this.gold -= cost.gold;
    this.bank.remove(cost.sigil, cost.sigils);
    this.gainSkillXp(SkillId.Sigilcraft, cost.xp);
    const made = this.def(newId)!;
    this.say(`The altar flares. You now have a ${made.name}: ${made.description.split("Imbued: ")[1] ?? ""}`);
    this.touch();
    return newId;
  }

  // ================================================================== farming

  seedDef(id: string | null): SeedDef | null {
    return id ? this.content.seeds.find(s => s.id === id) ?? null : null;
  }

  /** Seeds you could plant in a patch right now (the right type, your level, in the bank). */
  seedsFor(type: PatchType): SeedDef[] {
    return this.content.seeds.filter(s => s.type === type);
  }

  isPatchUnlocked(p: FarmPatch): boolean {
    return this.skills.level(SkillId.Farming) >= p.unlockLevel;
  }

  isPatchReady(p: FarmPatch): boolean {
    return !!p.seedId && p.growLeft <= 0;
  }

  /** Real seconds until a patch is ready, at your current growth speed. */
  patchSecondsLeft(p: FarmPatch): number {
    return p.seedId ? Math.max(0, p.growLeft) / this.farmingSpeed : 0;
  }

  /** Luck and Agility make things grow faster. */
  get farmingSpeed(): number {
    return this.skillSpeed(SkillId.Farming) * (1 + this.houseBonus.growth);
  }

  /** Chance a ready crop is diseased: 30% at the seed's level, falling to 0 over 40 levels. */
  diseaseChance(seed: SeedDef): number {
    const over = this.skills.level(SkillId.Farming) - seed.level;
    return clamp(0.3 * clamp(1 - over / 40, 0, 1) * Math.max(0.5, 1 - 0.03 * this.mod(Ability.Luck)), 0, 0.95);
  }

  /** Null if the seed can go in this patch now, otherwise why not. */
  plantProblem(index: number, seedId: string): string | null {
    const p = this.patches[index];
    const seed = this.seedDef(seedId);
    if (!p || !seed) return "Unknown patch or seed.";
    if (!this.character.creationComplete) return "Finish creating your character first.";
    if (!this.isPatchUnlocked(p)) return `This ${PatchTypes.name(p.type).toLowerCase()} opens at Farming ${p.unlockLevel}.`;
    if (p.seedId) return "Something is already growing there.";
    if (seed.type !== p.type) return `${seed.name} go in a ${PatchTypes.name(seed.type).toLowerCase()}.`;
    if (this.skills.level(SkillId.Farming) < seed.level) return `${seed.name} need Farming level ${seed.level}.`;
    if (this.bank.count(seed.id) <= 0) return `You have no ${seed.name.toLowerCase()} in your bank.`;
    return null;
  }

  plant(index: number, seedId: string): boolean {
    const problem = this.plantProblem(index, seedId);
    if (problem) {
      this.say(problem);
      return false;
    }
    const seed = this.seedDef(seedId)!;
    this.bank.remove(seed.id, 1);
    const p = this.patches[index];
    p.seedId = seed.id;
    p.growLeft = seed.growSeconds;
    this.gainSkillXp(SkillId.Farming, seed.plantXp);
    this.touch();
    return true;
  }

  /** Harvests a ready patch into the bank. Returns the number of items gathered (0 if it was diseased). */
  /** Like a tree's hidden log count: a base number of picks, and each pick may not use one up, more often at higher Farming. */
  harvestCount(seed: SeedDef): number {
    let lives = this.rng.next(seed.yieldMin, seed.yieldMax + 1);
    const save = this.harvestSaveChance(seed);
    let n = 0;
    while (lives > 0 && n < 500) {
      n++;
      if (this.rng.nextDouble() >= save) lives--;
    }
    return n;
  }

  /** Chance a pick doesn't use up the patch: 1.2% per Farming level above the seed's, up to 60%. */
  harvestSaveChance(seed: SeedDef): number {
    return clamp(0.012 * (this.skills.level(SkillId.Farming) - seed.level), 0, 0.6);
  }

  harvest(index: number, quiet = false): number {
    const p = this.patches[index];
    const seed = p ? this.seedDef(p.seedId) : null;
    if (!p || !seed || !this.isPatchReady(p)) return 0;
    p.seedId = null;
    p.growLeft = 0;
    let gathered = 0;
    if (this.rng.nextDouble() < this.diseaseChance(seed)) {
      if (!quiet) this.say(`Your ${seed.name.toLowerCase().replace(/ seeds$/, "")} was diseased. Nothing to harvest.`);
    } else {
      gathered = this.harvestCount(seed);
      this.rollPet({ kind: "skill", skill: SkillId.Farming }, seed.growSeconds / (3600 * SkillPetHours) * 4);
      this.store(seed.product, gathered, null);
      this.harvests++;
      this.gainSkillXp(SkillId.Farming, seed.harvestXp * gathered);
      let extra = "";
      if (seed.type === PatchType.Tree) {
        // Felling a tree you grew yourself: bonus Woodcutting XP, and nests like any tree.
        const chop = this.content.activities.all.find(x => this.isTree(x) && x.outputs.some(o => o.itemId === seed.product));
        const wcXp = (chop ? chop.xp : seed.harvestXp) * 1.5 * gathered;
        this.gainSkillXp(SkillId.Woodcutting, wcXp);
        for (let i = 0; i < gathered; i++) this.rollNest(null);
        extra = ` (+${fmt(wcXp * this.xpMultiplier)} Woodcutting XP)`;
      }
      if (!quiet) this.say(`You harvest ${gathered} x ${this.def(seed.product)?.name ?? seed.product}${extra}.`);
    }
    if (p.auto && this.bank.count(seed.id) > 0 && this.skills.level(SkillId.Farming) >= seed.level) this.plant(index, seed.id);
    this.touch();
    return gathered;
  }

  setPatchAuto(index: number, auto: boolean): void {
    const p = this.patches[index];
    if (!p) return;
    p.auto = auto;
    this.touch();
  }

  /** Pulls up whatever is growing (the seed is lost). */
  clearPatch(index: number): void {
    const p = this.patches[index];
    if (!p || !p.seedId) return;
    p.seedId = null;
    p.growLeft = 0;
    this.touch();
  }

  /** Buys seeds from the seed merchant. */
  buySeeds(seedId: string, count: number): boolean {
    const seed = this.seedDef(seedId);
    if (!seed || seed.price <= 0 || count <= 0) return false;
    const cost = seed.price * count;
    if (this.gold < cost) {
      this.say(`${count} ${seed.name.toLowerCase()} cost ${fmt(cost)} gold.`);
      return false;
    }
    if (!this.bank.add(seed.id, count)) {
      this.say("Your bank is full.");
      return false;
    }
    this.gold -= cost;
    this.touch();
    return true;
  }

  /** Grows every patch. Patches set to auto harvest and replant themselves. */
  private tickFarm(seconds: number): void {
    const speed = this.farmingSpeed;
    for (let i = 0; i < this.patches.length; i++) {
      const p = this.patches[i];
      if (!p.seedId || p.growLeft <= 0) continue;
      p.growLeft -= seconds * speed;
      if (p.growLeft > 0) continue;
      const seed = this.seedDef(p.seedId);
      if (p.auto) this.harvest(i, false);
      else if (seed) this.say(`Your ${seed.name.toLowerCase().replace(/ seeds$/, "").replace(/ sapling$/, " tree")} is ready to harvest (Farm tab).`);
      this.touch();
    }
  }

  /** XP outside the activity loop (farming), with the usual multipliers and level-up messages. */
  private gainSkillXp(skill: SkillId, baseXp: number): void {
    const xp = baseXp * (this.xpMultiplier + this.houseBonus.skillXp[skill] + this.repXpBonus);
    const levels = this.skills.addXp(skill, xp);
    this.onXpGained.emit(skill, xp);
    if (levels > 0) this.say(`Level up! ${SkillInfo.name(skill)} is now level ${this.skills.level(skill)}.`);
    this.giveCharacterXp(xp);
  }

  // ================================================================== challenges

  /** Kill totals for challenges: all monsters (elites count as their monster), elites, bosses and per region. */
  private killTotals(): { all: number; elites: number; bosses: number; byRegion: Map<string, number> } {
    let all = 0, elites = 0, bosses = 0;
    const byRegion = new Map<string, number>();
    for (const m of this.content.monsters.all) {
      const n = this.killCount(m.id);
      if (n === 0) continue;
      if (m.eliteOf) {
        elites += n;
        continue;
      }
      all += n;
      if (m.isBoss) bosses += n;
      byRegion.set(m.area, (byRegion.get(m.area) ?? 0) + n);
    }
    return { all, elites, bosses, byRegion };
  }

  /** Progress toward every challenge at once (cheaper than one at a time). */
  challengeProgressAll(): Map<string, number> {
    const kills = this.killTotals();
    const quests = this.content.quests.all.filter(q => this.questState(q.id) === QuestStatus.Complete).length;
    const out = new Map<string, number>();
    for (const ch of this.content.challenges) {
      let v = 0;
      switch (ch.kind) {
        case ChallengeKind.SkillLevel: v = this.skills.level(ch.skill!); break;
        case ChallengeKind.TotalLevel: v = this.skills.totalLevel; break;
        case ChallengeKind.Actions: v = this.actionCounts[ch.skill!]; break;
        case ChallengeKind.Kills: v = kills.all; break;
        case ChallengeKind.EliteKills: v = kills.elites; break;
        case ChallengeKind.BossKills: v = kills.bosses; break;
        case ChallengeKind.DefeatMonster: v = this.killCount(ch.target!); break;
        case ChallengeKind.RegionKills: v = kills.byRegion.get(ch.target!) ?? 0; break;
        case ChallengeKind.QuestsDone: v = quests; break;
        case ChallengeKind.Harvests: v = this.harvests; break;
        case ChallengeKind.CharacterLevel: v = this.character.level; break;
      }
      out.set(ch.id, Math.min(v, ch.goal));
    }
    return out;
  }

  /** Challenges finished but not yet claimed. */
  get challengesReady(): number {
    const p = this.challengeProgressAll();
    return this.content.challenges.filter(ch => !this.claimedChallenges.has(ch.id) && (p.get(ch.id) ?? 0) >= ch.goal).length;
  }

  claimChallenge(id: string, progress = this.challengeProgressAll()): boolean {
    const ch = this.content.challenges.find(x => x.id === id);
    if (!ch || this.claimedChallenges.has(id) || (progress.get(id) ?? 0) < ch.goal) return false;
    this.claimedChallenges.add(id);
    const r = ch.reward;
    this.gold += r.gold;
    for (const it of r.items) this.store(it.itemId, it.count, null);
    if (r.xp) {
      const levels = this.skills.addXp(r.xp.skill, r.xp.xp);
      if (levels > 0) this.say(`Level up! ${SkillInfo.name(r.xp.skill)} is now level ${this.skills.level(r.xp.skill)}.`);
    }
    if (r.bankSlots > 0) this.bank.capacity = Math.min(Bank.MaxCapacity, this.bank.capacity + r.bankSlots);
    this.say(`Challenge complete: ${ch.name}! Reward: ${describeReward(this.content, r)}.`);
    this.gainInspiration(1, null);
    this.touch();
    return true;
  }

  claimAllChallenges(): number {
    const progress = this.challengeProgressAll();
    let n = 0;
    for (const ch of this.content.challenges) if (this.claimChallenge(ch.id, progress)) n++;
    return n;
  }

  // ================================================================== quests

  private readonly quests = new Map<string, QuestProgress>();
  private readonly questsReadyNotified = new Set<string>();

  questState(questId: string): QuestStatus {
    const p = this.quests.get(questId);
    if (p) return p.status;
    const q = this.content.quests.get(questId);
    if (!q) return QuestStatus.Locked;
    for (const req of q.requires) if (this.quests.get(req)?.status !== QuestStatus.Complete) return QuestStatus.Locked;
    return QuestStatus.Available;
  }

  get questPoints(): number {
    return this.content.quests.all.reduce((n, q) => n + (this.questState(q.id) === QuestStatus.Complete ? q.questPoints : 0), 0);
  }

  get questPointsTotal(): number {
    return this.content.quests.all.reduce((n, q) => n + q.questPoints, 0);
  }

  /** Bonus feats earned from completed quests. */
  get questFeats(): number {
    return this.content.quests.all.reduce((n, q) => n + (this.questState(q.id) === QuestStatus.Complete ? q.rewardFeats : 0), 0);
  }

  acceptQuest(questId: string): boolean {
    const q = this.content.quests.get(questId);
    if (!q) return false;
    const state = this.questState(questId);
    if (state !== QuestStatus.Available) {
      this.say(state === QuestStatus.Locked ? "Finish the earlier quests first." : "You've already taken that quest.");
      return false;
    }
    const baselines = q.objectives.map(o => (o.kind === QuestObjectiveKind.Kill ? this.killCount(o.target) : 0));
    this.quests.set(questId, { status: QuestStatus.Active, baselines });
    this.say(`Quest accepted: ${q.name}.`);
    this.touch();
    return true;
  }

  /** Progress toward one objective, capped at its amount. */
  objectiveProgress(q: QuestDef, index: number): number {
    const o = q.objectives[index];
    const state = this.questState(q.id);
    if (state === QuestStatus.Complete) return o.amount;
    switch (o.kind) {
      case QuestObjectiveKind.Kill: {
        const p = this.quests.get(q.id);
        if (state !== QuestStatus.Active || !p) return 0;
        const baseline = p.baselines[index] ?? 0;
        return Math.min(o.amount, Math.max(0, this.killCount(o.target) - baseline));
      }
      case QuestObjectiveKind.Deliver:
        return Math.min(o.amount, this.countAnywhere(o.target));
      case QuestObjectiveKind.ReachLevel:
        return Math.min(o.amount, this.skills.level(o.skill));
    }
  }

  canHandIn(questId: string): boolean {
    const q = this.content.quests.get(questId);
    if (!q || this.questState(questId) !== QuestStatus.Active) return false;
    return q.objectives.every((o, i) => this.objectiveProgress(q, i) >= o.amount);
  }

  handInQuest(questId: string): boolean {
    const q = this.content.quests.get(questId);
    if (!q || !this.canHandIn(questId)) {
      this.say("That quest isn't finished yet.");
      return false;
    }
    for (const o of q.objectives) if (o.kind === QuestObjectiveKind.Deliver) this.consume(o.target, o.amount);
    this.quests.get(questId)!.status = QuestStatus.Complete;
    this.questsReadyNotified.delete(questId);

    const rewards: string[] = [];
    if (q.rewardGold > 0) {
      this.gold += q.rewardGold;
      rewards.push(`${fmt(q.rewardGold)} gold`);
    }
    if (q.rewardCombatXp > 0) {
      this.giveCombatXp(this.style, q.rewardCombatXp, true);
      rewards.push(`${fmt(q.rewardCombatXp)} combat XP (${TrainingStances.describe(this.stanceStyle, this.stance(this.stanceStyle))}, 25% Vitality)`);
    }
    for (const r of q.rewardXp) {
      this.grantQuestXp(r.skill, r.xp);
      rewards.push(`${fmt(r.xp)} ${SkillInfo.name(r.skill)} XP`);
    }
    for (const item of q.rewardItems) {
      this.store(item.itemId, item.count, null);
      rewards.push(`${item.count} x ${this.def(item.itemId)?.name ?? item.itemId}`);
    }
    if (q.rewardFeats > 0) rewards.push(`${q.rewardFeats > 1 ? q.rewardFeats + " bonus feats" : "a bonus feat"} (Feats tab)`);
    const questRegion = this.content.regions.byDisplayName(q.area);
    if (questRegion) {
      this.addRep(questRegion.id, RepPerQuest, true);
      rewards.push(`${RepPerQuest} reputation with the ${this.factionFor(questRegion.id)?.name}`);
    }
    if (this.inspiration < MaxInspiration) rewards.push("inspiration");
    this.gainInspiration(1, null);
    this.say(`Quest complete: ${q.name}! Rewards: ${rewards.join(", ")}.${q.unlocks ? ` Unlocked: ${q.unlocks}.` : ""}`);
    this.touch();
    return true;
  }

  /** Quest XP isn't boosted by your XP multipliers. */
  private grantQuestXp(skill: SkillId, xp: number): void {
    const levels = this.skills.addXp(skill, xp);
    this.onXpGained.emit(skill, xp);
    if (levels > 0) this.say(`Level up! ${SkillInfo.name(skill)} is now level ${this.skills.level(skill)}.`);
  }

  /** Lets you know once when an active quest is ready to hand in. */
  private checkQuestProgress(): void {
    for (const [id, p] of this.quests) {
      if (p.status !== QuestStatus.Active || this.questsReadyNotified.has(id) || !this.canHandIn(id)) continue;
      this.questsReadyNotified.add(id);
      this.say(`Quest ready to hand in: ${this.content.quests.get(id)!.name} (Quests tab).`);
    }
  }

  get activeQuestsReady(): number {
    let n = 0;
    for (const [id, p] of this.quests) if (p.status === QuestStatus.Active && this.canHandIn(id)) n++;
    return n;
  }

  // ================================================================== save / load

  toSave(nowMs = Date.now()): SaveData {
    const save = newSave();
    save.savedAtMs = nowMs;
    this.character.writeTo(save);
    save.skillXp = this.skills.write();
    save.feats = [...this.feats.taken];
    save.region = this.region.id;
    save.travelTo = this.travelTarget ? this.travelTarget.id : null;
    save.travelLeft = this.travelLeft;
    save.bank = this.bank.toList();
    save.bankSlots = this.bank.capacity;
    save.worn = this.equipment.toArray();
    save.toolbelt = this.toolbelt.toArray();
    save.activityId = this.currentActivity ? this.currentActivity.id : null;
    save.activityProgress = this.progressSeconds;
    save.gold = this.gold;

    save.meleeStance = this.stances[CombatStyle.Melee];
    save.unarmedStance = this.stances[CombatStyle.None];
    save.rangedStance = this.stances[CombatStyle.Ranged];
    save.magicStance = this.stances[CombatStyle.Magic];
    save.playerHp = this.playerHp;
    save.mana = this.mana;
    save.combatMonsterId = this.huntTarget ? this.huntTarget.id : this.combatTarget ? this.combatTarget.id : null;
    save.potionBuffs = [...this.potionBuffs].map(([id, left]) => ({ id, left }));
    save.autoPotions = [...this.autoPotions];
    save.prayerPoints = this.prayerPoints;
    save.blessings = [...this.activeBlessings];
    save.autoOffer = this.autoOffer;
    save.pets = [...this.pets];
    save.tutorial = { done: [...this.tutorialDone], dismissed: this.tutorialDismissed };
    save.mastery = [...this.masteryXp].map(([id, xp]) => ({ id, xp }));
    save.dungeons = { clears: [...this.dungeonClears].map(([id, n]) => ({ id, n })), auto: this.autoDungeon, run: this.dungeonRun ? { ...this.dungeonRun } : null };
    save.slayer = {
      task: this.slayerTask ? { ...this.slayerTask } : null, points: this.slayerPoints, tokens: this.slayerTokens, streak: this.slayerStreak, done: this.slayerTasksDone,
      blocks: [...this.slayerBlocks], unlocks: [...this.slayerUnlocks], auto: this.autoSlayer,
    };
    save.tabletop = {
      attuned: [...this.attuned], inspiration: this.inspiration, inspireOn: [...this.inspireOn], identifyCooldown: this.identifyCooldown,
      familiar: this.familiar ? { ...this.familiar } : null,
      autoResummon: this.autoResummon,
      lootBag: [...this.lootBag].map(([id, n]) => ({ id, n })), lootBagGold: this.lootBagGold, killStreak: this.killStreak, bankEvery: this.bankEvery,
      lootLost: this.lootLostTotal, retreatNoFood: this.retreatWhenOutOfFood, counters: { ...this.counters },
      classId: this.classId, ancestryId: this.ancestryId, supportSpells: [...this.supportSpells],
      maneuvers: [...this.maneuvers], reactionId: this.reactionId,
      autoRevive: this.autoRevive,
      market: [...this.marketStock].map(([k, v]) => ({ k, v })),
      reputation: [...this.reputation].map(([id, v]) => ({ id, v })),
      collected: [...this.collected],
    };
    save.house = {
      tier: this.houseTier, rooms: this.houseRooms.map(r => ({ room: r.room, builds: { ...r.builds } })),
      graceLeft: this.altarGraceLeft, graceTier: this.altarGraceTier, autoAltar: this.autoAltar,
    };
    save.bonfireLeft = this.bonfireLeft;
    save.patches = this.patches.map(p => ({ seedId: p.seedId, growLeft: p.growLeft, auto: p.auto }));
    save.guild = this.guild ? this.guild.id : null;
    save.actionCounts = [...this.actionCounts];
    save.harvests = this.harvests;
    save.challenges = [...this.claimedChallenges];
    save.pools = [...this.pools].map(([key, left]) => ({ key, left }));
    save.selectedSpellId = this.selectedSpellId;
    save.autoEatThreshold = this.autoEatThreshold;
    save.kills = [...this.kills].map(([monster, count]) => ({ monster, count }));

    save.manualSkills = [...this.manualOnly];
    save.quests = [...this.quests].map(([id, p]): QuestSave => ({ id, status: p.status, baselines: [...p.baselines] }));
    save.containers = this.containers.map(c => c.toSave());
    save.workers = this.workers.map(w => w.toSave());
    return save;
  }

  /**
   * Save version 6: the old Melee skill (id 7) is now Attack; Strength gets the same XP, and Vitality gets
   * Defense's XP (Vitality would have earned about as much). Returns the levels gained.
   */
  private splitOldMeleeSkill(): number {
    const melee = this.skills.getXp(SkillId.Attack);
    const defense = this.skills.getXp(SkillId.Defense);
    return this.skills.addXp(SkillId.Strength, melee) + this.skills.addXp(SkillId.Vitality, defense);
  }

  load(save: SaveData): void {
    const version = save.version ?? 1;
    this.loadNotice = null;
    const newAbilities = this.character.readFrom(save);
    this.skills.read(save.skillXp);
    const splitLevels = version < 6 ? this.splitOldMeleeSkill() : 0;
    this.feats.load(save.feats);
    this.bank.load(save.bank, save.bankSlots ?? Bank.DefaultCapacity);
    // The backpack is gone (save version 8): anything that was in it goes to the bank.
    let carried = 0;
    for (const st of save.backpack ?? []) {
      if (isEmpty(st)) continue;
      const def = this.def(migrateItemId(st.itemId));
      if (def && this.bank.add(def.id, st.count)) carried++;
    }
    if (version >= 3) this.equipment.load(save.worn);
    else this.equipment.loadLegacy(save.equipment);
    this.toolbelt.load(save.toolbelt);
    this.currentActivity = this.content.activities.get(save.activityId);
    this.progressSeconds = this.currentActivity ? Math.max(0, save.activityProgress || 0) : 0;
    this.gold = Math.max(0, save.gold || 0);

    for (const c of this.containers) c.load(save.containers?.find(s => s && s.skill === c.skill), this.content.items, migrateItemId, version);
    for (const w of this.workers) w.load(save.workers?.find(s => s && s.skill === w.skill && (s.region ?? "ashfield") === w.regionId));

    // Quests and active skills.
    this.quests.clear();
    this.questsReadyNotified.clear();
    for (const qs of save.quests ?? []) {
      if (!qs || !this.content.quests.get(qs.id)) continue;
      this.quests.set(qs.id, {
        status: qs.status === QuestStatus.Complete ? QuestStatus.Complete : QuestStatus.Active,
        baselines: qs.baselines ? [...qs.baselines] : [],
      });
    }
    this.resetActiveSkills();
    this.manualOnly.clear();
    for (const id of save.manualSkills ?? []) if (ActiveSkills.get(id)) this.manualOnly.add(id);

    // Combat.
    this.stances[CombatStyle.Melee] = clamp(save.meleeStance || 0, 0, TrainingStances.count(CombatStyle.Melee) - 1);
    this.stances[CombatStyle.None] = clamp(save.unarmedStance || 0, 0, TrainingStances.count(CombatStyle.None) - 1);
    this.stances[CombatStyle.Ranged] = clamp(save.rangedStance || 0, 0, TrainingStances.count(CombatStyle.Ranged) - 1);
    this.stances[CombatStyle.Magic] = clamp(save.magicStance || 0, 0, TrainingStances.count(CombatStyle.Magic) - 1);
    this.kills.clear();
    for (const k of save.kills ?? []) if (k && k.monster) this.kills.set(k.monster, k.count);
    this.selectedSpellId = this.content.spells.get(save.selectedSpellId) ? save.selectedSpellId! : "ember_bolt";
    this.autoEatThreshold = version >= 4 ? clamp(save.autoEatThreshold ?? 0.5, 0, 0.9) : 0.5;
    this.resetVitals();
    if (version >= 4) {
      if ((save.playerHp ?? 0) > 0) this.playerHp = Math.min(this.maxHitpoints, save.playerHp!);
      this.mana = clamp(save.mana ?? 0, 0, this.maxMana);
    }
    this.potionBuffs.clear();
    for (const b of save.potionBuffs ?? []) if (this.potionDef(b.id) && b.left > 0) this.potionBuffs.set(b.id, b.left);
    this.autoPotions.clear();
    for (const id of save.autoPotions ?? []) if (this.potionDef(id)) this.autoPotions.add(id);
    this.activeBlessings.clear();
    for (const id of save.blessings ?? []) if (this.blessingDef(id) && this.activeBlessings.size < this.blessingSlots) this.activeBlessings.add(id);
    this.autoOffer = save.autoOffer ?? true;
    this.loadHouse(save.house);
    this.tutorialDone.clear();
    for (const id of save.tutorial?.done ?? []) this.tutorialDone.add(id);
    // Older saves: anyone past character creation has seen enough of the game to skip the tutorial.
    this.tutorialDismissed = save.tutorial ? save.tutorial.dismissed : this.character.creationComplete;
    this.pets.clear();
    for (const id of save.pets ?? []) if (Pets.some(p => p.id === id)) this.pets.add(id);
    this.recalcHouse(false);
    this.masteryXp.clear();
    for (const x of save.mastery ?? []) if (this.content.activities.get(x.id)) this.masteryXp.set(x.id, Math.max(0, x.xp));
    this.dungeonClears.clear();
    for (const x of save.dungeons?.clears ?? []) if (this.dungeonDef(x.id)) this.dungeonClears.set(x.id, Math.max(0, Math.floor(x.n)));
    this.autoDungeon = save.dungeons?.auto ?? true;
    const run = save.dungeons?.run;
    this.dungeonRun = run && this.dungeonDef(run.id) ? { id: run.id, room: clamp(Math.floor(run.room), 0, this.dungeonDef(run.id)!.rooms.length - 1) } : null;
    const sl = save.slayer;
    const taskOk = sl?.task && this.content.monsters.get(sl.task.monsterId) && this.slayerMaster(sl.task.masterId);
    this.slayerTask = taskOk ? { ...sl!.task!, left: Math.max(1, Math.floor(sl!.task!.left)) } : null;
    this.slayerPoints = Math.max(0, Math.floor(sl?.points ?? 0));
    this.slayerTokens = Math.max(0, Math.floor(sl?.tokens ?? 0));
    this.slayerStreak = Math.max(0, Math.floor(sl?.streak ?? 0));
    this.slayerTasksDone = Math.max(0, Math.floor(sl?.done ?? 0));
    this.slayerBlocks.clear();
    for (const id of sl?.blocks ?? []) if (this.content.monsters.get(id)) this.slayerBlocks.add(id);
    this.slayerUnlocks.clear();
    for (const id of sl?.unlocks ?? []) if (SlayerRewards.some(r => r.id === id)) this.slayerUnlocks.add(id);
    this.autoSlayer = sl?.auto ?? true;
    this.resetTabletop();
    const tt = save.tabletop;
    if (tt) {
      for (const id of tt.attuned ?? []) if (this.def(id)) this.attuned.add(id);
      this.inspiration = clamp(Math.floor(tt.inspiration ?? 0), 0, MaxInspiration);
      this.inspireOn.clear();
      for (const u of tt.inspireOn ?? []) if (["death", "saves", "checks", "identify"].includes(u)) this.inspireOn.add(u as InspireUse);
      this.identifyCooldown = Math.max(0, tt.identifyCooldown ?? 0);
      this.autoResummon = tt.autoResummon ?? true;
      for (const x of tt.lootBag ?? []) if (this.def(x.id) && x.n > 0) this.lootBag.set(x.id, Math.floor(x.n));
      this.lootBagGold = Math.max(0, tt.lootBagGold ?? 0);
      this.killStreak = Math.max(0, Math.floor(tt.killStreak ?? 0));
      this.bankEvery = Math.max(0, Math.floor(tt.bankEvery ?? 50));
      this.lootLostTotal = Math.max(0, tt.lootLost ?? 0);
      this.retreatWhenOutOfFood = tt.retreatNoFood ?? true;
      this.classId = Classes.some(c => c.id === tt.classId) ? tt.classId! : "";
      this.ancestryId = Ancestries.some(a => a.id === tt.ancestryId) ? tt.ancestryId! : "";
      this.supportSpells.length = 0;
      for (const id of tt.supportSpells ?? []) if (this.content.spells.get(id)?.support) this.supportSpells.push(id);
      this.maneuvers.length = 0;
      for (const id of tt.maneuvers ?? ["precision"]) if (Maneuvers.some(m => m.id === id)) this.maneuvers.push(id);
      this.reactionId = tt.reactionId ?? "auto";
      this.recalcHouse(false);
      Object.assign(this.counters, { defeats: 0, lootBanks: 0, summons: 0, marketDeals: 0, encounters: 0 }, tt.counters ?? {});
      this.autoRevive = tt.autoRevive ?? true;
      const fam = tt.familiar;
      const famDef = this.familiarDef(fam?.id);
      if (fam && famDef) this.familiar = { id: fam.id, left: Math.max(0, fam.left), hp: clamp(fam.hp, 0, familiarMaxHp(famDef)), timer: famDef.every ?? 3, down: false };
      for (const x of tt.market ?? []) if (Markets.some(m => x.k.startsWith(m.regionId + ":"))) this.marketStock.set(x.k, Math.max(0, x.v));
      // Companions were replaced by Summoning: refund their hire cost and give their packs back.
      for (const c of tt.companions ?? []) {
        this.gold += LegacyCompanionRefund[c.id] ?? 0;
        for (const [id, n] of Object.entries(c.pack ?? {})) if (this.def(id) && n > 0) this.bank.addUpTo(id, Math.floor(n));
      }
      if (tt.companions?.length) this.say("Companions have left Emberfall: their hire costs are refunded and their packs are in your bank. Try Summoning instead.");
      for (const r of tt.reputation ?? []) if (Factions.some(f => f.id === r.id)) this.reputation.set(r.id, Math.max(0, r.v));
      for (const id of tt.collected ?? []) if (this.def(id)) this.collected.add(id);
    }
    // Saves from before attunement: whatever magic you were wearing starts attuned.
    else for (const d of this.equipment.worn()) if (this.isMagicItem(d) && this.attuned.size < this.attunementSlots) this.attuned.add(d.id);
    // Anything unique you already own counts for the collection log.
    for (let i = 0; i < this.bank.usedSlots; i++) this.noteCollected(this.bank.get(i).itemId);
    for (const d of this.equipment.worn()) this.noteCollected(d.id);
    this.prayerPoints = clamp(save.prayerPoints ?? this.maxPrayer, 0, this.maxPrayer);
    this.bonfireLeft = Math.max(0, save.bonfireLeft ?? 0);
    if (version < 10) {
      // The farm was laid out differently: give back anything that was growing.
      for (const ps of save.patches ?? []) if (ps && this.seedDef(ps.seedId)) this.bank.addUpTo(ps.seedId!, 1);
      for (const p of this.patches) Object.assign(p, { seedId: null, growLeft: 0, auto: true });
    } else {
      this.patches.forEach((p, i) => {
        const ps = save.patches?.[i];
        const seed = ps ? this.seedDef(ps.seedId) : null;
        p.seedId = seed && seed.type === p.type ? seed.id : null;
        p.growLeft = p.seedId ? Math.max(0, ps!.growLeft ?? 0) : 0;
        p.auto = ps ? ps.auto !== false : true;
      });
    }
    this.recalcBoosts();
    this.actionCounts.fill(0);
    (save.actionCounts ?? []).slice(0, SkillCount).forEach((n, i) => (this.actionCounts[i] = Math.max(0, n || 0)));
    this.harvests = Math.max(0, save.harvests ?? 0);
    this.claimedChallenges.clear();
    for (const id of save.challenges ?? []) if (this.content.challenges.some(c => c.id === id)) this.claimedChallenges.add(id);
    this.pools.clear();
    for (const p of save.pools ?? []) if (p && typeof p.key === "string") this.pools.set(p.key, Math.max(0, p.left || 0));
    this.combatTarget = this.content.monsters.get(save.combatMonsterId);
    this.huntTarget = this.combatTarget;
    if (this.combatTarget && !this.isUnlocked(this.combatTarget)) this.combatTarget = null;

    // Travel. Saves from before regions start wherever their current activity or fight is.
    this.travelTarget = null;
    this.travelLeft = this.travelTotal = 0;
    this.afterTravel = null;
    this.region = this.content.regions.get(save.region) ?? this.content.regions.start;
    if (version < 7) {
      const here = this.combatTarget ? this.monsterRegion(this.combatTarget)
        : this.currentActivity ? this.regionsFor(this.currentActivity)[0] ?? null : null;
      if (here && !this.regionProblem(here)) this.region = here;
    }
    const to = this.content.regions.get(save.travelTo);
    if (to && to !== this.region && (save.travelLeft ?? 0) > 0) {
      this.travelTarget = to;
      this.travelTotal = this.content.regions.travelSeconds(this.region, to);
      this.travelLeft = Math.min(save.travelLeft!, this.travelTotal);
    }
    const guild = this.content.guilds.find(g => g.id === save.guild) ?? null;
    this.guild = guild && !this.travelTarget && guild.regionId === this.region.id && !this.guildProblem(guild) ? guild : null;
    if (this.combatTarget && this.regionFightProblem(this.combatTarget)) this.combatTarget = null;
    if (this.currentActivity && !this.availableHere(this.currentActivity)) this.currentActivity = null;
    if (this.combatTarget) {
      this.currentActivity = null;
      this.spawnMonster();
      this.playerTimer = this.playerAttackSeconds;
    }

    if (version < 8 && this.character.creationComplete)
      this.loadNotice = "The backpack is gone"
        + (carried > 0 ? `: ${carried} kind${carried > 1 ? "s" : ""} of item moved to your bank` : "")
        + ". Gathering now fills each skill's storage box; when a box is full, gathering pauses until you bank it. "
        + "Everything else (loot, crafting, quest rewards) goes straight to the bank, and you wear gear and eat food from there.";
    if (version < 7 && this.character.creationComplete)
      this.loadNotice = (this.loadNotice ? this.loadNotice + " " : "") + "The skill tree and prestige are gone. In their place you choose D&D feats: one at creation, one every 5 character levels and one per boss quest. "
        + `You have ${this.featPicksLeft} to choose on the Feats tab. Monsters and gathering spots now belong to regions: use the Travel tab to move between them.`;

    if (version < 6 && version >= 4)
      this.loadNotice = (this.loadNotice ? this.loadNotice + " " : "")
        + "Melee is now Attack + Strength, and the new Vitality skill holds your hit points. Your Melee XP went to both, and Vitality took over from Defense's HP."
        + " Pick a training stance on the Combat tab.";

    const beltEmpty = Toolbelt.Types.every(t => !this.toolbelt.get(t));
    if (version < 3 || beltEmpty) this.moveCarriedToolsToToolbelt();

    if (newAbilities) {
      this.loadNotice = this.character.creationComplete
        ? `New abilities (Perception, Luck, Agility, Endurance) were added. You received ${CharacterSheet.LegacyMigrationPoints} ability points to spend on the Character tab.`
        : `New abilities (Perception, Luck, Agility, Endurance) were added, and you have new points to spend. Your character sheet is open again: spend the extra points and confirm.`;
      if (!this.character.creationComplete) this.currentActivity = null;
    }
    this.touch();
  }

  /** Older saves carried tools in the backpack or bank. Put the best of each type on the toolbelt. */
  private moveCarriedToolsToToolbelt(): void {
    for (const type of Toolbelt.Types) {
      if (this.toolbelt.get(type)) continue;
      let best: ItemDef | null = null;
      for (const def of this.content.items.all) {
        if (def.tool !== type || this.bank.count(def.id) === 0) continue;
        if (!best || def.toolTier > best.toolTier) best = def;
      }
      if (!best) continue;
      this.bank.remove(best.id, 1);
      this.toolbelt.set(type, best.id);
    }
  }
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h >= 1) return `${h}h ${m}m`;
  if (m >= 1) return `${m}m ${s}s`;
  return `${s}s`;
}
