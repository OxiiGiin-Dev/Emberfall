// Abilities, the XP curve, skills, items and activities: the building blocks everything else uses.

// ---------------------------------------------------------------------------- random numbers

/** Small seeded PRNG (mulberry32) so tests and simulations are repeatable. */
export class Rng {
  private state: number;

  constructor(seed = Date.now()) {
    this.state = seed >>> 0;
  }

  /** 0 <= x < 1 */
  nextDouble(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Integer in [min, max) like C#'s Random.Next(min, max). */
  next(min: number, max: number): number {
    if (max <= min) return min;
    return min + Math.floor(this.nextDouble() * (max - min));
  }
}

// ---------------------------------------------------------------------------- abilities

/** The ten ability scores. Values are save indices. */
export enum Ability {
  Strength = 0,
  Dexterity = 1,
  Constitution = 2,
  Intelligence = 3,
  Wisdom = 4,
  Charisma = 5,
  Perception = 6,
  Luck = 7,
  Agility = 8,
  Endurance = 9,
}

export const AbilityCount = 10;

/** Display order: body, mind, then fortune. */
export const AllAbilities: readonly Ability[] = [
  Ability.Strength, Ability.Dexterity, Ability.Agility, Ability.Constitution, Ability.Endurance,
  Ability.Intelligence, Ability.Wisdom, Ability.Perception, Ability.Charisma, Ability.Luck,
];

const abilityShort = ["STR", "DEX", "CON", "INT", "WIS", "CHA", "PER", "LCK", "AGI", "END"];
const abilityLong = ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma", "Perception", "Luck", "Agility", "Endurance"];

export const AbilityInfo = {
  shortName: (a: Ability) => abilityShort[a] ?? "?",
  name: (a: Ability) => abilityLong[a] ?? "?",

  /** Combat effect, per +1 modifier. */
  combatEffect(a: Ability): string {
    switch (a) {
      case Ability.Strength: return "+1 melee attack and damage";
      case Ability.Dexterity: return "+1 archery attack and damage, +1 AC (max +3)";
      case Ability.Constitution: return "+10 hit points, +1% damage reduction";
      case Ability.Intelligence: return "+1 spell attack, damage and save DC, +10 mana";
      case Ability.Wisdom: return "+0.25 mana per second";
      case Ability.Charisma: return "-";
      case Ability.Perception: return "+1 critical range (19-20, 18-20...)";
      case Ability.Luck: return "+10% critical damage, +10% drop chance";
      case Ability.Agility: return "+3% attack speed, +2% dodge";
      case Ability.Endurance: return "+5 hit points";
    }
  },

  /** Idle/skilling effect, per +1 modifier. */
  idleEffect(a: Ability): string {
    switch (a) {
      case Ability.Strength: return "+4% Mining and Construction speed";
      case Ability.Dexterity: return "+4% Fletching and Thieving speed";
      case Ability.Constitution: return "+4% Woodcutting and Firemaking speed";
      case Ability.Intelligence: return "+4% Smithing and Sigilcraft speed";
      case Ability.Wisdom: return "+3% XP on all skills, +4% Cooking and Herblore speed";
      case Ability.Charisma: return "+4% Crafting and Prayer speed, +2% sell prices, -3% wages, +3% worker speed";
      case Ability.Perception: return "+4% Fishing and Hunter speed, +15% rare-find chance";
      case Ability.Luck: return "+4% Farming growth, +2% double yield, +2% save materials, -3% failure chance";
      case Ability.Agility: return "+1.5% speed on every skill";
      case Ability.Endurance: return "+4% Agility speed, +30 min offline-progress cap";
    }
  },

  /** Standard D&D modifier: floor((score - 10) / 2). */
  modifier: (score: number) => Math.floor((score - 10) / 2),
  formatModifier: (mod: number) => (mod >= 0 ? "+" + mod : String(mod)),
};

// ---------------------------------------------------------------------------- XP curve

export const MaxLevel = 99;

const xpForLevelTable: number[] = (() => {
  const table = new Array<number>(MaxLevel + 2).fill(0);
  let points = 0;
  for (let level = 1; level <= MaxLevel; level++) {
    points += Math.floor(level + 300 * Math.pow(2, level / 7));
    table[level + 1] = Math.floor(points / 4);
  }
  return table;
})();

/** RuneScape-style experience curve. Level 2 needs 83 XP, level 99 needs 13,034,431. */
export const XpTable = {
  xpForLevel(level: number): number {
    if (level <= 1) return 0;
    if (level > MaxLevel) level = MaxLevel;
    return xpForLevelTable[level];
  },
  levelForXp(xp: number): number {
    let level = 1;
    while (level < MaxLevel && xp >= xpForLevelTable[level + 1]) level++;
    return level;
  },
  /** Progress (0..1) from the current level to the next one. */
  progressToNext(xp: number): number {
    const level = XpTable.levelForXp(xp);
    if (level >= MaxLevel) return 1;
    const start = xpForLevelTable[level];
    const end = xpForLevelTable[level + 1];
    return Math.max(0, Math.min(1, (xp - start) / (end - start)));
  },
};

// ---------------------------------------------------------------------------- skills

/** Values are save indices (Attack was "Melee" before save version 6). */
export enum SkillId {
  Mining = 0,
  Woodcutting = 1,
  Fishing = 2,
  Smithing = 3,
  Fletching = 4,
  Cooking = 5,
  Crafting = 6,
  Attack = 7,
  Archery = 8,
  Magic = 9,
  Defense = 10,
  Strength = 11,
  Vitality = 12,
  Thieving = 13,
  Agility = 14,
  Hunter = 15,
  Farming = 16,
  Herblore = 17,
  Firemaking = 18,
  Sigilcraft = 19,
  Prayer = 20,
  Construction = 21,
  Slayer = 22,
  Summoning = 23,
}

export enum SkillCategory {
  Gathering,
  Production,
  Combat,
  Support,
}

export const SkillCount = 24;

export const AllSkills: readonly SkillId[] = [
  SkillId.Attack, SkillId.Strength, SkillId.Defense, SkillId.Archery, SkillId.Magic, SkillId.Vitality,
  SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing, SkillId.Hunter, SkillId.Farming,
  SkillId.Smithing, SkillId.Fletching, SkillId.Cooking, SkillId.Crafting, SkillId.Herblore, SkillId.Firemaking, SkillId.Sigilcraft, SkillId.Construction,
  SkillId.Thieving, SkillId.Agility, SkillId.Prayer, SkillId.Slayer, SkillId.Summoning,
];

export const SkillInfo = {
  name: (s: SkillId) => SkillId[s],

  category(s: SkillId): SkillCategory {
    switch (s) {
      case SkillId.Mining:
      case SkillId.Woodcutting:
      case SkillId.Fishing:
      case SkillId.Hunter:
      case SkillId.Farming:
        return SkillCategory.Gathering;
      case SkillId.Thieving:
      case SkillId.Agility:
      case SkillId.Prayer:
      case SkillId.Slayer:
        return SkillCategory.Support;
      case SkillId.Attack:
      case SkillId.Strength:
      case SkillId.Archery:
      case SkillId.Magic:
      case SkillId.Defense:
      case SkillId.Vitality:
        return SkillCategory.Combat;
      default:
        return SkillCategory.Production;
    }
  },

  /** The ability whose modifier speeds this skill up (+4% per modifier). */
  governingAbility(s: SkillId): Ability {
    switch (s) {
      case SkillId.Mining: return Ability.Strength;
      case SkillId.Woodcutting: return Ability.Constitution;
      case SkillId.Fishing: return Ability.Perception;
      case SkillId.Smithing: return Ability.Intelligence;
      case SkillId.Fletching: return Ability.Dexterity;
      case SkillId.Cooking: return Ability.Wisdom;
      case SkillId.Crafting: return Ability.Charisma;
      case SkillId.Attack: return Ability.Strength;
      case SkillId.Strength: return Ability.Strength;
      case SkillId.Vitality: return Ability.Constitution;
      case SkillId.Archery: return Ability.Dexterity;
      case SkillId.Magic: return Ability.Intelligence;
      case SkillId.Defense: return Ability.Endurance;
      case SkillId.Thieving: return Ability.Dexterity;
      case SkillId.Agility: return Ability.Endurance;
      case SkillId.Hunter: return Ability.Perception;
      case SkillId.Farming: return Ability.Luck;
      case SkillId.Herblore: return Ability.Wisdom;
      case SkillId.Firemaking: return Ability.Constitution;
      case SkillId.Sigilcraft: return Ability.Intelligence;
      case SkillId.Prayer: return Ability.Charisma;
      case SkillId.Construction: return Ability.Strength;
      case SkillId.Slayer: return Ability.Perception;
      case SkillId.Summoning: return Ability.Charisma;
    }
  },

  description(s: SkillId): string {
    switch (s) {
      case SkillId.Mining: return "Mine ore, coal, clay, sigilstone and gem rocks. Better pickaxes open richer rocks, and you'll sometimes find uncut gems.";
      case SkillId.Woodcutting: return "Chop logs for fletching, firemaking and building, and pull flax for linen. Better hatchets fell tougher trees.";
      case SkillId.Fishing: return "Catch fish to cook. Better gear reaches deeper water.";
      case SkillId.Smithing: return "Smelt ingots and forge tools, weapons and armour.";
      case SkillId.Fletching: return "Carve logs into bows, arrow shafts and fishing rods, and fletch arrows.";
      case SkillId.Cooking: return "Cook fish, game and farm produce into food. Low-level cooks burn a lot.";
      case SkillId.Crafting: return "Cut gems, set jewellery, carve staffs, shape vials, spin linen, sew robes and stitch leather.";
      case SkillId.Thieving: return "Pick pockets and rob stalls and chests for gold and loot. Get caught and you're stunned and hurt.";
      case SkillId.Agility: return "Run obstacle courses in each region. Every Agility level makes all your skilling a little faster.";
      case SkillId.Hunter: return "Snare, net and track creatures for meat, hides and potion ingredients. Catches fill your trapper's sack.";
      case SkillId.Farming: return "Plant seeds in your farm patches (Farm tab). They grow in real time, even offline. Disease ruins crops less as you level.";
      case SkillId.Herblore: return "Brew potions from herbs, vials and hunter ingredients: combat tonics, skilling brews, healing and prayer restores.";
      case SkillId.Firemaking: return "Burn logs. Each fire also warms you: +3% XP for 10 minutes.";
      case SkillId.Sigilcraft: return "Inscribe sigilstone into spell sigils (every spell uses one per cast), weave sigil mantles, and imbue jewellery at the altar.";
      case SkillId.Summoning: return "Infuse pouches from charms (dropped by monsters), spirit shards (sold at markets) and an ingredient, then summon familiars that fight beside you or help with a skill (Summoning tab).";
      case SkillId.Slayer: return "Take monster tasks from a slayer master and earn Slayer XP for every kill on task, plus points for each finished task to spend on rewards (Slayer tab).";
      case SkillId.Construction: return "Saw planks, cut stone and assemble frames, walls and fittings, then use them to turn a rundown shack into a home. Every room you furnish gives a permanent bonus (House tab).";
      case SkillId.Prayer: return "Bury or offer the bones monsters drop. Prayer unlocks blessings for combat and skilling, and more blessing slots every 20 levels.";
      case SkillId.Attack: return "Melee accuracy. Raises your melee proficiency (attack rolls) and lets you wield better swords.";
      case SkillId.Strength: return "Melee power. Raises your melee damage.";
      case SkillId.Vitality: return "Your hit points: +5 maximum HP per level. Always gets 25% of the XP from every fight.";
      case SkillId.Archery: return "Fight with bows and arrows. Raises your archery proficiency and damage.";
      case SkillId.Magic: return "Cast spells with a staff. Unlocks stronger spells and a bigger mana pool.";
      case SkillId.Defense: return "Raises your Armor Class and saving throws. Every armour type needs it.";
    }
  },
};

/** XP in every skill. */
export class SkillSet {
  private readonly xp = new Array<number>(SkillCount).fill(0);

