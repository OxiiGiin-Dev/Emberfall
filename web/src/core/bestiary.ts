// The bestiary: every creature's role, attack type, vulnerabilities, resistances and immunities, and the formula that
// sets its stats from its level and role. Runs near the end of addExpansion, after elites exist.
import { Ability } from "./basics";
import { MonsterAbility, MonsterAbilityKind, MonsterDef } from "./combat";
import type { GameContent } from "./content";
import { DamageType } from "./dnd";

export type Role = "brute" | "skirmisher" | "tank" | "caster" | "swarm";

export interface RoleDef {
  name: string;
  text: string;
  /** Multipliers and offsets on the level curve. */
  hp: number; ac: number; toHit: number; dps: number; seconds: number; save: number;
}

/** Roles: how a creature fights. Damage per attack follows from damage per second and attack speed. */
export const Roles: Record<Role, RoleDef> = {
  brute: { name: "Brute", text: "Big, slow and hits very hard. Lots of HP, easy to hit.", hp: 1.2, ac: -1, toHit: 0, dps: 1.1, seconds: 3.2, save: 0 },
  skirmisher: { name: "Skirmisher", text: "Quick and hard to pin down: frequent, lighter attacks and a little extra AC.", hp: 0.95, ac: 1, toHit: 1, dps: 1.2, seconds: 2.2, save: 1 },
  tank: { name: "Tank", text: "Armoured and stubborn: high AC and HP, weaker attacks.", hp: 1.35, ac: 3, toHit: -1, dps: 0.8, seconds: 3.0, save: 1 },
  caster: { name: "Caster", text: "Fragile but dangerous: accurate elemental attacks and strong saves.", hp: 0.75, ac: -1, toHit: 2, dps: 1.2, seconds: 2.6, save: 2 },
  swarm: { name: "Swarm", text: "Weak alone, usually found in packs. Low HP, quick bites.", hp: 0.7, ac: -1, toHit: 0, dps: 0.85, seconds: 2.2, save: -1 },
};

/** Bosses and elites on top of their role. */
export const BossScale = { hp: 7, ac: 2, toHit: 2, dps: 1.5, save: 2 };
export const EliteScale = { levels: 6, hp: 2, ac: 1, toHit: 1, dps: 1.15, save: 1 };

/** How much harder than the old hand-set creatures: gentle for the first levels, full from level 40. */
const ramp = (l: number) => Math.min(1, l / 40);

/** The level curve every creature sits on before its role. */
export const Curve = {
  hp: (l: number) => (6 + 3 * l + 0.055 * l * l) * (1 + 0.1 * ramp(l)),
  ac: (l: number) => 10 + l / 9,
  toHit: (l: number) => 1 + Math.min(1, l / 20) + l / 4.2,
  /** Average damage per second. */
  dps: (l: number) => ((1 + 0.42 * l) / 2.6) * (1.05 + 0.35 * ramp(l)),
  save: (l: number) => 1 + l / 10,
};

const S = DamageType.Slashing, P = DamageType.Piercing, B = DamageType.Bludgeoning, F = DamageType.Fire, C = DamageType.Cold;
const L = DamageType.Lightning, X = DamageType.Poison, N = DamageType.Necrotic, R = DamageType.Radiant;

interface Entry {
  role: Role;
  attack: DamageType;
  vuln?: DamageType[];
  res?: DamageType[];
  imm?: DamageType[];
  /** A lingering wound on its hits: [name, chance, dice, sides, seconds, save, type]. The type defaults to its attack's. */
  dot?: [string, number, number, number, number, Ability, DamageType?];
}

