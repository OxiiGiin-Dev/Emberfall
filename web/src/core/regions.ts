/** A place you can travel to. You fight its monsters and gather its resources only while you're there. */
export interface RegionDef {
  id: string;
  name: string;
  /** Position along the road: travel takes longer the further apart two regions are. */
  index: number;
  /** Character level needed to travel there. */
  minCharacterLevel: number;
  /** Rough monster level range, for display. */
  levels: string;
  description: string;
  /** Gathering activities (mining, woodcutting, fishing) found there. Production works anywhere. */
  activities: string[];
}

export class RegionDatabase {
  /** Seconds of travel per step along the road. */
  static readonly SecondsPerStep = 10;

  readonly all: RegionDef[] = [];
  private readonly byId = new Map<string, RegionDef>();
  private readonly byName = new Map<string, RegionDef>();

  add(r: Omit<RegionDef, "index">): RegionDef {
    const def: RegionDef = { ...r, index: this.all.length };
    this.all.push(def);
    this.byId.set(def.id, def);
    this.byName.set(def.name, def);
    return def;
  }

  get(id: string | null | undefined): RegionDef | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }

  /** Monsters and quests name their region by its display name. */
  byDisplayName(name: string): RegionDef | null {
    return this.byName.get(name) ?? null;
  }

  get start(): RegionDef {
    return this.all[0];
  }

  /** Regions where a gathering activity can be done. Empty for production, which works anywhere. */
  regionsFor(activityId: string): RegionDef[] {
    return this.all.filter(r => r.activities.includes(activityId));
  }

  travelSeconds(from: RegionDef, to: RegionDef): number {
    return Math.abs(from.index - to.index) * RegionDatabase.SecondsPerStep;
  }
}
