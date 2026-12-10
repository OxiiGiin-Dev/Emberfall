import { Ability, AbilityCount, AbilityInfo, CombatStyle } from "./basics";
import type { SaveData } from "./save";

/**
 * What a passive node can change. The first ten match Ability one to one (flat ability score).
 * Percentages are fractions (0.04 = 4%). Keystones are flags (value 1).
 */
export enum PassiveStat {
  Strength = 0, Dexterity = 1, Constitution = 2, Intelligence = 3, Wisdom = 4,
  Charisma = 5, Perception = 6, Luck = 7, Agility = 8, Endurance = 9,

  // combat
  MaxHpPct, ArmorClass, SavingThrows, Evasion, DamageReduction, HpRegenPct,
  MeleeDamage, ArcheryDamage, SpellDamage, AccuracyAll, AttackSpeed, CritDamage, SpellDC,
  ManaPct, ManaRegen, DamagePct, HealOnKill, CombatXpPct,

  // skilling and economy
  GatherSpeed, ProductionSpeed, XpPct, YieldChance, SaveMaterials, RareFind, ContainerCapacity,
  WorkerSpeed, WageReduction, SellPrice, OfflineHours, DropChance, GoldFind,

  // keystones
  KsUnwavering, KsGracefulPlate, KsGlassCannon, KsArcaneOverflow, KsVampiric,
  KsPatientGatherer, KsMasterArtisan, KsIronPurse,
}

export const PassiveStatCount = PassiveStat.KsIronPurse + 1;

export const PassiveStats = {
  isKeystone: (s: PassiveStat) => s >= PassiveStat.KsUnwavering,

  /** One-line description of a modifier, e.g. "+4% gathering speed". */
  describe(s: PassiveStat, v: number): string {
    const signed = (x: number) => (x >= 0 ? "+" : "") + Number(x.toFixed(1));
    const pct = (x: number) => (x >= 0 ? "+" : "") + Math.round(x * 100) + "%";
    if (s < AbilityCount) return signed(v) + " " + AbilityInfo.shortName(s as number as Ability);
    switch (s) {
      case PassiveStat.MaxHpPct: return pct(v) + " maximum HP";
      case PassiveStat.ArmorClass: return signed(v) + " Armor Class";
      case PassiveStat.SavingThrows: return signed(v) + " to saving throws";
      case PassiveStat.Evasion: return pct(v) + " dodge chance";
      case PassiveStat.DamageReduction: return pct(v) + " damage reduction";
      case PassiveStat.HpRegenPct: return pct(v) + " HP regeneration";
      case PassiveStat.MeleeDamage: return signed(v) + " melee damage";
      case PassiveStat.ArcheryDamage: return signed(v) + " archery damage";
      case PassiveStat.SpellDamage: return signed(v) + " spell damage";
      case PassiveStat.AccuracyAll: return signed(v) + " to attack rolls";
      case PassiveStat.AttackSpeed: return pct(v) + " attack speed";
      case PassiveStat.CritDamage: return pct(v) + " critical damage";
      case PassiveStat.SpellDC: return signed(v) + " spell save DC";
      case PassiveStat.ManaPct: return pct(v) + " maximum mana";
      case PassiveStat.ManaRegen: return "+" + Number(v.toFixed(2)) + " mana per second";
      case PassiveStat.DamagePct: return pct(v) + " damage";
      case PassiveStat.HealOnKill: return pct(v) + " of max HP healed per kill";
      case PassiveStat.CombatXpPct: return pct(v) + " combat XP";
      case PassiveStat.GatherSpeed: return pct(v) + " gathering speed";
      case PassiveStat.ProductionSpeed: return pct(v) + " production speed";
      case PassiveStat.XpPct: return pct(v) + " skill XP";
      case PassiveStat.YieldChance: return pct(v) + " chance of double gathering yield";
      case PassiveStat.SaveMaterials: return pct(v) + " chance production uses no materials";
      case PassiveStat.RareFind: return pct(v) + " rare find and gem chance";
      case PassiveStat.ContainerCapacity: return pct(v) + " storage container capacity";
      case PassiveStat.WorkerSpeed: return pct(v) + " worker speed";
      case PassiveStat.WageReduction: return pct(v) + " lower worker wages";
      case PassiveStat.SellPrice: return pct(v) + " sell prices";
      case PassiveStat.OfflineHours: return "+" + Number(v.toFixed(1)) + " hour offline progress";
      case PassiveStat.DropChance: return pct(v) + " monster drop chance";
      case PassiveStat.GoldFind: return pct(v) + " gold from monsters";
      case PassiveStat.KsUnwavering: return "Immune to stuns. You can no longer dodge.";
      case PassiveStat.KsGracefulPlate: return "Armour never limits your DEX bonus to AC, and heavy armour no longer hinders spells. -15% maximum mana.";
      case PassiveStat.KsGlassCannon: return "+40% damage. -25% maximum HP.";
      case PassiveStat.KsArcaneOverflow: return "Double maximum mana. HP regeneration is halved.";
      case PassiveStat.KsVampiric: return "Heal for 8% of the damage you deal. No natural HP regeneration.";
      case PassiveStat.KsPatientGatherer: return "+25% chance of double gathering yield. -20% gathering speed.";
      case PassiveStat.KsMasterArtisan: return "+25% chance production uses no materials. -15% production speed.";
      case PassiveStat.KsIronPurse: return "Workers cost no wages, but work 35% slower.";
      default: return PassiveStat[s] + " " + v;
    }
  },
};

