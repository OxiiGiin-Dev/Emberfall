import { Ability, AbilityCount, AbilityInfo, CombatStyle, SkillId, SkillInfo } from "./basics";

/**
 * What a feat can change. The first ten match Ability one to one (flat ability score).
 * Percentages are fractions (0.04 = 4%). Trade-off flags (the epic feats) have value 1.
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

  // epic trade-offs
  KsUnwavering, KsGracefulPlate, KsGlassCannon, KsArcaneOverflow, KsVampiric,
  KsPatientGatherer, KsMasterArtisan, KsIronPurse,
}

export const PassiveStatCount = PassiveStat.KsIronPurse + 1;

export const PassiveStats = {
  isTradeOff: (s: PassiveStat) => s >= PassiveStat.KsUnwavering,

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
      case PassiveStat.OfflineHours: return "+" + Number(v.toFixed(1)) + " hours of offline progress";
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

export interface PassiveMod {
  stat: PassiveStat;
  value: number;
}

// ---------------------------------------------------------------------------- active abilities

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
  /** Needs a melee or ranged weapon (not a staff). */
  weaponOnly: boolean;
  /** Mana spent to use it. */
  mana: number;
  trigger: ActiveSkillTrigger;
}

/** Abilities granted by feats. They're used automatically; each can be switched to manual on the Combat tab. */
export const ActiveSkills = {
  // Old ids are kept so saved auto-use toggles still apply.
  BrutalStrike: "power_strike",
  Volley: "volley",
  PatientDefense: "shadowstep",
  ArcaneWard: "mana_shield",
  HuntersMark: "hunters_mark",
  ArtisansFocus: "artisans_focus",
  BountifulHarvest: "bountiful_harvest",
  BardicInspiration: "war_cry",
  SecondWind: "second_wind",
  ActionSurge: "action_surge",
  Rage: "rage",
  RecklessAttack: "reckless_attack",
  DivineSmite: "divine_smite",
  StunningStrike: "stunning_strike",
  LayOnHands: "lay_on_hands",
  SneakAttack: "sneak_attack",
  UncannyDodge: "uncanny_dodge",
  Shield: "shield",
  MistyStep: "misty_step",
  Hex: "hex",
  Bless: "bless",
  HealingWord: "healing_word",
  SpiritualWeapon: "spiritual_weapon",
  FaerieFire: "faerie_fire",
  Rend: "rend",
  Envenom: "envenom",
  Immolate: "immolate",

  get ids(): string[] {
    return [
      "second_wind", "lay_on_hands", "healing_word",
      "rage", "reckless_attack", "bless", "war_cry", "faerie_fire", "hunters_mark", "hex", "shield", "shadowstep",
      "uncanny_dodge", "mana_shield", "misty_step", "spiritual_weapon",
      "action_surge", "power_strike", "divine_smite", "stunning_strike", "sneak_attack", "volley", "rend", "envenom", "immolate",
      "artisans_focus", "bountiful_harvest",
    ];
  },

  get(id: string): ActiveSkillDef | null {
    const s = (name: string, cooldown: number, description: string, extra: Partial<ActiveSkillDef> = {}): ActiveSkillDef =>
      ({ id, name, cooldown, description, duration: 0, style: CombatStyle.None, weaponOnly: false, mana: 0, trigger: ActiveSkillTrigger.InCombat, ...extra });
    const low = ActiveSkillTrigger.LowHealth;
    switch (id) {
      // healing
      case "second_wind": return s("Second Wind", 60, "Heal 35% of your maximum HP. Used automatically below 40% HP.", { trigger: low });
      case "lay_on_hands": return s("Lay on Hands", 120, "Heal 5 HP per character level. Used automatically below 40% HP.", { trigger: low });
      case "healing_word": return s("Healing Word", 30, "Heal 2d4 + 3 per WIS modifier + half your Magic level. Costs 4 mana. Used automatically below 40% HP.", { trigger: low, mana: 4 });
      // buffs
      case "rage": return s("Rage", 60, "For 15 seconds: +2 melee damage (+1 per 30 Strength levels) and you take 30% less damage from attacks.", { duration: 15, style: CombatStyle.Melee });
      case "reckless_attack": return s("Reckless Attack", 25, "For 10 seconds your attack rolls have advantage, but the monster gets +3 to hit you.", { duration: 10, style: CombatStyle.Melee });
      case "bless": return s("Bless", 60, "For 20 seconds: +1d4 to your attack rolls and saving throws.", { duration: 20 });
      case "war_cry": return s("Bardic Inspiration", 30, "For 12 seconds you get +2 to hit and the monster gets -2 to hit.", { duration: 12 });
      case "faerie_fire": return s("Faerie Fire", 40, "Outline the monster in light: your attack rolls have advantage for 12 seconds.", { duration: 12, mana: 3 });
      case "hunters_mark": return s("Hunter's Mark", 30, "Mark your target: it takes +20% damage from you for 15 seconds.", { duration: 15 });
      case "hex": return s("Hex", 30, "For 15 seconds every hit (and every spell that lands) deals an extra 1d6 necrotic damage.", { duration: 15, mana: 2 });
      case "shield": return s("Shield", 30, "A shimmering barrier: +5 Armor Class for 8 seconds. Costs 3 mana.", { duration: 8, mana: 3 });
      case "shadowstep": return s("Patient Defense", 30, "+30% dodge chance for 8 seconds.", { duration: 8 });
      case "uncanny_dodge": return s("Uncanny Dodge", 40, "For 10 seconds, monster attacks that hit you deal half damage.", { duration: 10 });
      case "mana_shield": return s("Arcane Ward", 30, "For 12 seconds, damage you take drains mana instead of HP while you have mana.", { duration: 12, style: CombatStyle.Magic });
      case "misty_step": return s("Misty Step", 20, "Teleport a short way: the next monster attack within 10 seconds misses you. Costs 2 mana.", { duration: 10, mana: 2 });
      case "spiritual_weapon": return s("Spiritual Weapon", 45, "For 15 seconds a spectral weapon strikes after each of your attacks for 1d8 + WIS modifier + 1 per 10 Magic levels. Costs 5 mana.", { duration: 15, mana: 5 });
      // strikes
      case "action_surge": return s("Action Surge", 45, "Take two extra attacks (or casts) right away.");
      case "power_strike": return s("Brutal Strike", 10, "Your next melee attack gets +5 to hit and rolls its damage dice twice.", { style: CombatStyle.Melee });
      case "divine_smite": return s("Divine Smite", 12, "Your next melee hit deals an extra 2d8 radiant damage (+1d8 per 30 Attack levels). Costs 5 mana.", { style: CombatStyle.Melee, mana: 5 });
      case "stunning_strike": return s("Stunning Strike", 20, "Your next melee hit forces a save (DC 8 + Attack proficiency + WIS modifier). On a failure the monster loses its next 2 attacks.", { style: CombatStyle.Melee });
      case "sneak_attack": return s("Sneak Attack", 8, "Your next weapon hit deals an extra 1d6, plus 1d6 per 15 levels in that weapon's skill.", { weaponOnly: true });
      case "rend": return s("Rend", 15, "Your next melee hit tears a wound: 2 stacks of bleeding (1d6 + 1 per 20 Strength levels each, every 2s for 10s).", { style: CombatStyle.Melee });
      case "envenom": return s("Envenom", 40, "For 20 seconds half your weapon hits poison the target (2d4 + 1 per 15 levels every 2s for 12s; it can save).", { duration: 20, weaponOnly: true });
      case "immolate": return s("Immolate", 20, "Set your target ablaze: 2d6 + 1 per 10 Magic levels fire damage every 2s for 12s. Costs 4 mana.", { style: CombatStyle.Magic, mana: 4 });
      case "volley": return s("Volley", 14, "Loose three extra arrows at once, each with its own attack roll.", { style: CombatStyle.Ranged });
      // skilling
      case "artisans_focus": return s("Artisan's Focus", 180, "+50% production speed for 30 seconds.", { duration: 30, trigger: ActiveSkillTrigger.Production });
      case "bountiful_harvest": return s("Bountiful Harvest", 180, "Every gathering action yields double for 30 seconds.", { duration: 30, trigger: ActiveSkillTrigger.Gathering });
      default: return null;
    }
  },
};

