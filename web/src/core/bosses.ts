// Boss mechanics: attack rotations, flight, stone guards, curses, reflection, enrage timers and last-stand phases.
// Each one has a counter the player prepares before the fight (gear, style, blessings, potions, food).
import { Ability, AbilityInfo, CombatStyle } from "./basics";

export type BossMechanic =
  /** Every `every`th attack is a special: auto-hits for `mult`x damage. A save halves it (and stops the stun). Fire is halved by antifire and by Ward against Flame. */
  | { kind: "special"; name: string; every: number; mult: number; save: Ability | null; stun: number; fire: boolean }
  /** Every `every` seconds it takes to the air for `duration`: melee can't reach. Landing is a special hit. */
  | { kind: "flight"; every: number; duration: number; landName: string; landMult: number; save: Ability }
  /** At each HP threshold (share of max HP) a guard soaks `shield` of max HP. Multi-hit attacks deal double to guards. */
  | { kind: "guard"; name: string; thresholds: number[]; shield: number }
  /** Every `every` seconds: -1 AC, up to `maxStacks`, unless a blessing is on and 5 prayer cleanses it. */
  | { kind: "curse"; name: string; every: number; maxStacks: number }
  /** Sends back `pct` of the damage you deal with `style`. */
  | { kind: "reflect"; name: string; style: CombatStyle; pct: number }
  /** After `after` seconds it hits `step` harder every `every` seconds. */
  | { kind: "enrage"; after: number; every: number; step: number }
  /** Below `below` of its HP: +AC, harder hits, and a burning aura (share of your max HP per second). */
  | { kind: "phase"; name: string; below: number; ac: number; damageMult: number; burn: number };

const styleName = (s: CombatStyle) => (s === CombatStyle.Ranged ? "archery" : s === CombatStyle.Magic ? "magic" : "melee");

/** What the mechanic does, and how to plan for it. */
export function describeMechanic(m: BossMechanic): string {
  switch (m.kind) {
    case "special":
      return `${m.name}: every ${m.every}th attack hits for ${m.mult}x and can't miss.` +
        (m.save !== null ? ` A ${AbilityInfo.shortName(m.save)} save halves it${m.stun ? " and avoids the stun" : ""}.` : "") +
        (m.stun ? ` Stuns for ${m.stun}s.` : "") +
        (m.fire ? " Fire: an antifire draught halves it, Ward against Flame halves it again." : "");
    case "flight":
      return `Takes to the air every ${m.every}s for ${m.duration}s: melee can't reach it. It lands with ${m.landName} (${m.landMult}x, ${AbilityInfo.shortName(m.save)} save for half). Bring a bow or a staff.`;
    case "guard":
      return `${m.name}: at ${m.thresholds.map(t => Math.round(t * 100) + "%").join(", ")} health it raises a guard worth ${Math.round(m.shield * 100)}% of its HP. Multi-hit attacks (Arcane Darts, Searing Rays, Volley) break guards twice as fast.`;
    case "curse":
      return `${m.name}: every ${m.every}s you lose 1 AC (up to ${m.maxStacks}). Keep a blessing on and 5 prayer cleanses each curse instead.`;
    case "reflect":
      return `${m.name}: ${Math.round(m.pct * 100)}% of the ${styleName(m.style)} damage you deal comes back at you.`;
    case "enrage":
      return `Enrages after ${Math.round(m.after / 60 * 10) / 10} minutes: +${Math.round(m.step * 100)}% damage every ${m.every}s. Kill it fast.`;
    case "phase":
      return `${m.name} below ${Math.round(m.below * 100)}% health: +${m.ac} AC, ${Math.round((m.damageMult - 1) * 100)}% harder hits${m.burn ? `, and you burn for ${Math.round(m.burn * 1000) / 10}% of your HP a second` : ""}. Save your burst for the end.`;
  }
}

/** The higher bosses and their mechanics. */
export const BossMechanics: Record<string, BossMechanic[]> = {
  mossjaw: [
    { kind: "special", name: "Death roll", every: 5, mult: 3, save: Ability.Strength, stun: 3, fire: false },
  ],
  old_mother_gloam: [
    { kind: "curse", name: "Withering curse", every: 15, maxStacks: 6 },
  ],
  vyrnax: [
    { kind: "flight", every: 30, duration: 10, landName: "Lightning dive", landMult: 2.5, save: Ability.Dexterity },
  ],
  skarn: [
    { kind: "guard", name: "Stone guard", thresholds: [0.75, 0.5, 0.25], shield: 0.15 },
  ],
  glass_colossus: [
    { kind: "reflect", name: "Prismatic body", style: CombatStyle.Magic, pct: 0.4 },
    { kind: "phase", name: "Shatterpoint", below: 0.5, ac: -4, damageMult: 1.3, burn: 0 },
  ],
  malgrith: [
    { kind: "enrage", after: 900, every: 60, step: 0.1 },
  ],
  ignaros: [
    { kind: "special", name: "Hellfire", every: 5, mult: 2.5, save: Ability.Constitution, stun: 0, fire: true },
    { kind: "enrage", after: 720, every: 60, step: 0.1 },
  ],
  first_flame: [
    { kind: "special", name: "Inferno", every: 4, mult: 3, save: Ability.Constitution, stun: 0, fire: true },
    { kind: "guard", name: "Wings of flame", thresholds: [0.7, 0.4], shield: 0.08 },
    { kind: "phase", name: "Rekindled", below: 0.3, ac: 2, damageMult: 1.2, burn: 0.005 },
    { kind: "enrage", after: 900, every: 60, step: 0.1 },
  ],
  gnasher: [
    { kind: "special", name: "Belly flop", every: 6, mult: 2, save: Ability.Strength, stun: 2, fire: false },
  ],
  drowned_abbot: [
    { kind: "curse", name: "Sermon of despair", every: 20, maxStacks: 5 },
  ],
  thane_frostmaw: [
    { kind: "special", name: "Glacial slam", every: 5, mult: 2.5, save: Ability.Constitution, stun: 3, fire: false },
    { kind: "phase", name: "Blizzard", below: 0.4, ac: 3, damageMult: 1.15, burn: 0 },
  ],
  ember_matron: [
    { kind: "special", name: "Matron's pyre", every: 4, mult: 3, save: Ability.Dexterity, stun: 0, fire: true },
    { kind: "enrage", after: 600, every: 60, step: 0.1 },
  ],
  cinder_wyrm: [
    { kind: "special", name: "Dragonfire", every: 4, mult: 4, save: Ability.Constitution, stun: 0, fire: true },
    { kind: "phase", name: "Molten scales", below: 0.3, ac: 5, damageMult: 1.2, burn: 0.01 },
  ],
};
