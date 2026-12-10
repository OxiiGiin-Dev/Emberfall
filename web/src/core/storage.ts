import { ItemAmount, ItemDatabase, ItemStack, SkillId, ToolType, isEmpty, stack } from "./basics";
import type { IdMigrator } from "./containers";
import type { ContainerSave, WorkerSave } from "./save";

/** One upgrade level of a storage box. Tier 1 is free; tiers 2-10 are built from logs and ingots. */
export interface ContainerTierDef {
  tier: number;
  capacity: number;
  smithingLevel: number;
  woodcuttingLevel: number;
  materials: ItemAmount[];
}

export const ContainerInfo = {
  MaxTier: 10,

  /** Gathering skills that have a storage box. */
  skills: [SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing, SkillId.Hunter] as readonly SkillId[],

  capacity(tier: number): number {
    return [0, 28, 50, 80, 120, 170, 230, 300, 400, 520, 700][tier] ?? 0;
  },

  /** Cost and requirements to build a tier, or null if it doesn't exist (tier 1 is free). */
  getTier(tier: number): ContainerTierDef | null {
    const t = (smithingLevel: number, woodcuttingLevel: number, logs: string, logCount: number, ingot: string, ingotCount: number): ContainerTierDef => ({
      tier, capacity: ContainerInfo.capacity(tier), smithingLevel, woodcuttingLevel,
      materials: [{ itemId: logs, count: logCount }, { itemId: ingot, count: ingotCount }],
    });
    switch (tier) {
      case 1: return { tier, capacity: ContainerInfo.capacity(1), smithingLevel: 1, woodcuttingLevel: 1, materials: [] };
      case 2: return t(5, 5, "birch_logs", 10, "bronze_ingot", 3);
      case 3: return t(12, 12, "ash_logs", 15, "iron_ingot", 4);
      case 4: return t(20, 20, "ash_logs", 25, "iron_ingot", 8);
      case 5: return t(30, 28, "cedar_logs", 20, "cindersteel_ingot", 5);
      case 6: return t(40, 35, "cedar_logs", 30, "cindersteel_ingot", 10);
      case 7: return t(50, 44, "ironwood_logs", 25, "moonsilver_ingot", 6);
      case 8: return t(60, 50, "ironwood_logs", 40, "moonsilver_ingot", 10);
      case 9: return t(70, 60, "duskwood_logs", 30, "starmetal_ingot", 8);
      case 10: return t(82, 78, "glimmerwood_logs", 30, "emberheart_ingot", 5);
      default: return null;
    }
  },

  name(skill: SkillId): string {
    switch (skill) {
      case SkillId.Mining: return "Ore cart";
      case SkillId.Woodcutting: return "Timber rack";
      case SkillId.Fishing: return "Fish creel";
      case SkillId.Hunter: return "Trapper's sack";
      default: return "Storage box";
    }
  },

  /** What a skill's gathering is called, for messages ("Bank it to keep mining"). */
  verb(skill: SkillId): string {
    switch (skill) {
      case SkillId.Mining: return "mining";
      case SkillId.Woodcutting: return "woodcutting";
      case SkillId.Fishing: return "fishing";
      case SkillId.Hunter: return "hunting";
      default: return "gathering";
    }
  },

  tierName(tier: number): string {
    return ["", "Rough", "Bronze-bound", "Iron-bound", "Reinforced iron", "Cindersteel-bound", "Reinforced cindersteel",
      "Moonsilver-bound", "Reinforced moonsilver", "Starmetal-bound", "Emberheart-bound"][tier] ?? "";
  },

  /** Save version 7 and earlier had tiers 0-4 holding 0, 50, 100, 200 and 350. Maps them onto the new tiers. */
  migrateOldTier(oldTier: number): number {
    return [1, 2, 4, 6, 8][oldTier] ?? 1;
  },
};

/**
 * The storage box for one gathering skill (an ore cart, timber rack or fish creel). Everything you gather goes in
 * here; when it's full, gathering stops until you bank it. Production can use what's inside.
 */
export class GatherContainer {
  tier = 1;
  private readonly stacks: ItemStack[] = [];

  constructor(readonly skill: SkillId) {}