export enum PassiveNodeKind {
  Start,
  Small,
  Notable,
  /** Unlocks an active skill. */
  Skill,
  /** A build-defining trade-off. */
  Keystone,
}

export interface PassiveMod {
  stat: PassiveStat;
  value: number;
}

export class PassiveNode {
  id = "";
  name = "";
  kind = PassiveNodeKind.Small;
  /** Position in tree units (the start is at 0,0; north is negative y). */
  x = 0;
  y = 0;
  branch = "";
  readonly mods: PassiveMod[] = [];
  /** Skill nodes: the active skill they unlock. */
  activeSkillId: string | null = null;
  readonly links: string[] = [];

  get cost(): number {
    switch (this.kind) {
      case PassiveNodeKind.Start: return 0;
      case PassiveNodeKind.Notable: return 3;
      case PassiveNodeKind.Skill: return 4;
      case PassiveNodeKind.Keystone: return 6;
      default: return 1;
    }
  }
}

/** The shape of the tree: nodes and links. */
export class PassiveTreeDef {
  static readonly StartId = "start";
  private readonly byId = new Map<string, PassiveNode>();
  readonly all: PassiveNode[] = [];

  get(id: string | null | undefined): PassiveNode | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }

  add(n: PassiveNode): PassiveNode {
    if (this.byId.has(n.id)) throw new Error("Duplicate node " + n.id);
    this.byId.set(n.id, n);
    this.all.push(n);
    return n;
  }

  link(a: string, b: string): void {
    const na = this.get(a), nb = this.get(b);
    if (!na || !nb || a === b) return;
    if (!na.links.includes(b)) na.links.push(b);
    if (!nb.links.includes(a)) nb.links.push(a);
  }

  findSkillNode(skillId: string): PassiveNode | null {
    return this.all.find(n => n.activeSkillId === skillId) ?? null;
  }
}

/**
 * The player's allocated nodes and unspent points. Nodes must connect back to the start (Path of Exile style).
 * Lasts until prestige.
 */
export class PassiveTree {
  private readonly allocatedIds = new Set<string>();
  private readonly totals = new Array<number>(PassiveStatCount).fill(0);
  points = 0;

  constructor(readonly def: PassiveTreeDef) {
    this.reset(0);
  }

  get allocated(): Iterable<string> {
    return this.allocatedIds;
  }

  get allocatedCount(): number {
    return this.allocatedIds.size - 1;
  }

  isAllocated(id: string): boolean {
    return this.allocatedIds.has(id);
  }

  value(s: PassiveStat): number {
    return this.totals[s];
  }

  has(keystone: PassiveStat): boolean {
    return this.totals[keystone] > 0;
  }