/** Every creature, by id (elites use their base creature's entry). */
export const Bestiary: Record<string, Entry> = {
  // Ashfield Outskirts
  field_rat: { role: "swarm", attack: P, vuln: [B, F] },
  mudcrab: { role: "tank", attack: B, vuln: [B, L], res: [S, P] },
  goblin_skulker: { role: "skirmisher", attack: S },
  hedge_spider: { role: "skirmisher", attack: P, vuln: [F, B], imm: [X], dot: ["Venom", 0.3, 1, 4, 8, Ability.Constitution, X] },
  ash_wolf: { role: "swarm", attack: P, vuln: [F] },
  barrow_skeleton: { role: "skirmisher", attack: S, vuln: [B, R], res: [P], imm: [X] },
  scarecrow_husk: { role: "brute", attack: B, vuln: [F, S], res: [P], imm: [X, N] },
  goblin_shaman: { role: "caster", attack: F, dot: ["Sputtering flame", 0.25, 1, 4, 6, Ability.Dexterity] },
  // Cinderwood
  bandit_cutthroat: { role: "skirmisher", attack: S, dot: ["Shallow cuts", 0.25, 1, 4, 8, Ability.Dexterity] },
  briar_stalker: { role: "skirmisher", attack: S, vuln: [F], res: [P], dot: ["Raking claws", 0.25, 1, 4, 8, Ability.Dexterity] },
  bandit_archer: { role: "skirmisher", attack: P, dot: ["Barbed arrow", 0.2, 1, 4, 8, Ability.Dexterity] },
  thornback_boar: { role: "brute", attack: P, res: [S] },
  cinder_bear: { role: "brute", attack: S, res: [F], dot: ["Mauling", 0.25, 1, 6, 8, Ability.Dexterity] },
  ember_sprite: { role: "caster", attack: F, vuln: [C], res: [P], imm: [F, X], dot: ["Cinders", 0.3, 1, 4, 6, Ability.Dexterity] },
  charred_treant: { role: "brute", attack: B, vuln: [F, S], res: [P, B] },
  // Duskmire
  mire_leech: { role: "swarm", attack: P, vuln: [F, S], res: [B] },
  drowned_sailor: { role: "brute", attack: S, vuln: [R, L], res: [N, C], imm: [X] },
  bog_troll: { role: "brute", attack: S, vuln: [F], res: [X] },
  will_o_wisp: { role: "caster", attack: L, vuln: [R], res: [S, P], imm: [L, X], dot: ["Crackle", 0.3, 1, 6, 6, Ability.Dexterity] },
  duskmire_witch: { role: "caster", attack: N, vuln: [R], res: [N], dot: ["Withering hex", 0.3, 1, 6, 8, Ability.Constitution] },
  swamp_hydra: { role: "brute", attack: P, vuln: [F], res: [X] },
  // Greyspire Highlands
  hill_ogre: { role: "brute", attack: B, dot: ["Skull-rattler", 0.2, 1, 6, 6, Ability.Constitution] },
  frost_wolf: { role: "swarm", attack: P, vuln: [F], imm: [C], dot: ["Frozen bite", 0.25, 1, 8, 8, Ability.Constitution, C] },
  ironhide_golem: { role: "tank", attack: B, vuln: [L, B], res: [S, P], imm: [X, N] },
  highland_griffon: { role: "skirmisher", attack: S, vuln: [L, P], dot: ["Talons", 0.25, 1, 6, 8, Ability.Dexterity] },
  mountain_yeti: { role: "brute", attack: S, vuln: [F], imm: [C], dot: ["Rending claws", 0.25, 1, 8, 8, Ability.Dexterity] },
  stone_giant: { role: "tank", attack: B, vuln: [B, L], res: [S, P], imm: [X] },
  // Ashen Wastes
  dust_wraith: { role: "caster", attack: N, vuln: [R], res: [N, S, P], imm: [X], dot: ["Grave chill", 0.3, 1, 8, 8, Ability.Constitution] },
  bone_knight: { role: "tank", attack: S, vuln: [B, R], res: [P, S], imm: [X], dot: ["Rusted blade", 0.2, 1, 8, 10, Ability.Constitution] },
  sand_basilisk: { role: "brute", attack: P, vuln: [C], res: [S], imm: [X], dot: ["Venomous bite", 0.3, 2, 6, 8, Ability.Constitution, X] },
  ash_serpent: { role: "skirmisher", attack: P, vuln: [C], res: [F], dot: ["Ash venom", 0.3, 2, 4, 8, Ability.Constitution, X] },
  ash_ghoul: { role: "skirmisher", attack: S, vuln: [R, F], res: [N], imm: [X], dot: ["Festering claws", 0.3, 2, 4, 8, Ability.Constitution, N] },
  sand_djinn: { role: "caster", attack: L, vuln: [C], res: [S, P], imm: [L], dot: ["Static storm", 0.3, 2, 6, 6, Ability.Dexterity] },
  cinder_giant: { role: "brute", attack: B, vuln: [C], imm: [F], dot: ["Smouldering fists", 0.25, 2, 8, 6, Ability.Constitution] },
  // Emberdeep Vents
  magma_drake: { role: "brute", attack: F, vuln: [C], res: [S], imm: [F], dot: ["Clinging lava", 0.3, 2, 6, 6, Ability.Dexterity] },
  lava_imp: { role: "skirmisher", attack: F, vuln: [C], imm: [F, X], dot: ["Splash of magma", 0.3, 2, 4, 6, Ability.Dexterity] },
  obsidian_sentinel: { role: "tank", attack: S, vuln: [B, C], res: [S, P, F], imm: [X, N] },
  molten_hound: { role: "skirmisher", attack: F, vuln: [C], imm: [F], dot: ["Searing bite", 0.3, 2, 6, 6, Ability.Constitution] },
  ashen_revenant: { role: "brute", attack: N, vuln: [R], res: [N, F], imm: [X], dot: ["Soul rot", 0.3, 2, 6, 8, Ability.Constitution] },
  wyrm_cultist: { role: "caster", attack: F, vuln: [R], res: [F], dot: ["Wyrmfire", 0.35, 2, 6, 8, Ability.Dexterity] },
  flamebound_archmage: { role: "caster", attack: F, vuln: [C], res: [F], dot: ["Lingering flame", 0.35, 3, 6, 8, Ability.Dexterity] },
  elder_magma_drake: { role: "brute", attack: F, vuln: [C], res: [S], imm: [F], dot: ["Molten spittle", 0.3, 3, 8, 8, Ability.Dexterity] },
  // The Cinder Throne
  ember_wraith: { role: "caster", attack: N, vuln: [R, C], res: [S, P, N], imm: [F, X], dot: ["Ashen touch", 0.3, 3, 6, 8, Ability.Constitution] },
  wyrmspawn: { role: "brute", attack: F, vuln: [C], res: [S], imm: [F], dot: ["Wyrmflame", 0.3, 3, 6, 6, Ability.Dexterity] },
  obsidian_titan: { role: "tank", attack: B, vuln: [B, C], res: [S, P, F], imm: [X] },
  flame_seraph: { role: "caster", attack: R, vuln: [C, N], res: [R], imm: [F], dot: ["Holy fire", 0.3, 3, 6, 6, Ability.Constitution] },
  ashbound_champion: { role: "brute", attack: S, vuln: [C], res: [F], dot: ["Cleaving blow", 0.3, 2, 8, 8, Ability.Dexterity] },
  // Bosses
  grimtooth: { role: "brute", attack: S, dot: ["Jagged cleaver", 0.3, 1, 4, 8, Ability.Dexterity] },
  mother_webweaver: { role: "skirmisher", attack: P, vuln: [F, B], imm: [X] },
  gnasher: { role: "brute", attack: S, dot: ["Gnashing teeth", 0.3, 1, 6, 8, Ability.Dexterity] },
  redcap: { role: "skirmisher", attack: S, vuln: [R], res: [N], dot: ["Serrated blades", 0.25, 1, 4, 6, Ability.Dexterity] },
  thornmother: { role: "tank", attack: P, vuln: [F, S], res: [B, P], imm: [X] },
  drowned_abbot: { role: "caster", attack: N, vuln: [R, L], res: [N, C], imm: [X], dot: ["Drowning curse", 0.3, 2, 6, 8, Ability.Constitution] },
  mossjaw: { role: "brute", attack: P, vuln: [F], res: [B, P], dot: ["Clamping jaws", 0.3, 2, 4, 10, Ability.Strength, S] },
  old_mother_gloam: { role: "caster", attack: N, vuln: [R], res: [N], imm: [X], dot: ["Gloam rot", 0.35, 2, 6, 10, Ability.Constitution] },
  vyrnax: { role: "skirmisher", attack: L, vuln: [C], res: [S], imm: [L], dot: ["Stormcall", 0.3, 2, 6, 6, Ability.Dexterity] },
  skarn: { role: "brute", attack: B, vuln: [C], res: [S, P], imm: [L], dot: ["Thunderclap", 0.25, 2, 6, 6, Ability.Constitution, L] },
  thane_frostmaw: { role: "brute", attack: C, vuln: [F], res: [S], imm: [C], dot: ["Frostbite", 0.3, 2, 6, 8, Ability.Constitution] },
  glass_colossus: { role: "tank", attack: B, vuln: [B], res: [S, P, F, R], imm: [X, N] },
  malgrith: { role: "brute", attack: N, vuln: [R], res: [N, S, P], imm: [X], dot: ["Ash burns", 0.3, 3, 6, 8, Ability.Constitution, F] },
  ignaros: { role: "brute", attack: F, vuln: [C], res: [S, P], imm: [F], dot: ["Soulfire", 0.35, 3, 8, 8, Ability.Constitution] },
  cinder_wyrm: { role: "brute", attack: F, vuln: [C], res: [S, P], imm: [F], dot: ["Wyrmflame", 0.4, 4, 6, 10, Ability.Constitution] },
  ember_matron: { role: "caster", attack: F, vuln: [C], res: [N], imm: [F], dot: ["Matron's cinders", 0.35, 3, 8, 8, Ability.Constitution] },
  first_flame: { role: "brute", attack: F, vuln: [C], res: [S, P], imm: [F], dot: ["Primordial flame", 0.4, 4, 8, 10, Ability.Constitution] },
};