  getXp(s: SkillId): number {
    return this.xp[s];
  }

  level(s: SkillId): number {
    return XpTable.levelForXp(this.xp[s]);
  }

  progress(s: SkillId): number {
    return XpTable.progressToNext(this.xp[s]);
  }

  get totalLevel(): number {
    let total = 0;
    for (let i = 0; i < SkillCount; i++) total += XpTable.levelForXp(this.xp[i]);
    return total;
  }

  /** Adds XP and returns how many levels were gained. */
  addXp(s: SkillId, amount: number): number {
    if (!(amount > 0)) return 0;
    const before = this.level(s);
    this.xp[s] += amount;
    return this.level(s) - before;
  }

  reset(): void {
    this.xp.fill(0);
  }

  write(): number[] {
    return [...this.xp];
  }

  read(saved: number[] | undefined): void {
    this.reset();
    if (!saved) return;
    const n = Math.min(saved.length, SkillCount);
    for (let i = 0; i < n; i++) this.xp[i] = Math.max(0, Number(saved[i]) || 0);
  }
}

// ---------------------------------------------------------------------------- items

export enum ItemType {
  Resource,
  Material,
  Tool,
  Weapon,
  Armour,
  Food,
  Potion,
  Seed,
}

export enum EquipSlot {
  None = 0,
  Head = 1,
  Neck = 2,
  Body = 3,
  Legs = 4,
  Hands = 5,
  Feet = 6,
  MainHand = 7,
  OffHand = 8,
  Ring = 9,
  Cape = 10,
  Ammo = 11,
  Pocket = 12,
}

export const EquipSlotCount = 13;

export const AllEquipSlots: readonly EquipSlot[] = [
  EquipSlot.Head, EquipSlot.Cape, EquipSlot.Neck, EquipSlot.Ammo, EquipSlot.MainHand, EquipSlot.Body,
  EquipSlot.OffHand, EquipSlot.Legs, EquipSlot.Hands, EquipSlot.Feet, EquipSlot.Ring, EquipSlot.Pocket,
];

export function slotLabel(s: EquipSlot): string {
  switch (s) {
    case EquipSlot.MainHand: return "Weapon";
    case EquipSlot.OffHand: return "Off-hand";
    default: return EquipSlot[s];
  }
}

/**
 * D&D armour categories. Light (robes) keeps your full DEX bonus to AC; medium (leathers) caps it at +2;
 * heavy (metal) gives none, and each heavy piece costs -1 to spell attacks and save DC.
 */
export enum ArmourWeight {
  None = 0,
  Light = 1,
  Medium = 2,
  Heavy = 3,
}

export enum ToolType {
  None,
  Pickaxe,
  Hatchet,
  FishingGear,
}

export const AllToolTypes: readonly ToolType[] = [ToolType.Pickaxe, ToolType.Hatchet, ToolType.FishingGear];

export function toolName(t: ToolType): string {
  switch (t) {
    case ToolType.Pickaxe: return "pickaxe";
    case ToolType.Hatchet: return "hatchet";
    case ToolType.FishingGear: return "fishing gear";
    default: return "";
  }
}

export enum CombatStyle {
  None = 0,
  Melee = 1,
  Ranged = 2,
  Magic = 3,
}

/** Static definition of an item. */
export class ItemDef {
  id = "";
  name = "";
  /** Short text glyph shown in a slot. */
  icon = "";
  description = "";
  type = ItemType.Resource;
  /** 0 = untiered, then bronze, iron, cindersteel, moonsilver, starmetal, emberheart. */
  tier = 0;
  stackable = false;
  value = 0;