  /** Points spent on allocated nodes. */
  get spentPoints(): number {
    let n = 0;
    for (const id of this.allocatedIds) n += this.def.get(id)?.cost ?? 0;
    return n;
  }

  isReachable(id: string): boolean {
    const node = this.def.get(id);
    return !!node && node.links.some(l => this.allocatedIds.has(l));
  }

  canAllocate(id: string): { ok: boolean; reason?: string } {
    const node = this.def.get(id);
    if (!node) return { ok: false, reason: "Unknown node." };
    if (this.allocatedIds.has(id)) return { ok: false, reason: "Already allocated." };
    if (!this.isReachable(id)) return { ok: false, reason: "Connect it to your tree first." };
    if (this.points < node.cost) return { ok: false, reason: `Needs ${node.cost} skill point${node.cost > 1 ? "s" : ""}.` };
    return { ok: true };
  }

  allocate(id: string): boolean {
    if (!this.canAllocate(id).ok) return false;
    this.points -= this.def.get(id)!.cost;
    this.allocatedIds.add(id);
    this.recalculate();
    return true;
  }

  /**
   * Shortest chain of unallocated nodes from your tree to id, ending with it (fewest points first).
   * Empty if it's already allocated or can't be reached.
   */
  pathTo(id: string): string[] {
    if (!this.def.get(id) || this.allocatedIds.has(id)) return [];
    const dist = new Map<string, number>();
    const prev = new Map<string, string>();
    const open: string[] = [];
    for (const a of this.allocatedIds) {
      dist.set(a, 0);
      open.push(a);
    }
    while (open.length > 0) {
      let best = 0;
      for (let i = 1; i < open.length; i++) if (dist.get(open[i])! < dist.get(open[best])!) best = i;
      const current = open.splice(best, 1)[0];
      if (current === id) break;
      for (const link of this.def.get(current)!.links) {
        if (this.allocatedIds.has(link)) continue;
        const d = dist.get(current)! + this.def.get(link)!.cost;
        const known = dist.get(link);
        if (known !== undefined && known <= d) continue;
        dist.set(link, d);
        prev.set(link, current);
        if (!open.includes(link)) open.push(link);
      }
    }
    if (!prev.has(id)) return [];
    const result: string[] = [];
    for (let n: string | undefined = id; n !== undefined && !this.allocatedIds.has(n); n = prev.get(n)) result.push(n);
    return result.reverse();
  }

  pathCost(path: string[]): number {
    return path.reduce((t, id) => t + (this.def.get(id)?.cost ?? 0), 0);
  }

  /** A node can be refunded if every other allocated node still connects to the start without it. */
  canRefund(id: string): boolean {
    if (id === PassiveTreeDef.StartId || !this.allocatedIds.has(id)) return false;
    const seen = new Set<string>([PassiveTreeDef.StartId]);
    const queue = [PassiveTreeDef.StartId];
    while (queue.length > 0) {
      const node = this.def.get(queue.shift()!)!;
      for (const link of node.links) {
        if (link === id || !this.allocatedIds.has(link) || seen.has(link)) continue;
        seen.add(link);
        queue.push(link);
      }
    }
    return seen.size === this.allocatedIds.size - 1;
  }

  refund(id: string): boolean {
    if (!this.canRefund(id)) return false;
    this.allocatedIds.delete(id);
    this.points += this.def.get(id)!.cost;
    this.recalculate();
    return true;
  }

  /** Takes every node back and returns its points. */
  refundAll(): number {
    const spent = this.spentPoints;
    this.points += spent;
    this.allocatedIds.clear();
    this.allocatedIds.add(PassiveTreeDef.StartId);
    this.recalculate();
    return spent;
  }

  addPoints(amount: number): void {
    if (amount > 0) this.points += amount;
  }

  reset(startingPoints: number): void {
    this.allocatedIds.clear();
    this.allocatedIds.add(PassiveTreeDef.StartId);
    this.points = Math.max(0, startingPoints);
    this.recalculate();
  }

  private recalculate(): void {
    this.totals.fill(0);
    for (const id of this.allocatedIds) {
      const node = this.def.get(id);
      if (!node) continue;
      for (const mod of node.mods) this.totals[mod.stat] += mod.value;
    }
  }