  get items(): readonly ItemStack[] {
    return this.stacks;
  }

  get baseCapacity(): number {
    return ContainerInfo.capacity(this.tier);
  }

  get total(): number {
    return this.stacks.reduce((t, s) => t + s.count, 0);
  }

  count(itemId: string): number {
    return this.stacks.find(s => s.itemId === itemId)?.count ?? 0;
  }

  /** Adds without a capacity check; the game decides how much fits. */
  add(itemId: string, amount: number): void {
    if (amount <= 0) return;
    const i = this.stacks.findIndex(s => s.itemId === itemId);
    if (i >= 0) this.stacks[i] = stack(itemId, this.stacks[i].count + amount);
    else this.stacks.push(stack(itemId, amount));
  }

  remove(itemId: string, amount: number): number {
    const i = this.stacks.findIndex(s => s.itemId === itemId);
    if (i < 0) return 0;
    const take = Math.min(amount, this.stacks[i].count);
    const left = this.stacks[i].count - take;
    if (left > 0) this.stacks[i] = stack(itemId, left);
    else this.stacks.splice(i, 1);
    return take;
  }

  reset(): void {
    this.tier = 1;
    this.stacks.length = 0;
  }

  toSave(): ContainerSave {
    return { skill: this.skill, tier: this.tier, items: this.stacks.map(s => ({ ...s })) };
  }

  /** Loads a saved box. Saves before version 8 used the old 4-tier scale. */
  load(save: ContainerSave | undefined, db: ItemDatabase, migrate: IdMigrator, version: number): void {
    this.reset();
    if (!save) return;
    this.tier = version < 8 ? ContainerInfo.migrateOldTier(save.tier || 0) : Math.max(1, Math.min(ContainerInfo.MaxTier, save.tier || 1));
    for (const s of save.items ?? []) {
      if (isEmpty(s)) continue;
      const def = db.get(migrate(s.itemId));
      if (def) this.add(def.id, s.count);
    }
  }
}

export const WorkerInfo = {
  /** Gathering skills you can hire a worker for. */
  skills: [SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing] as readonly SkillId[],

  /** Workers gather at 35% of a base-speed player. */
  BaseSpeed: 0.35,

  title(skill: SkillId): string {
    switch (skill) {
      case SkillId.Mining: return "Hired miner";
      case SkillId.Woodcutting: return "Hired woodcutter";
      case SkillId.Fishing: return "Hired fisher";
      default: return "Worker";
    }
  },

  toolFor(skill: SkillId): ToolType {
    switch (skill) {
      case SkillId.Mining: return ToolType.Pickaxe;
      case SkillId.Woodcutting: return ToolType.Hatchet;
      case SkillId.Fishing: return ToolType.FishingGear;
      default: return ToolType.None;
    }
  },

  /** Gold per hour before discounts. Better-equipped workers cost more. */
  wagePerHour(toolTier: number): number {
    switch (toolTier) {
      case 1: return 120;
      case 2: return 300;
      case 3: return 700;
      default: return 1500;
    }
  },
};

/**
 * An NPC who gathers one skill for you, slowly, for an hourly wage. Give them better tools for their skill to
 * unlock better resources and faster work. Output goes to the bank.
 */
export class Worker {
  hired = false;
  toolTier = 1;
  activityId: string | null = null;
  /** Progress through the current gathering cycle, 0..1. */
  progress = 0;
  /** Stopped because you couldn't pay them or the bank was full. */
  paused = false;

  constructor(readonly skill: SkillId) {}

  reset(): void {
    this.hired = false;
    this.toolTier = 1;
    this.activityId = null;
    this.progress = 0;
    this.paused = false;
  }

  toSave(): WorkerSave {
    return { skill: this.skill, hired: this.hired, toolTier: this.toolTier, activityId: this.activityId, progress: this.progress, paused: this.paused };
  }

  load(save: WorkerSave | undefined): void {
    this.reset();
    if (!save) return;
    this.hired = !!save.hired;
    this.toolTier = Math.max(1, save.toolTier || 1);
    this.activityId = save.activityId || null;
    this.progress = Math.max(0, Math.min(1, save.progress || 0));
    this.paused = !!save.paused;
  }
}