  slot = EquipSlot.None;
  attack = 0;
  defense = 0;
  /** Ability bonuses while worn, indexed by Ability. */
  abilityBonus: number[] | null = null;

  tool = ToolType.None;
  toolTier = 0;

  heals = 0;

  /** Two-handed weapons (like bows) also occupy the off-hand. */
  twoHanded = false;
  /** Counts toward archery power (bows, arrows, leathers). */
  ranged = false;

  /** Weapons: which combat style wielding this gives you. Robes: Magic (counts as spell power). */
  style = CombatStyle.None;
  diceCount = 0;
  diceSides = 0;
  attackSeconds = 2.4;

  weight = ArmourWeight.None;

  requiredCharacterLevel = 1;
  hasSkillRequirement = false;
  requiredSkill = SkillId.Mining;
  requiredSkillLevel = 1;
  /** Extra Defense level needed (robes and leathers). 0 = none. */
  requiredDefenseLevel = 0;

  /** Cape-slot items: chance that an arrow (Ranged) or sigil (Magic) isn't used up. */
  ammoSave = 0;
  ammoStyle = CombatStyle.None;
  /** Stat bonuses while worn (imbued jewellery). Stats are PassiveStat values. */
  mods: { stat: number; value: number }[] | null = null;
  /** Imbued jewellery: the plain piece it was made from, and the effect it rolled. */
  imbueOf = "";
  imbueEffect = "";