  writeTo(save: SaveData): void {
    save.skillPoints = this.points;
    save.passiveNodes = [...this.allocatedIds].filter(id => id !== PassiveTreeDef.StartId);
  }

  /** Loads allocations. Nodes that no longer exist or no longer connect are refunded. */
  readFrom(save: SaveData): void {
    this.reset(save.skillPoints || 0);
    if (!save.passiveNodes) return;
    const pending = [...save.passiveNodes];
    let progress = true;
    while (progress) {
      progress = false;
      for (let i = pending.length - 1; i >= 0; i--) {
        const node = this.def.get(pending[i]);
        if (!node || this.allocatedIds.has(node.id)) {
          pending.splice(i, 1);
          continue;
        }
        if (!this.isReachable(node.id)) continue;
        this.allocatedIds.add(node.id);
        pending.splice(i, 1);
        progress = true;
      }
    }
    // Anything left can't connect any more (the tree changed): give the points back.
    for (const id of save.passiveNodes) {
      const node = this.def.get(id);
      if (node && !this.allocatedIds.has(id)) this.points += node.cost;
    }
    this.recalculate();
  }
}

// ---------------------------------------------------------------------------- active skills

export enum ActiveSkillTrigger {
  /** Used whenever it's ready during a fight. */
  InCombat,
  /** Used when HP drops below 40% in a fight. */
  LowHealth,
  /** Used whenever it's ready while gathering. */
  Gathering,
  /** Used whenever it's ready while producing. */
  Production,
}

export interface ActiveSkillDef {
  id: string;
  name: string;
  description: string;
  cooldown: number;
  /** How long its effect lasts (0 for instant). */
  duration: number;
  /** Only usable with this combat style (None = any). */
  style: CombatStyle;
  trigger: ActiveSkillTrigger;
}

/** Activatable skills unlocked by Skill nodes on the passive tree. */
export const ActiveSkills = {
  PowerStrike: "power_strike",
  Volley: "volley",
  Shadowstep: "shadowstep",
  ManaShield: "mana_shield",
  HuntersMark: "hunters_mark",
  ArtisansFocus: "artisans_focus",
  BountifulHarvest: "bountiful_harvest",
  WarCry: "war_cry",
  SecondWind: "second_wind",

  get ids(): string[] {
    return ["power_strike", "volley", "shadowstep", "mana_shield", "hunters_mark", "artisans_focus", "bountiful_harvest", "war_cry", "second_wind"];
  },

  get(id: string): ActiveSkillDef | null {
    const s = (name: string, cooldown: number, description: string, extra: Partial<ActiveSkillDef> = {}): ActiveSkillDef =>
      ({ id, name, cooldown, description, duration: 0, style: CombatStyle.None, trigger: ActiveSkillTrigger.InCombat, ...extra });
    switch (id) {
      case "power_strike": return s("Power Strike", 10, "Your next melee attack gets +5 to hit and rolls its damage dice twice.", { style: CombatStyle.Melee });
      case "volley": return s("Volley", 14, "Loose three extra arrows at once, each with its own attack roll.", { style: CombatStyle.Ranged });
      case "shadowstep": return s("Shadowstep", 30, "+30% dodge chance for 8 seconds.", { duration: 8 });
      case "mana_shield": return s("Mana Shield", 30, "For 12 seconds, damage you take drains mana instead of HP while you have mana.", { duration: 12, style: CombatStyle.Magic });
      case "hunters_mark": return s("Hunter's Mark", 30, "Mark your target: it takes +20% damage from you for 15 seconds.", { duration: 15 });
      case "artisans_focus": return s("Artisan's Focus", 180, "+50% production speed for 30 seconds.", { duration: 30, trigger: ActiveSkillTrigger.Production });
      case "bountiful_harvest": return s("Bountiful Harvest", 180, "Every gathering action yields double for 30 seconds.", { duration: 30, trigger: ActiveSkillTrigger.Gathering });
      case "war_cry": return s("War Cry", 30, "For 12 seconds you get +2 to hit and the monster gets -2 to hit.", { duration: 12 });
      case "second_wind": return s("Second Wind", 60, "Heal 35% of your maximum HP. Used automatically below 40% HP.", { trigger: ActiveSkillTrigger.LowHealth });
      default: return null;
    }
  },
};