const SidesList = [4, 6, 8, 10, 12];

/** Splits an average damage per attack into dice + bonus, roughly half dice and half bonus. */
export function damageDice(level: number, average: number): [number, number, number] {
  const count = level < 12 ? 1 : level < 35 ? 2 : level < 60 ? 3 : level < 85 ? 4 : 5;
  const target = (2 * (0.55 * average)) / count - 1;
  const sides = SidesList.reduce((best, s) => (Math.abs(s - target) < Math.abs(best - target) ? s : best), 4);
  const bonus = Math.max(0, Math.round(average - (count * (sides + 1)) / 2));
  return [count, sides, bonus];
}

/** Sets a creature's stats from its level, role, and whether it's a boss or an elite. */
export function statsFor(level: number, role: Role, boss: boolean, elite: boolean, attacks = 1) {
  const r = Roles[role];
  const lvl = level;
  let hp = Curve.hp(lvl) * r.hp;
  let ac = Curve.ac(lvl) + r.ac;
  let toHit = Curve.toHit(lvl) + r.toHit;
  let dps = Curve.dps(lvl) * r.dps;
  let save = Curve.save(lvl) + r.save;
  if (boss) {
    hp *= BossScale.hp; ac += BossScale.ac; toHit += BossScale.toHit; dps *= BossScale.dps; save += BossScale.save;
  }
  if (elite) {
    hp *= EliteScale.hp; ac += EliteScale.ac; toHit += EliteScale.toHit; dps *= EliteScale.dps; save += EliteScale.save;
  }
  const seconds = r.seconds;
  const perAttack = (dps * seconds) / Math.max(1, attacks);
  const [diceCount, diceSides, damageBonus] = damageDice(lvl, perAttack);
  return {
    hitpoints: Math.max(5, Math.round(hp)), armorClass: Math.round(ac), toHit: Math.round(toHit), attackSeconds: seconds,
    diceCount, diceSides, damageBonus, saveBonus: Math.max(0, Math.round(save)),
  };
}

