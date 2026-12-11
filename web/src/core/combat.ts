import { Ability, AbilityInfo, CombatStyle, ItemAmount, Rng, SkillId, SkillInfo } from "./basics";
import { DamageType, DamageTypeNames } from "./dnd";
import { DotInfo, DotKind } from "./dots";

export { CombatStyle };

/**
 * RuneScape-style training stances: which skills a style's combat XP goes to. 25% of all combat XP always goes
 * to Vitality; the rest is split evenly between the stance's skills.
 */
export const TrainingStances = {
  VitalityShare: 0.25,

  /** CombatStyle.None stands for fighting with no weapon: Strike, Kick or Block. */
  count: (style: CombatStyle) => (style === CombatStyle.Melee ? 4 : 3),

  name(style: CombatStyle, stance: number): string {
    switch (style) {
      case CombatStyle.None: return ["Strike", "Kick", "Block"][stance] ?? "Strike";
      case CombatStyle.Ranged: return ["Accurate", "Defensive", "Longrange"][stance] ?? "Accurate";
      case CombatStyle.Magic: return ["Focused", "Defensive", "Warded"][stance] ?? "Focused";
      default: return ["Accurate", "Aggressive", "Defensive", "Controlled"][stance] ?? "Accurate";
    }
  },

  skills(style: CombatStyle, stance: number): SkillId[] {
    switch (style) {
      case CombatStyle.None:
        return [[SkillId.Attack], [SkillId.Strength], [SkillId.Defense]][stance] ?? [SkillId.Attack];
      case CombatStyle.Ranged:
        return stance === 1 ? [SkillId.Defense] : stance === 2 ? [SkillId.Archery, SkillId.Defense] : [SkillId.Archery];
      case CombatStyle.Magic:
        return stance === 1 ? [SkillId.Defense] : stance === 2 ? [SkillId.Magic, SkillId.Defense] : [SkillId.Magic];
      default:
        switch (stance) {
          case 1: return [SkillId.Strength];
          case 2: return [SkillId.Defense];
          case 3: return [SkillId.Attack, SkillId.Strength, SkillId.Defense];
          default: return [SkillId.Attack];
        }
    }
  },

  describe(style: CombatStyle, stance: number): string {
    const skills = TrainingStances.skills(style, stance);
    return skills.map(s => SkillInfo.name(s)).join(" + ") + (skills.length > 1 ? " (split evenly)" : "");
  },

  /** What an unarmed stance does besides choosing the XP. */
  unarmedEffect(stance: number): string {
    return ["quick jabs: 1d4, +2 to hit", "heavy kicks: 1d6, +1 damage, 15% slower", "guarded fists: 1d3, +2 AC and 10% less damage taken"][stance] ?? "";
  },
};

export const CombatStyles = {
  name(s: CombatStyle): string {
    switch (s) {
      case CombatStyle.Melee: return "Melee";
      case CombatStyle.Ranged: return "Archery";
      case CombatStyle.Magic: return "Magic";
      default: return "None";
    }
  },
  /** The skill that sets proficiency (to-hit) for a style. */
  skill(s: CombatStyle): SkillId {
    switch (s) {
      case CombatStyle.Ranged: return SkillId.Archery;
      case CombatStyle.Magic: return SkillId.Magic;
      default: return SkillId.Attack;
    }
  },
  governingAbility(s: CombatStyle): Ability {
    switch (s) {
      case CombatStyle.Ranged: return Ability.Dexterity;
      case CombatStyle.Magic: return Ability.Intelligence;
      default: return Ability.Strength;
    }
  },
};

export const Dice = {
  roll(rng: Rng, count: number, sides: number): number {
    let total = 0;
    for (let i = 0; i < count; i++) total += rng.next(1, sides + 1);
    return total;
  },
  text(count: number, sides: number, bonus = 0): string {
    let s = count + "d" + sides;
    if (bonus > 0) s += "+" + bonus;
    else if (bonus < 0) s += bonus;
    return s;
  },
  average: (count: number, sides: number) => (count * (sides + 1)) / 2,
};

export interface DropDef {
  itemId: string;
  min: number;
  max: number;
  chance: number;
  /** RuneScape-style: "always" (100%), "main" (one weighted roll per kill) or "tertiary" (rolled on its own). */
  table?: "always" | "main" | "tertiary";
}