// ---------------------------------------------------------------------------- feats

export enum FeatCategory {
  Martial,
  Skirmish,
  Spellcasting,
  Faith,
  Defense,
  General,
  Craft,
  Epic,
}

export const FeatCategories = {
  all: [FeatCategory.Martial, FeatCategory.Skirmish, FeatCategory.Spellcasting, FeatCategory.Faith, FeatCategory.Defense,
    FeatCategory.General, FeatCategory.Craft, FeatCategory.Epic],
  name(c: FeatCategory): string {
    switch (c) {
      case FeatCategory.Martial: return "Martial";
      case FeatCategory.Skirmish: return "Skirmish and archery";
      case FeatCategory.Spellcasting: return "Spellcasting";
      case FeatCategory.Faith: return "Faith and inspiration";
      case FeatCategory.Defense: return "Defense";
      case FeatCategory.General: return "General";
      case FeatCategory.Craft: return "Skilling and trade";
      case FeatCategory.Epic: return "Epic feats (big trade-offs)";
    }
  },
};

export interface FeatPrereqs {
  abilities?: [Ability, number][];
  skills?: [SkillId, number][];
  characterLevel?: number;
  feats?: string[];
}

export interface FeatDef {
  id: string;
  name: string;
  category: FeatCategory;
  /** Short flavour line. */
  flavour: string;
  mods: PassiveMod[];
  /** The ability this feat grants, if any. */
  activeSkillId: string | null;
  prereqs: FeatPrereqs;
}

