import { ItemAmount, ItemDatabase, ItemStack, SkillId, ToolType, isEmpty, stack } from "./basics";
import type { IdMigrator } from "./containers";
import type { ContainerSave, WorkerSave } from "./save";

/** One upgrade level of a gathering container. */
export interface ContainerTierDef {
  tier: number;
  capacity: number;
  goldCost: number;
  smithingLevel: number;
  woodcuttingLevel: number;
  materials: ItemAmount[];
}

export const ContainerInfo = {
  MaxTier: 4,

  /** Gathering skills that have a container (and a worker). */
  skills: [SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing] as readonly SkillId[],

  capacity(tier: number): number {
    return [0, 50, 100, 200, 350][tier] ?? 0;
  },

  /** Cost and requirements to build a tier, or null if it doesn't exist. */
  getTier(tier: number): ContainerTierDef | null {
    const t = (goldCost: number, smithingLevel: number, woodcuttingLevel: number, logs: string, logCount: number, ingot: string, ingotCount: number): ContainerTierDef => ({
      tier, capacity: ContainerInfo.capacity(tier), goldCost, smithingLevel, woodcuttingLevel,
      materials: [{ itemId: logs, count: logCount }, { itemId: ingot, count: ingotCount }],
    });
    switch (tier) {
      case 1: return t(250, 5, 5, "birch_logs", 10, "bronze_ingot", 3);
      case 2: return t(1500, 20, 20, "ash_logs", 15, "iron_ingot", 5);
      case 3: return t(6000, 35, 35, "cedar_logs", 20, "cindersteel_ingot", 5);
      case 4: return t(20000, 55, 40, "ironwood_logs", 25, "moonsilver_ingot", 5);
      default: return null;
    }
  },

  name(skill: SkillId): string {
    switch (skill) {
      case SkillId.Mining: return "Ore cart";
      case SkillId.Woodcutting: return "Timber rack";
      case SkillId.Fishing: return "Fish creel";
      default: return "Container";
    }
  },

  tierName(tier: number): string {
    return ["", "Bronze-bound", "Iron-bound", "Cindersteel-bound", "Moonsilver-bound"][tier] ?? "";
  },
};

/**
 * A storage container for one gathering skill (an ore cart, timber rack or fish creel). While you gather that
 * skill, output goes here first so your backpack lasts longer. Production can use its contents.
 */
export class GatherContainer {
  tier = 0;
  private readonly stacks: ItemStack[] = [];

  constructor(readonly skill: SkillId) {}

  get items(): readonly ItemStack[] {
    return this.stacks;
  }

  get owned(): boolean {
    return this.tier > 0;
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
    this.tier = 0;
    this.stacks.length = 0;
  }

  toSave(): ContainerSave {
    return { skill: this.skill, tier: this.tier, items: this.stacks.map(s => ({ ...s })) };
  }

  load(save: ContainerSave | undefined, db: ItemDatabase, migrate: IdMigrator): void {
    this.reset();
    if (!save) return;
    this.tier = Math.max(0, Math.min(ContainerInfo.MaxTier, save.tier || 0));
    for (const s of save.items ?? []) {
      if (isEmpty(s)) continue;
      const def = db.get(migrate(s.itemId));
      if (def) this.add(def.id, s.count);
    }
  }
}

export const WorkerInfo = {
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