/** Applies the bestiary to every creature. Unknown creatures (none today) keep their hand-set stats. */
export function applyBestiary(c: GameContent): void {
  for (const m of c.monsters.all) {
    const e = Bestiary[m.eliteOf ?? m.id];
    if (!e) continue;
    m.role = e.role;
    m.attackType = e.attack;
    m.vulnerable = [...(e.vuln ?? [])];
    m.resistant = [...(e.res ?? [])];
    m.immune = [...(e.imm ?? [])];
    const multi = m.findAbility(MonsterAbilityKind.Multiattack);
    Object.assign(m, statsFor(m.level, e.role, m.isBoss, !!m.eliteOf, multi ? multi.value : 1));
    if (e.dot) {
      // The bestiary's lingering wound replaces any older poison-style ability.
      m.abilities = m.abilities.filter(a => a.kind !== MonsterAbilityKind.Poison);
      const [name, chance, count, sides, seconds, save, type] = e.dot;
      m.abilities.push(new MonsterAbility({
        kind: MonsterAbilityKind.Poison, dot: type ?? e.attack, name, chance, diceCount: count, diceSides: sides, seconds, save,
        dc: 10 + Math.floor(m.level / 6) + (m.eliteOf ? 2 : 0),
      }));
    }
  }
}

/** For the wiki and tests: the role and its stats for a creature. */
export function roleOf(m: MonsterDef): RoleDef {
  return Roles[m.role];
}