export const FeatInfo = {
  /** Everything a feat does, one line per effect. */
  effects(f: FeatDef): string[] {
    const lines = f.mods.map(m => PassiveStats.describe(m.stat, m.value));
    if (f.activeSkillId) {
      const s = ActiveSkills.get(f.activeSkillId);
      if (s) lines.unshift(`Ability: ${s.description} Cooldown ${s.cooldown}s.`);
    }
    return lines;
  },

  prereqText(f: FeatDef, featName: (id: string) => string): string[] {
    const p = f.prereqs;
    const out: string[] = [];
    if (p.characterLevel) out.push(`Character level ${p.characterLevel}`);
    for (const [a, v] of p.abilities ?? []) out.push(`${AbilityInfo.shortName(a)} ${v}`);
    for (const [s, v] of p.skills ?? []) out.push(`${SkillInfo.name(s)} ${v}`);
    for (const id of p.feats ?? []) out.push(featName(id));
    return out;
  },
};

const S = PassiveStat;
const STR = Ability.Strength, DEX = Ability.Dexterity, CON = Ability.Constitution, INT = Ability.Intelligence,
  WIS = Ability.Wisdom, CHA = Ability.Charisma, PER = Ability.Perception, AGI = Ability.Agility, END = Ability.Endurance;

/** Every feat in the game, in the order the Feats tab lists them. */
export class FeatDatabase {
  readonly all: FeatDef[] = [];
  private readonly byId = new Map<string, FeatDef>();