// ---------------------------------------------------------------------------- the tree's layout

interface Branch {
  key: string;
  name: string;
  angle: number;
  primary: Ability;
  secondary: Ability;
  /** Cycled through the spoke's small nodes. */
  smalls: PassiveMod[];
  notable1: string;
  notable1Mods: PassiveMod[];
  notable2: string;
  notable2Mods: PassiveMod[];
  keystone: string;
  keystoneStat: PassiveStat;
  skillId: string;
  sideSmall: PassiveMod;
}

const M = (stat: PassiveStat, value: number): PassiveMod => ({ stat, value });
const A = (a: Ability, value: number): PassiveMod => ({ stat: a as number as PassiveStat, value });

const Branches: readonly Branch[] = [
  {
    key: "warrior", name: "Warrior", angle: 0, primary: Ability.Strength, secondary: Ability.Constitution,
    smalls: [A(Ability.Strength, 1), M(PassiveStat.MeleeDamage, 1), M(PassiveStat.MaxHpPct, 0.03), M(PassiveStat.AccuracyAll, 1)],
    notable1: "Brute Force", notable1Mods: [A(Ability.Strength, 2), M(PassiveStat.MeleeDamage, 2)],
    notable2: "Bloodlust", notable2Mods: [M(PassiveStat.MeleeDamage, 3), M(PassiveStat.HealOnKill, 0.05)],
    keystone: "Vampiric Strikes", keystoneStat: PassiveStat.KsVampiric,
    skillId: ActiveSkills.PowerStrike, sideSmall: A(Ability.Strength, 1),
  },
  {
    key: "ranger", name: "Ranger", angle: 45, primary: Ability.Dexterity, secondary: Ability.Agility,
    smalls: [A(Ability.Dexterity, 1), M(PassiveStat.ArcheryDamage, 1), M(PassiveStat.AttackSpeed, 0.02), A(Ability.Agility, 1)],
    notable1: "Deadeye", notable1Mods: [A(Ability.Dexterity, 2), M(PassiveStat.AccuracyAll, 1)],
    notable2: "Fleet Foot", notable2Mods: [A(Ability.Agility, 2), M(PassiveStat.AttackSpeed, 0.05)],
    keystone: "Graceful Plate", keystoneStat: PassiveStat.KsGracefulPlate,
    skillId: ActiveSkills.Volley, sideSmall: M(PassiveStat.ArcheryDamage, 1),
  },
  {
    key: "mage", name: "Mage", angle: 90, primary: Ability.Intelligence, secondary: Ability.Wisdom,
    smalls: [A(Ability.Intelligence, 1), M(PassiveStat.ManaPct, 0.08), M(PassiveStat.SpellDamage, 1), M(PassiveStat.ManaRegen, 0.2)],
    notable1: "Arcane Mind", notable1Mods: [A(Ability.Intelligence, 2), M(PassiveStat.SpellDC, 1)],
    notable2: "Spellweaver", notable2Mods: [M(PassiveStat.SpellDamage, 3), M(PassiveStat.ManaPct, 0.15)],
    keystone: "Arcane Overflow", keystoneStat: PassiveStat.KsArcaneOverflow,
    skillId: ActiveSkills.ManaShield, sideSmall: A(Ability.Wisdom, 1),
  },
  {
    key: "rogue", name: "Rogue", angle: 135, primary: Ability.Perception, secondary: Ability.Luck,
    smalls: [A(Ability.Perception, 1), M(PassiveStat.CritDamage, 0.10), M(PassiveStat.DropChance, 0.05), M(PassiveStat.GoldFind, 0.10)],
    notable1: "Keen Eye", notable1Mods: [A(Ability.Perception, 2), M(PassiveStat.CritDamage, 0.15)],
    notable2: "Fortune's Favour", notable2Mods: [A(Ability.Luck, 2), M(PassiveStat.DropChance, 0.15), M(PassiveStat.GoldFind, 0.15)],
    keystone: "Glass Cannon", keystoneStat: PassiveStat.KsGlassCannon,
    skillId: ActiveSkills.HuntersMark, sideSmall: A(Ability.Luck, 1),
  },
  {
    key: "artisan", name: "Artisan", angle: 180, primary: Ability.Wisdom, secondary: Ability.Intelligence,
    smalls: [M(PassiveStat.ProductionSpeed, 0.04), M(PassiveStat.SaveMaterials, 0.03), M(PassiveStat.XpPct, 0.04)],
    notable1: "Master's Touch", notable1Mods: [M(PassiveStat.ProductionSpeed, 0.08), M(PassiveStat.SaveMaterials, 0.05)],
    notable2: "Workshop Lore", notable2Mods: [M(PassiveStat.XpPct, 0.10), M(PassiveStat.ProductionSpeed, 0.05)],
    keystone: "Master Artisan", keystoneStat: PassiveStat.KsMasterArtisan,
    skillId: ActiveSkills.ArtisansFocus, sideSmall: M(PassiveStat.ProductionSpeed, 0.04),
  },
  {
    key: "gatherer", name: "Gatherer", angle: 225, primary: Ability.Endurance, secondary: Ability.Perception,
    smalls: [M(PassiveStat.GatherSpeed, 0.04), M(PassiveStat.YieldChance, 0.02), M(PassiveStat.RareFind, 0.20), M(PassiveStat.ContainerCapacity, 0.15)],
    notable1: "Prospector", notable1Mods: [M(PassiveStat.GatherSpeed, 0.08), M(PassiveStat.YieldChance, 0.03)],
    notable2: "Packrat", notable2Mods: [M(PassiveStat.ContainerCapacity, 0.40), M(PassiveStat.YieldChance, 0.03)],
    keystone: "Patient Gatherer", keystoneStat: PassiveStat.KsPatientGatherer,
    skillId: ActiveSkills.BountifulHarvest, sideSmall: M(PassiveStat.GatherSpeed, 0.04),
  },
  {
    key: "merchant", name: "Merchant", angle: 270, primary: Ability.Charisma, secondary: Ability.Luck,
    smalls: [A(Ability.Charisma, 1), M(PassiveStat.SellPrice, 0.04), M(PassiveStat.WorkerSpeed, 0.08), M(PassiveStat.WageReduction, 0.05)],
    notable1: "Silver Tongue", notable1Mods: [A(Ability.Charisma, 2), M(PassiveStat.SellPrice, 0.08)],
    notable2: "Foreman", notable2Mods: [M(PassiveStat.WorkerSpeed, 0.20), M(PassiveStat.OfflineHours, 1)],
    keystone: "Iron Purse", keystoneStat: PassiveStat.KsIronPurse,
    skillId: ActiveSkills.WarCry, sideSmall: A(Ability.Charisma, 1),
  },
  {
    key: "guardian", name: "Guardian", angle: 315, primary: Ability.Constitution, secondary: Ability.Endurance,
    smalls: [A(Ability.Constitution, 1), M(PassiveStat.DamageReduction, 0.01), A(Ability.Endurance, 1), M(PassiveStat.HpRegenPct, 0.10)],
    notable1: "Thick Skin", notable1Mods: [M(PassiveStat.ArmorClass, 1), M(PassiveStat.MaxHpPct, 0.05)],
    notable2: "Bulwark", notable2Mods: [M(PassiveStat.ArmorClass, 1), M(PassiveStat.DamageReduction, 0.02), M(PassiveStat.SavingThrows, 1)],
    keystone: "Unwavering Stance", keystoneStat: PassiveStat.KsUnwavering,
    skillId: ActiveSkills.SecondWind, sideSmall: M(PassiveStat.SavingThrows, 1),
  },
];

