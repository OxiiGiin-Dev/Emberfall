// Damage over time: poison, bleeding and burning, on you and on monsters.
import { CombatStyle, Rng } from "./basics";

export enum DotKind {
  Poison,
  Bleed,
  Burn,
}

export interface Dot {
  kind: DotKind;
  /** What caused it, for the log ("Venomous bite", "Rend"). */
  name: string;
  count: number;
  sides: number;
  bonus: number;
  /** Seconds left. */
  left: number;
  /** Seconds to the next tick. */
  tick: number;
  /** Bleeding stacks; poison and burning have one. */
  stacks: number;
  /** Player DoTs on monsters: which style's XP the damage gives. */
  style: CombatStyle;
}

export const DotTickSeconds = 2;

export const DotInfo = {
  name: (k: DotKind) => ["Poison", "Bleeding", "Burning"][k],
  /** "poisoned", "bleeding", "burning". */
  state: (k: DotKind) => ["poisoned", "bleeding", "burning"][k],
  maxStacks: (k: DotKind) => (k === DotKind.Bleed ? 5 : 1),
  describe(k: DotKind): string {
    switch (k) {
      case DotKind.Poison: return "Poison: damage every 2s; a Constitution save when it lands can resist it. A new dose replaces a weaker one.";
      case DotKind.Bleed: return "Bleeding: stacks up to 5 times, each stack dealing its damage every 2s. New wounds refresh the timer.";
      case DotKind.Burn: return "Burning: fire damage every 2s. Antifire and Ward against Flame cut it when it's on you.";
    }
  },
};

export function makeDot(kind: DotKind, name: string, count: number, sides: number, bonus: number, seconds: number,
  stacks = 1, style = CombatStyle.None): Dot {
  return { kind, name, count, sides, bonus, left: seconds, tick: DotTickSeconds, stacks, style };
}

/** Adds a DoT: bleeding stacks, poison and burning keep the stronger dose; all refresh their timer. */
export function addDot(list: Dot[], d: Dot): Dot {
  const cur = list.find(x => x.kind === d.kind);
  if (!cur) {
    list.push({ ...d, stacks: Math.min(d.stacks, DotInfo.maxStacks(d.kind)) });
    return list[list.length - 1];
  }
  cur.left = Math.max(cur.left, d.left);
  if (d.kind === DotKind.Bleed) cur.stacks = Math.min(DotInfo.maxStacks(d.kind), cur.stacks + d.stacks);
  if (d.count * d.sides + d.bonus > cur.count * cur.sides + cur.bonus) {
    Object.assign(cur, { name: d.name, count: d.count, sides: d.sides, bonus: d.bonus, style: d.style });
  }
  return cur;
}

/** Runs the list's timers; calls hit() for each tick. Expired DoTs are removed. */
export function tickDots(list: Dot[], seconds: number, rng: Rng, hit: (dot: Dot, damage: number) => void): void {
  for (const d of [...list]) {
    d.left -= seconds;
    d.tick -= seconds;
    let guard = 0;
    while (d.tick <= 1e-9 && d.left > -DotTickSeconds + 1e-9 && guard++ < 1000) {
      d.tick += DotTickSeconds;
      let roll = 0;
      for (let i = 0; i < d.count; i++) roll += rng.next(1, d.sides + 1);
      const damage = Math.max(1, (roll + d.bonus) * d.stacks);
      hit(d, damage);
      if (!list.includes(d)) break;
    }
    if (d.left <= 0) {
      const i = list.indexOf(d);
      if (i >= 0) list.splice(i, 1);
    }
  }
}

export function nextDotTick(list: Dot[]): number {
  return list.reduce((t, d) => Math.min(t, d.tick), Number.MAX_VALUE);
}

export function describeDots(list: Dot[]): string[] {
  return list.map(d => `${DotInfo.name(d.kind)}${d.stacks > 1 ? ` x${d.stacks}` : ""} ${Math.ceil(d.left)}s`);
}

/** Spells that set the target on fire: chance, dice and seconds. */
export const SpellBurns: Record<string, { chance: number; count: number; sides: number; seconds: number }> = {
  ember_bolt: { chance: 0.25, count: 1, sides: 4, seconds: 6 },
  searing_rays: { chance: 0.35, count: 1, sides: 6, seconds: 6 },
  firestorm: { chance: 1, count: 2, sides: 6, seconds: 8 },
  starfall: { chance: 0.5, count: 2, sides: 8, seconds: 8 },
};