  constructor() {
    const C = FeatCategory;
    const f = (id: string, name: string, category: FeatCategory, flavour: string, prereqs: FeatPrereqs,
      mods: [PassiveStat, number][] = [], activeSkillId: string | null = null) => {
      const def: FeatDef = { id, name, category, flavour, prereqs, activeSkillId, mods: mods.map(([stat, value]) => ({ stat, value })) };
      this.all.push(def);
      this.byId.set(id, def);
    };

    // Martial
    f("second_wind", "Second Wind", C.Martial, "Catch your breath mid-fight.", {}, [], ActiveSkills.SecondWind);
    f("action_surge", "Action Surge", C.Martial, "Push past your limits for a moment.", { characterLevel: 10 }, [], ActiveSkills.ActionSurge);
    f("brutal_strike", "Brutal Strike", C.Martial, "Throw your whole weight into one swing.", { abilities: [[STR, 13]] }, [], ActiveSkills.BrutalStrike);
    f("rage", "Rage", C.Martial, "A barbarian's fury.", { abilities: [[STR, 13]], skills: [[SkillId.Strength, 10]] }, [], ActiveSkills.Rage);
    f("reckless_attack", "Reckless Attack", C.Martial, "Abandon all caution.", { feats: ["rage"], skills: [[SkillId.Strength, 25]] }, [], ActiveSkills.RecklessAttack);
    f("great_weapon_master", "Great Weapon Master", C.Martial, "Heavy blows that trade accuracy for power.",
      { abilities: [[STR, 13]], skills: [[SkillId.Attack, 20]] }, [[S.MeleeDamage, 3], [S.AccuracyAll, -1]]);
    f("savage_attacker", "Savage Attacker", C.Martial, "Your critical hits are brutal.", {}, [[S.CritDamage, 0.25], [S.MeleeDamage, 1]]);
    f("martial_adept", "Martial Adept", C.Martial, "Trained in the manoeuvres of a battle master.", { skills: [[SkillId.Attack, 15]] }, [[S.AccuracyAll, 1], [S.CritDamage, 0.1]]);
    f("tavern_brawler", "Tavern Brawler", C.Martial, "You learned to fight where the ale flows.", {}, [[S.Strength, 1], [S.Constitution, 1]]);
    f("athlete", "Athlete", C.Martial, "Strong and quick on your feet.", {}, [[S.Strength, 1], [S.Agility, 1]]);
    f("veteran", "Veteran", C.Martial, "Every fight teaches you something.", { characterLevel: 20 }, [[S.CombatXpPct, 0.1]]);
    f("rend", "Rend", C.Martial, "Every cut is meant to bleed.", { abilities: [[STR, 13]], skills: [[SkillId.Attack, 20]] }, [], ActiveSkills.Rend);
    f("stunning_strike", "Stunning Strike", C.Martial, "A monk's precise blow.", { abilities: [[WIS, 13]], skills: [[SkillId.Attack, 30]] }, [], ActiveSkills.StunningStrike);

    // Skirmish and archery
    f("sneak_attack", "Sneak Attack", C.Skirmish, "Strike where it hurts.", { abilities: [[DEX, 13]] }, [], ActiveSkills.SneakAttack);
    f("envenom", "Envenom", C.Skirmish, "A drop of something nasty on every edge.", { abilities: [[DEX, 13]], skills: [[SkillId.Herblore, 20]] }, [], ActiveSkills.Envenom);
    f("volley", "Volley", C.Skirmish, "Fill the air with arrows.", { skills: [[SkillId.Archery, 20]] }, [], ActiveSkills.Volley);
    f("hunters_mark", "Hunter's Mark", C.Skirmish, "Your quarry can't hide.", { abilities: [[WIS, 11]] }, [], ActiveSkills.HuntersMark);
    f("sharpshooter", "Sharpshooter", C.Skirmish, "Long shots that hit hard.", { abilities: [[DEX, 13]], skills: [[SkillId.Archery, 20]] }, [[S.ArcheryDamage, 3], [S.AccuracyAll, -1]]);
    f("crossbow_expert", "Crossbow Expert", C.Skirmish, "Load and loose faster than anyone.", { skills: [[SkillId.Archery, 15]] }, [[S.AttackSpeed, 0.06], [S.ArcheryDamage, 1]]);
    f("uncanny_dodge", "Uncanny Dodge", C.Skirmish, "You roll with the blow.", { abilities: [[DEX, 13]], characterLevel: 10 }, [], ActiveSkills.UncannyDodge);
    f("patient_defense", "Patient Defense", C.Skirmish, "Step aside from every strike.", { abilities: [[AGI, 13]] }, [], ActiveSkills.PatientDefense);
    f("alert", "Alert", C.Skirmish, "Always ready, never surprised.", {}, [[S.AttackSpeed, 0.08], [S.Perception, 1]]);
    f("mobile", "Mobile", C.Skirmish, "Hard to pin down.", { abilities: [[AGI, 12]] }, [[S.Evasion, 0.06]]);
    f("skulker", "Skulker", C.Skirmish, "You find the gaps in any armour.", { abilities: [[DEX, 13]] }, [[S.CritDamage, 0.15], [S.Dexterity, 1]]);

    // Spellcasting
    f("shield", "Shield", C.Spellcasting, "An invisible barrier of force.", { skills: [[SkillId.Magic, 10]] }, [], ActiveSkills.Shield);
    f("immolate", "Immolate", C.Spellcasting, "Fire that clings.", { abilities: [[INT, 13]], skills: [[SkillId.Magic, 25]] }, [], ActiveSkills.Immolate);
    f("misty_step", "Misty Step", C.Spellcasting, "Vanish in silver mist.", { skills: [[SkillId.Magic, 25]] }, [], ActiveSkills.MistyStep);
    f("arcane_ward", "Arcane Ward", C.Spellcasting, "Your magic shields your body.", { abilities: [[INT, 13]], skills: [[SkillId.Magic, 20]] }, [], ActiveSkills.ArcaneWard);
    f("hex", "Hex", C.Spellcasting, "A warlock's curse.", { abilities: [[CHA, 12]] }, [], ActiveSkills.Hex);
    f("faerie_fire", "Faerie Fire", C.Spellcasting, "Outline your foe in dancing light.", { skills: [[SkillId.Magic, 15]] }, [], ActiveSkills.FaerieFire);
    f("war_caster", "War Caster", C.Spellcasting, "Spells come easily even in the thick of battle.", { abilities: [[INT, 13]] }, [[S.SpellDC, 1], [S.ManaPct, 0.15]]);
    f("elemental_adept", "Elemental Adept", C.Spellcasting, "Your spells burn hotter.", { skills: [[SkillId.Magic, 20]] }, [[S.SpellDamage, 2]]);
    f("keen_mind", "Keen Mind", C.Spellcasting, "A sharp and orderly mind.", {}, [[S.Intelligence, 1], [S.ManaPct, 0.1]]);
    f("fey_touched", "Fey Touched", C.Spellcasting, "The Feywild left its mark on you.", {}, [[S.Wisdom, 1], [S.ManaRegen, 0.5]]);
    f("spell_sniper", "Spell Sniper", C.Spellcasting, "Your spells find their mark.", { skills: [[SkillId.Magic, 30]] }, [[S.SpellDC, 1], [S.SpellDamage, 1], [S.CritDamage, 0.1]]);

    // Faith and inspiration
    f("divine_smite", "Divine Smite", C.Faith, "Channel holy power through your weapon.", { abilities: [[CHA, 13]], skills: [[SkillId.Attack, 15]] }, [], ActiveSkills.DivineSmite);
    f("lay_on_hands", "Lay on Hands", C.Faith, "A paladin's healing touch.", { abilities: [[CHA, 13]] }, [], ActiveSkills.LayOnHands);
    f("healing_word", "Healing Word", C.Faith, "A word of power that knits wounds.", { abilities: [[WIS, 13]] }, [], ActiveSkills.HealingWord);
    f("bless", "Bless", C.Faith, "Divine favour guides your hand.", { abilities: [[WIS, 12]] }, [], ActiveSkills.Bless);
    f("spiritual_weapon", "Spiritual Weapon", C.Faith, "A floating weapon of force fights beside you.", { abilities: [[WIS, 14]], skills: [[SkillId.Magic, 30]] }, [], ActiveSkills.SpiritualWeapon);
    f("bardic_inspiration", "Bardic Inspiration", C.Faith, "A rousing song or a cutting jeer.", { abilities: [[CHA, 13]] }, [], ActiveSkills.BardicInspiration);
    f("inspiring_leader", "Inspiring Leader", C.Faith, "People work harder around you.", { abilities: [[CHA, 13]] }, [[S.MaxHpPct, 0.1], [S.WorkerSpeed, 0.1]]);
    f("healer", "Healer", C.Faith, "You patch yourself up between fights.", {}, [[S.HealOnKill, 0.05], [S.HpRegenPct, 0.2]]);

    // Defense
    f("tough", "Tough", C.Defense, "Harder to bring down.", {}, [[S.MaxHpPct, 0.15]]);
    f("durable", "Durable", C.Defense, "You shake off wounds quickly.", {}, [[S.Constitution, 1], [S.HpRegenPct, 0.5]]);
    f("resilient", "Resilient", C.Defense, "Body and mind hold firm.", {}, [[S.Constitution, 1], [S.SavingThrows, 2]]);
    f("defensive_duelist", "Defensive Duelist", C.Defense, "Parry what you can't dodge.", { abilities: [[DEX, 13]] }, [[S.ArmorClass, 1], [S.Evasion, 0.03]]);
    f("shield_master", "Shield Master", C.Defense, "Your guard is never down.", { skills: [[SkillId.Defense, 15]] }, [[S.ArmorClass, 1], [S.SavingThrows, 1]]);
    f("medium_armor_master", "Medium Armor Master", C.Defense, "Leather and scale move with you.", { skills: [[SkillId.Defense, 20]] }, [[S.ArmorClass, 1], [S.Dexterity, 1]]);
    f("heavy_armor_master", "Heavy Armor Master", C.Defense, "Blows glance off your plate.", { abilities: [[STR, 13]], skills: [[SkillId.Defense, 30]] }, [[S.DamageReduction, 0.1]]);
    f("mage_slayer", "Mage Slayer", C.Defense, "Breath, venom and hexes find you ready.", { characterLevel: 15 }, [[S.SavingThrows, 3]]);
    f("sentinel", "Sentinel", C.Defense, "Nothing gets past you.", { skills: [[SkillId.Defense, 40]] }, [[S.ArmorClass, 2], [S.DamageReduction, 0.05]]);

    // General
    f("lucky", "Lucky", C.General, "Fortune smiles on you.", {}, [[S.Luck, 1], [S.DropChance, 0.15]]);
    f("observant", "Observant", C.General, "You notice what others miss.", {}, [[S.Perception, 1], [S.RareFind, 0.25]]);
    f("actor", "Actor", C.General, "Charm and a silver tongue.", {}, [[S.Charisma, 1], [S.SellPrice, 0.08]]);
    f("skilled", "Skilled", C.General, "A quick study in everything.", {}, [[S.XpPct, 0.05]]);
    f("treasure_hunter", "Treasure Hunter", C.General, "Coins seem to find you.", {}, [[S.GoldFind, 0.25], [S.DropChance, 0.05]]);
    f("tireless", "Tireless", C.General, "You keep working long after others rest.", { abilities: [[END, 12]] }, [[S.OfflineHours, 2], [S.Endurance, 1]]);

    // Skilling and trade
    f("crafter", "Crafter", C.Craft, "Quick, careful hands at the bench.", {}, [[S.ProductionSpeed, 0.08], [S.SaveMaterials, 0.05]]);
    f("wilderness_expert", "Wilderness Expert", C.Craft, "At home in field, forest and river.", {}, [[S.GatherSpeed, 0.08], [S.YieldChance, 0.05]]);
    f("prospector", "Prospector", C.Craft, "You can read a rock face.", { skills: [[SkillId.Mining, 20]] }, [[S.RareFind, 0.3], [S.YieldChance, 0.05]]);
    f("guild_connections", "Guild Connections", C.Craft, "You know the right merchants.", { abilities: [[CHA, 12]] }, [[S.SellPrice, 0.1], [S.WageReduction, 0.1]]);
    f("quartermaster", "Quartermaster", C.Craft, "Everything packed just so.", {}, [[S.ContainerCapacity, 0.25]]);
    f("artisans_focus", "Artisan's Focus", C.Craft, "Lose yourself in the work.", { skills: [[SkillId.Smithing, 20]] }, [], ActiveSkills.ArtisansFocus);
    f("bountiful_harvest", "Bountiful Harvest", C.Craft, "The land gives generously.", { skills: [[SkillId.Woodcutting, 20]] }, [], ActiveSkills.BountifulHarvest);

    // Epic trade-offs
    const epic = (id: string, name: string, flavour: string, stat: PassiveStat, extra: FeatPrereqs) =>
      f(id, name, C.Epic, flavour, { characterLevel: 30, ...extra }, [[stat, 1]]);
    epic("indomitable", "Indomitable", "Nothing moves you. Nothing.", S.KsUnwavering, { abilities: [[CON, 15]] });
    epic("arcane_armor", "Arcane Armor", "Steel and spell, in harmony.", S.KsGracefulPlate, { abilities: [[INT, 13], [STR, 13]] });
    epic("berserker", "Berserker", "All offence, no defence.", S.KsGlassCannon, { abilities: [[STR, 15]] });
    epic("wellspring", "Wellspring", "Magic floods through you.", S.KsArcaneOverflow, { abilities: [[INT, 15]] });
    epic("vampiric_touch", "Vampiric Touch", "Their life becomes yours.", S.KsVampiric, { abilities: [[CON, 13], [CHA, 13]] });
    epic("forager", "Forager", "Slow and thorough.", S.KsPatientGatherer, { abilities: [[PER, 13]] });
    epic("master_crafter", "Master Crafter", "Measure twice, cut once.", S.KsMasterArtisan, { abilities: [[INT, 13]] });
    epic("iron_purse", "Iron Purse", "Your workers do it for love. Mostly.", S.KsIronPurse, { abilities: [[CHA, 15]] });
  }