  constructor(init?: Partial<ItemDef>) {
    if (init) Object.assign(this, init);
  }

  get isEquippable(): boolean {
    return this.slot !== EquipSlot.None;
  }

  bonus(a: Ability): number {
    return this.abilityBonus ? (this.abilityBonus[a] ?? 0) : 0;
  }
}

/** A stack of items in a slot. Field names match the save format. */
export interface ItemStack {
  itemId: string;
  count: number;
}

export const EmptyStack: ItemStack = Object.freeze({ itemId: "", count: 0 }) as ItemStack;

export function stack(itemId: string, count: number): ItemStack {
  return { itemId, count };
}

export function isEmpty(s: ItemStack | null | undefined): boolean {
  return !s || !s.itemId || s.count <= 0;
}

export interface ItemAmount {
  itemId: string;
  count: number;
}

export class ItemDatabase {
  private readonly byId = new Map<string, ItemDef>();
  readonly all: ItemDef[] = [];

  add(def: ItemDef): ItemDef {
    if (this.byId.has(def.id)) throw new Error("Duplicate item id " + def.id);
    this.byId.set(def.id, def);
    this.all.push(def);
    return def;
  }

  get(id: string | null | undefined): ItemDef | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }

  contains(id: string | null | undefined): boolean {
    return !!id && this.byId.has(id);
  }
}