export enum MonsterAbilityKind {
  /** On a hit: CON save or take damage over time. */
  Poison,
  /** Heals every second. Damage from stopStyle halts it for a while. */
  Regenerate,
  /** Below a share of its HP: hits harder and faster. */
  Enrage,
  /** Every few seconds: an area attack. Save for half. */
  Breath,
  /** On a hit: save or lose time before your next attack. */
  Stun,
  /** Heals itself for part of the damage it deals. */
  Drain,
  /** Several attack rolls per turn. */
  Multiattack,
}

export class MonsterAbility {
  kind = MonsterAbilityKind.Poison;
  name = "";
  /** Saving throw DC (Poison, Breath, Stun). */
  dc = 0;
  /** Which of your abilities makes the save. */
  save = Ability.Constitution;
  diceCount = 0;
  diceSides = 0;
  /** Poison: duration. Breath: cooldown. Stun: seconds lost. Regenerate: how long it's halted. */
  seconds = 0;
  /** Poison/Stun: chance per hit to trigger. */
  chance = 1;
  /** Regenerate: HP per second. Enrage: HP share it triggers at. Drain: share healed. Multiattack: attacks. */
  value = 0;
  /** Regenerate: damage of this type stops it for a while (null: nothing does). */
  stopType: DamageType | null = null;
  /** Poison-kind abilities: which lingering effect they cause (its damage type). */
  dot: DotKind = DotKind.Poison;

  constructor(init?: Partial<MonsterAbility>) {
    if (init) Object.assign(this, init);
  }

  describe(): string {
    const pct = (v: number) => Math.round(v * 100) + "%";
    const save = AbilityInfo.shortName(this.save);
    switch (this.kind) {
      case MonsterAbilityKind.Poison:
        return `${this.name}: ${pct(this.chance)} of hits leave you ${DotInfo.state(this.dot)} (${Dice.text(this.diceCount, this.diceSides)} every 2s for ${this.seconds}s${DotInfo.maxStacks(this.dot) > 1 ? ", stacks" : ""}). ${save} save DC ${this.dc} resists.`;
      case MonsterAbilityKind.Regenerate:
        return `${this.name}: heals ${this.value} HP a second` +
          (this.stopType !== null ? `. ${DamageTypeNames[this.stopType]} damage stops it for ${this.seconds}s.` : ".");
      case MonsterAbilityKind.Enrage:
        return `${this.name}: below ${pct(this.value)} HP it hits 50% harder and 30% faster.`;
      case MonsterAbilityKind.Breath:
        return `${this.name}: every ${this.seconds}s, ${Dice.text(this.diceCount, this.diceSides)} damage. ${save} save DC ${this.dc} for half.`;
      case MonsterAbilityKind.Stun:
        return `${this.name}: ${pct(this.chance)} of hits stun you for ${this.seconds}s. ${save} save DC ${this.dc} resists.`;
      case MonsterAbilityKind.Drain:
        return `${this.name}: heals for ${pct(this.value)} of the damage it deals.`;
      case MonsterAbilityKind.Multiattack:
        return `${this.name}: attacks ${Math.floor(this.value)} times each turn.`;
    }
  }
}

export class MonsterDef {
  id = "";
  name = "";
  area = "";
  level = 1;
  hitpoints = 1;
  armorClass = 10;
  toHit = 0;
  diceCount = 1;
  diceSides = 4;
  damageBonus = 0;
  attackSeconds = 2.4;
  saveBonus = 0;
  /** Its role (brute, skirmisher, tank, caster, swarm): sets its stats from its level. See bestiary.ts. */
  role: import("./bestiary").Role = "brute";
  /** The damage type of its attacks. */
  attackType: DamageType = DamageType.Bludgeoning;
  /** Damage types it takes 50% more from, half from, or nothing from. */
  vulnerable: DamageType[] = [];
  resistant: DamageType[] = [];
  immune: DamageType[] = [];
  goldMin = 0;
  goldMax = 0;
  drops: DropDef[] = [];
  description = "";
  abilities: MonsterAbility[] = [];
  /** Bosses are locked until a quest opens them, and take longer to return. */
  isBoss = false;
  unlockedByQuest: string | null = null;
  respawnSeconds = 1.5;
  /** Elites: the id of the normal monster this is a stronger version of. */
  eliteOf: string | null = null;
  /** Normal monsters: the id of their elite version. */
  eliteId: string | null = null;
  /** Dungeon bosses: the dungeon they guard (only fought there). */
  dungeon = "";
  /** Boss mechanics (attack rotations, flight, guards and so on). */
  mechanics: import("./bosses").BossMechanic[] = [];