  get(id: string | null | undefined): FeatDef | null {
    if (!id) return null;
    return this.byId.get(id) ?? null;
  }

  /** The feat that grants an ability. */
  forActiveSkill(skillId: string): FeatDef | null {
    return this.all.find(f => f.activeSkillId === skillId) ?? null;
  }
}

/** The feats a character has taken, with their stat totals. */
export class FeatSet {
  private readonly ids: string[] = [];
  private readonly totals = new Array<number>(PassiveStatCount).fill(0);

  constructor(readonly db: FeatDatabase) {}

  get taken(): readonly string[] {
    return this.ids;
  }

  get count(): number {
    return this.ids.length;
  }

  hasFeat(id: string): boolean {
    return this.ids.includes(id);
  }

  value(s: PassiveStat): number {
    return this.totals[s];
  }

  has(flag: PassiveStat): boolean {
    return this.totals[flag] > 0;
  }

  add(id: string): boolean {
    if (!this.db.get(id) || this.ids.includes(id)) return false;
    this.ids.push(id);
    this.recalculate();
    return true;
  }

  remove(id: string): boolean {
    const i = this.ids.indexOf(id);
    if (i < 0) return false;
    this.ids.splice(i, 1);
    this.recalculate();
    return true;
  }

  clear(): void {
    this.ids.length = 0;
    this.recalculate();
  }

  /** Loads saved feat ids, skipping any that no longer exist. */
  load(ids: readonly string[] | undefined): void {
    this.ids.length = 0;
    for (const id of ids ?? []) if (this.db.get(id) && !this.ids.includes(id)) this.ids.push(id);
    this.recalculate();
  }

  private recalculate(): void {
    this.totals.fill(0);
    for (const id of this.ids) for (const m of this.db.get(id)!.mods) this.totals[m.stat] += m.value;
  }
}