// ---------------------------------------------------------------------------- activities

/** A repeatable idle action: mining a rock, smelting a bar, forging a sword. */
/** What a failed attempt costs. */
export enum FailKind {
  None,
  /** Gathering: the time is spent and nothing is gained. */
  Miss,
  /** Production: the inputs are ruined (burnt, cracked) and no XP is gained. */
  Ruin,
  /** Firemaking: the fire won't catch; nothing is used up. */
  Fizzle,
  /** Thieving: you're stunned for a few seconds and take damage. */
  Caught,
  /** Agility: you fall, take damage and gain no XP. */
  Fall,
}

export interface ChanceOutput {
  itemId: string;
  min: number;
  max: number;
  chance: number;
}

export class ActivityDef {
  id = "";
  name = "";
  skill = SkillId.Mining;
  level = 1;
  seconds = 3;
  xp = 0;
  tool = ToolType.None;
  toolTier = 0;
  inputs: ItemAmount[] = [];
  outputs: ItemAmount[] = [];
  /** Gold earned each time (Thieving). */
  gold: [number, number] | null = null;
  /** Extra items that sometimes come with a success. */
  extras: ChanceOutput[] = [];
  /** Chance to fail at the level requirement; it falls to 0 over failSpan levels. */
  failBase = 0;
  failSpan = 30;
  failKind = FailKind.None;
  /** Most damage a Caught or Fall failure deals. */
  failDamage = 0;
  /** Which tab it's listed under on the Skills page (e.g. "Bronze equipment"). Empty: no tabs. */
  group = "";

  constructor(init?: Partial<ActivityDef>) {
    if (init) Object.assign(this, init);
  }

  get isGathering(): boolean {
    return SkillInfo.category(this.skill) === SkillCategory.Gathering;
  }
}

export class ActivityDatabase {
  private readonly byId = new Map<string, ActivityDef>();
  readonly all: ActivityDef[] = [];

  add(def: ActivityDef): ActivityDef {
    if (this.byId.has(def.id)) throw new Error("Duplicate activity id " + def.id);
    this.byId.set(def.id, def);
    this.all.push(def);
    return def;
  }

  get(id: string | null | undefined): ActivityDef | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }

  forSkill(skill: SkillId): ActivityDef[] {
    return this.all.filter(a => a.skill === skill).sort((x, y) => x.level - y.level);
  }
}