const Step = 0.75;

/**
 * Builds the tree: eight branches around a central start, like a compass, joined by bridge nodes so hybrid
 * builds can path between neighbours. Each branch runs small, small, small, notable, small, small, small,
 * notable, small, keystone outward, with an active-skill side path off its first notable.
 */
export const PassiveTreeData = {
  create(): PassiveTreeDef {
    const tree = new PassiveTreeDef();
    const start = new PassiveNode();
    start.id = PassiveTreeDef.StartId;
    start.name = "Emberborn";
    start.kind = PassiveNodeKind.Start;
    tree.add(start);

    for (const b of Branches) buildBranch(tree, b);

    // Bridges between neighbouring branches: inner (third node) and outer (seventh node).
    for (let i = 0; i < Branches.length; i++) {
      const a = Branches[i];
      const c = Branches[(i + 1) % Branches.length];
      const mid = a.angle + 22.5;
      const inner = node(tree, `bridge_${a.key}_${c.key}_in`, `${a.name}-${c.name} Path`, PassiveNodeKind.Small, 3 * Step + 1 - Step, mid, a.key);
      inner.mods.push(A(a.primary, 1), A(c.primary, 1));
      tree.link(inner.id, a.key + "_3");
      tree.link(inner.id, c.key + "_3");

      const outer = node(tree, `bridge_${a.key}_${c.key}_out`, `${a.name}-${c.name} Crossing`, PassiveNodeKind.Small, 7 * Step + 1 - Step, mid, a.key);
      outer.mods.push(A(a.secondary, 1), A(c.secondary, 1));
      tree.link(outer.id, a.key + "_7");
      tree.link(outer.id, c.key + "_7");
    }
    return tree;
  },
};

