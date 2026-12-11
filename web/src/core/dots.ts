// Damage over time: one lingering effect per damage type, on you and on monsters.
// Each does damage every 2 seconds and has a side effect while it lasts (see DotInfo).
import { CombatStyle, Rng } from "./basics";
import { DamageType } from "./dnd";

/** A DoT's kind is its damage type. Force has none. */
export type DotKind = DamageType;
export const DotKind = {
  Bleed: DamageType.Slashing,
  Puncture: DamageType.Piercing,
  Concussion: DamageType.Bludgeoning,
  Burn: DamageType.Fire,
  Frostbite: DamageType.Cold,
  Shock: DamageType.Lightning,
  Poison: DamageType.Poison,
  Rot: DamageType.Necrotic,
  Sear: DamageType.Radiant,
} as const;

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
  /** Bleeding and punctures stack; the rest have one. */
  stacks: number;
  /** Player DoTs on monsters: which style's XP the damage gives. */
  style: CombatStyle;
}

export const DotTickSeconds = 2;

/** Side effects, by kind. */
export const DotEffects = {
  /** Punctured: -1 AC per stack. */
  punctureAc: 1,
  /** Concussed and frostbitten: attacks this much slower. */
  concussionSlow: 0.15,
  frostbiteSlow: 0.25,
  /** Shocked: each tick pushes the next attack back this many seconds. */
  shockDelay: 0.5,
  /** Poisoned: deals this much less damage. */
  poisonWeaken: 0.15,
  /** Rotting: healing and regeneration are cut by this much (a monster's stops entirely). */
  rotHealing: 0.5,
  /** Seared: attacks against it get this to hit, and it can't dodge. */
  searToHit: 2,
  /** Burning: chance per tick to spread to another creature in the fight. */
  burnSpread: 0.25,
};

const Names: Record<number, [string, string, number, string]> = {
  [DamageType.Slashing]: ["Bleeding", "bleeding", 5, "stacks up to 5 times."],
  [DamageType.Piercing]: ["Punctured", "punctured", 3, "-1 AC per stack, up to 3."],
  [DamageType.Bludgeoning]: ["Concussed", "concussed", 1, "attacks 15% slower."],
  [DamageType.Fire]: ["Burning", "burning", 1, "can spread to another creature in the fight; antifire and Ward against Flame cut it on you."],
  [DamageType.Cold]: ["Frostbitten", "frostbitten", 1, "attacks 25% slower."],
  [DamageType.Lightning]: ["Shocked", "shocked", 1, "each jolt pushes its next attack back half a second."],
  [DamageType.Poison]: ["Poisoned", "poisoned", 1, "deals 15% less damage; a Constitution save when it lands can resist it."],
  [DamageType.Necrotic]: ["Rotting", "rotting", 1, "healing is halved and a monster's regeneration stops."],
  [DamageType.Radiant]: ["Seared", "seared", 1, "glows: +2 to hit it and it can't dodge."],
  [DamageType.Force]: ["Force", "struck", 1, ""],
};

export const DotInfo = {
  name: (k: DotKind) => Names[k][0],
  /** "poisoned", "bleeding", "burning". */
  state: (k: DotKind) => Names[k][1],
  maxStacks: (k: DotKind) => Names[k][2],
  /** One line for the wiki and tooltips. */
  describe: (k: DotKind) => `${Names[k][0]} (${["slashing", "piercing", "bludgeoning", "fire", "cold", "lightning", "poison", "necrotic", "radiant", "force"][k]}): damage every 2s; ${Names[k][3]}`,
  all: [0, 1, 2, 3, 4, 5, 6, 7, 8] as DotKind[],
};

export function makeDot(kind: DotKind, name: string, count: number, sides: number, bonus: number, seconds: number,
  stacks = 1, style = CombatStyle.None): Dot {
  return { kind, name, count, sides, bonus, left: seconds, tick: DotTickSeconds, stacks, style };
}

/** Adds a DoT: bleeding and punctures stack; the rest keep the stronger dose. All refresh their timer. */
export function addDot(list: Dot[], d: Dot): Dot {
  const cur = list.find(x => x.kind === d.kind);
  const max = DotInfo.maxStacks(d.kind);
  if (!cur) {
    list.push({ ...d, stacks: Math.min(d.stacks, max) });
    return list[list.length - 1];
  }
  cur.left = Math.max(cur.left, d.left);
  if (max > 1) cur.stacks = Math.min(max, cur.stacks + d.stacks);
  if (d.count * d.sides + d.bonus > cur.count * cur.sides + cur.bonus) {
    Object.assign(cur, { name: d.name, count: d.count, sides: d.sides, bonus: d.bonus, style: d.style });
  }
  return cur;
}

export function hasDot(list: Dot[], kind: DotKind): Dot | undefined {
  return list.find(d => d.kind === kind);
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

/** The DoT a hit of this type leaves behind (crits, elemental gear, spells): dice scale with level. */
export function lingeringDice(level: number): { count: number; sides: number; bonus: number } {
  return { count: 1 + Math.floor(level / 40), sides: 4 + 2 * Math.min(3, Math.floor(level / 25)), bonus: Math.floor(level / 15) };
}