  constructor(init?: Partial<MonsterDef>) {
    if (init) Object.assign(this, init);
  }

  findAbility(kind: MonsterAbilityKind): MonsterAbility | null {
    return this.abilities.find(a => a.kind === kind) ?? null;
  }
}

export class SpellDef {
  id = "";
  name = "";
  level = 1;
  mana = 0;
  diceCount = 1;
  diceSides = 4;
  perHitBonus = 0;
  hits = 1;
  autoHit = false;
  saveForHalf = false;
  /** A save avoids the spell entirely (no half damage). */
  saveNegates = false;
  /** Support spells (healing, buffs, control) are cast by themselves when useful, from your support slots. */
  support = false;
  description = "";
  /** Sigil used up per cast (null for the free cantrip). */
  sigil: string | null = null;

  constructor(init?: Partial<SpellDef>) {
    if (init) Object.assign(this, init);
  }

  get isCantrip(): boolean {
    return this.mana === 0;
  }

  damageText(): string {
    const dice = Dice.text(this.diceCount, this.diceSides, this.perHitBonus);
    return this.hits > 1 ? this.hits + " x " + dice : dice;
  }
}

export class MonsterDatabase {
  private readonly byId = new Map<string, MonsterDef>();
  readonly all: MonsterDef[] = [];
  readonly areas: string[] = [];

  add(m: MonsterDef): MonsterDef {
    if (this.byId.has(m.id)) throw new Error("Duplicate monster id " + m.id);
    this.byId.set(m.id, m);
    this.all.push(m);
    if (!this.areas.includes(m.area)) this.areas.push(m.area);
    return m;
  }

  get(id: string | null | undefined): MonsterDef | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }
}

export class SpellBook {
  private readonly byId = new Map<string, SpellDef>();
  readonly all: SpellDef[] = [];

  add(s: SpellDef): SpellDef {
    this.byId.set(s.id, s);
    this.all.push(s);
    return s;
  }

  get(id: string | null | undefined): SpellDef | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }

  get cantrip(): SpellDef | null {
    return this.all[0] ?? null;
  }
}

// ---------------------------------------------------------------------------- quests

export enum QuestObjectiveKind {
  /** Defeat a monster a number of times after accepting the quest. */
  Kill,
  /** Hand over items (taken from your storage boxes and bank when you hand in). */
  Deliver,
  /** Reach a skill level. */
  ReachLevel,
}

export interface QuestObjective {
  kind: QuestObjectiveKind;
  /** Monster id (Kill) or item id (Deliver). */
  target: string;
  skill: SkillId;
  amount: number;
}

export class QuestDef {
  id = "";
  name = "";
  area = "";
  giver = "";
  description = "";
  /** Quests that must be complete before this one can be accepted. */
  requires: string[] = [];
  objectives: QuestObjective[] = [];
  rewardGold = 0;
  rewardItems: ItemAmount[] = [];
  rewardXp: { skill: SkillId; xp: number }[] = [];
  /** Combat XP, split by your training stance when you hand in. */
  rewardCombatXp = 0;
  /** Bonus feat picks (boss quests give one). */
  rewardFeats = 0;
  questPoints = 1;
  /** Text shown for what else completing it opens (for example a boss). */
  unlocks: string | null = null;

  constructor(init?: Partial<QuestDef>) {
    if (init) Object.assign(this, init);
  }
}

export enum QuestStatus {
  Locked = 0,
  Available = 1,
  Active = 2,
  Complete = 3,
}

export class QuestDatabase {
  private readonly byId = new Map<string, QuestDef>();
  readonly all: QuestDef[] = [];

  add(q: QuestDef): QuestDef {
    this.byId.set(q.id, q);
    this.all.push(q);
    return q;
  }

  get(id: string | null | undefined): QuestDef | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }
}