function buildBranch(tree: PassiveTreeDef, b: Branch): void {
  // Spoke positions 1..10: s s s N s s s N s K
  let previous = PassiveTreeDef.StartId;
  let small = 0;
  for (let i = 1; i <= 10; i++) {
    const r = 1 + (i - 1) * Step;
    let n: PassiveNode;
    if (i === 4) {
      n = node(tree, `${b.key}_${i}`, b.notable1, PassiveNodeKind.Notable, r, b.angle, b.key);
      n.mods.push(...b.notable1Mods);
    } else if (i === 8) {
      n = node(tree, `${b.key}_${i}`, b.notable2, PassiveNodeKind.Notable, r, b.angle, b.key);
      n.mods.push(...b.notable2Mods);
    } else if (i === 10) {
      n = node(tree, `${b.key}_${i}`, b.keystone, PassiveNodeKind.Keystone, r + 0.15, b.angle, b.key);
      n.mods.push(M(b.keystoneStat, 1));
    } else {
      n = node(tree, `${b.key}_${i}`, b.name, PassiveNodeKind.Small, r, b.angle, b.key);
      n.mods.push(b.smalls[small++ % b.smalls.length]);
    }
    tree.link(previous, n.id);
    previous = n.id;
  }

  // Active skill side path off the first notable.
  const side = node(tree, b.key + "_side", b.name, PassiveNodeKind.Small, 4 * Step + 1 - Step + 0.55, b.angle + 14, b.key);
  side.mods.push(b.sideSmall);
  tree.link(b.key + "_4", side.id);
  const skill = node(tree, b.key + "_skill", ActiveSkills.get(b.skillId)!.name, PassiveNodeKind.Skill, 4 * Step + 1 - Step + 1.2, b.angle + 19, b.key);
  skill.activeSkillId = b.skillId;
  tree.link(side.id, skill.id);

  if (b.key === "ranger") {
    const shadow = node(tree, "ranger_shadowstep", ActiveSkills.get(ActiveSkills.Shadowstep)!.name, PassiveNodeKind.Skill,
      8 * Step + 1 - Step + 0.7, b.angle - 13, b.key);
    shadow.activeSkillId = ActiveSkills.Shadowstep;
    tree.link(b.key + "_8", shadow.id);
  }
}

function node(tree: PassiveTreeDef, id: string, name: string, kind: PassiveNodeKind, radius: number, angleDegrees: number, branch: string): PassiveNode {
  const rad = (angleDegrees * Math.PI) / 180;
  const n = new PassiveNode();
  n.id = id;
  n.name = name;
  n.kind = kind;
  n.branch = branch;
  n.x = Math.round(radius * Math.sin(rad) * 1000) / 1000;
  n.y = Math.round(-radius * Math.cos(rad) * 1000) / 1000;
  return tree.add(n);
}
