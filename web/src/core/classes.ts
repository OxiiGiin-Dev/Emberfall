// Classes and ancestries: a build choice for the whole game. A class grants features as your character levels up;
// an ancestry gives traits from the start. Both use the same bonus kinds as the house and pets, plus a few special rules.
import { SkillId } from "./basics";
import { PassiveStat } from "./feats";
import type { HouseBonus } from "./house";

export interface Feature { level: number; name: string; text: string; bonuses: HouseBonus[] }
export interface ClassDef { id: string; name: string; primary: string; description: string; features: Feature[] }
export interface AncestryDef { id: string; name: string; description: string; traits: { name: string; text: string; bonuses: HouseBonus[] }[] }

const P = PassiveStat;
const stat = (s: PassiveStat, value: number): HouseBonus => ({ kind: "stat", stat: s, value });
const speed = (skill: SkillId, value: number): HouseBonus => ({ kind: "skillSpeed", skill, value });
const xp = (skill: SkillId, value: number): HouseBonus => ({ kind: "skillXp", skill, value });
const ft = (level: number, name: string, text: string, ...bonuses: HouseBonus[]): Feature => ({ level, name, text, bonuses });

export const Classes: readonly ClassDef[] = [
  { id: "fighter", name: "Fighter", primary: "Strength or Dexterity", description: "A master of arms and armour: steady, tough and hard to stop.", features: [
    ft(1, "Fighting Style", "+1 Armor Class and +1 melee damage.", stat(P.ArmorClass, 1), stat(P.MeleeDamage, 1)),
    ft(5, "Second Wind", "+20% HP regeneration in combat.", stat(P.HpRegenPct, 0.2)),
    ft(10, "Extra Attack", "+12% attack speed.", stat(P.AttackSpeed, 0.12)),
    ft(20, "Indomitable", "+2 to saving throws.", stat(P.SavingThrows, 2)),
    ft(40, "Improved Critical", "+30% critical damage.", stat(P.CritDamage, 0.3)),
    ft(60, "Survivor", "+10% maximum HP.", stat(P.MaxHpPct, 0.1)),
  ] },
  { id: "rogue", name: "Rogue", primary: "Dexterity", description: "Quick, sly and precise: strikes where it hurts and is never where the blow lands.", features: [
    ft(1, "Sneak Attack", "+6% damage and +1 to hit.", stat(P.DamagePct, 0.06), stat(P.AccuracyAll, 1)),
    ft(5, "Cunning Action", "+4% dodge chance.", stat(P.Evasion, 0.04)),
    ft(10, "Expertise", "+10% Thieving and Agility speed.", speed(SkillId.Thieving, 0.1), speed(SkillId.Agility, 0.1)),
    ft(20, "Uncanny Dodge", "+5% damage reduction.", stat(P.DamageReduction, 0.05)),
    ft(40, "Reliable Talent", "+10% gold found and +5% drop chance.", stat(P.GoldFind, 0.1), stat(P.DropChance, 0.05)),
    ft(60, "Elusive", "+5% more dodge chance.", stat(P.Evasion, 0.05)),
  ] },
  { id: "wizard", name: "Wizard", primary: "Intelligence", description: "A scholar of the arcane: devastating spells, and a mind for sigils.", features: [
    ft(1, "Arcane Recovery", "+20% maximum mana and +0.3 mana per second.", stat(P.ManaPct, 0.2), stat(P.ManaRegen, 0.3)),
    ft(5, "Sculpt Spells", "+2 spell damage.", stat(P.SpellDamage, 2)),
    ft(10, "Arcane Tradition", "+10% Sigilcraft speed and XP.", speed(SkillId.Sigilcraft, 0.1), xp(SkillId.Sigilcraft, 0.1)),
    ft(20, "Potent Cantrips", "+1 spell save DC.", stat(P.SpellDC, 1)),
    ft(40, "Empowered Evocation", "+3 spell damage.", stat(P.SpellDamage, 3)),
    ft(60, "Overchannel", "+8% damage.", stat(P.DamagePct, 0.08)),
  ] },
  { id: "cleric", name: "Cleric", primary: "Wisdom", description: "A servant of the gods: heals, wards and turns the restless dead.", features: [
    ft(1, "Divine Domain", "Blessings cost 20% less prayer.", { kind: "prayerDrain", value: 0.2 }),
    ft(5, "Channel Divinity", "Heal 2% of your max HP on every kill.", stat(P.HealOnKill, 0.02)),
    ft(10, "Blessed Healer", "+10% Prayer XP and +30% HP regeneration.", xp(SkillId.Prayer, 0.1), stat(P.HpRegenPct, 0.3)),
    ft(20, "Divine Strike", "+5% damage.", stat(P.DamagePct, 0.05)),
    ft(40, "Aura of Warding", "+2 to saving throws and +4% damage reduction.", stat(P.SavingThrows, 2), stat(P.DamageReduction, 0.04)),
    ft(60, "Divine Intervention", "+10% maximum HP.", stat(P.MaxHpPct, 0.1)),
  ] },
  { id: "ranger", name: "Ranger", primary: "Dexterity and Wisdom", description: "A hunter of the wilds: deadly with a bow, at home among beasts.", features: [
    ft(1, "Favoured Enemy", "+2 archery damage.", stat(P.ArcheryDamage, 2)),
    ft(5, "Natural Explorer", "+10% Hunter and Fishing speed.", speed(SkillId.Hunter, 0.1), speed(SkillId.Fishing, 0.1)),
    ft(10, "Hunter's Mark", "+1 to hit and +10% critical damage.", stat(P.AccuracyAll, 1), stat(P.CritDamage, 0.1)),
    ft(20, "Land's Stride", "+4% dodge chance and +10% Woodcutting speed.", stat(P.Evasion, 0.04), speed(SkillId.Woodcutting, 0.1)),
    ft(40, "Volley", "+3 archery damage.", stat(P.ArcheryDamage, 3)),
    ft(60, "Foe Slayer", "+8% damage.", stat(P.DamagePct, 0.08)),
  ] },
  { id: "paladin", name: "Paladin", primary: "Strength and Charisma", description: "A holy knight: heavy armour, a righteous blade and an aura that shields.", features: [
    ft(1, "Divine Sense", "+1 Armor Class and +1 to saving throws.", stat(P.ArmorClass, 1), stat(P.SavingThrows, 1)),
    ft(5, "Lay on Hands", "Heal 1% of your max HP on every kill and +15% HP regeneration.", stat(P.HealOnKill, 0.01), stat(P.HpRegenPct, 0.15)),
    ft(10, "Divine Smite", "+2 melee damage.", stat(P.MeleeDamage, 2)),
    ft(20, "Aura of Protection", "+2 more to saving throws.", stat(P.SavingThrows, 2)),
    ft(40, "Aura of Courage", "+5% damage reduction.", stat(P.DamageReduction, 0.05)),
    ft(60, "Holy Avenger", "+8% maximum HP and +5% damage.", stat(P.MaxHpPct, 0.08), stat(P.DamagePct, 0.05)),
  ] },
];

export const Ancestries: readonly AncestryDef[] = [
  { id: "human", name: "Human", description: "Adaptable and ambitious, at home anywhere.", traits: [
    { name: "Versatile", text: "+1 to Strength, Dexterity, Constitution, Intelligence, Wisdom and Charisma.",
      bonuses: [P.Strength, P.Dexterity, P.Constitution, P.Intelligence, P.Wisdom, P.Charisma].map(s => stat(s, 1)) },
    { name: "Quick learner", text: "+3% XP in every skill.", bonuses: [stat(P.XpPct, 0.03), stat(P.CombatXpPct, 0.03)] },
  ] },
  { id: "dwarf", name: "Dwarf", description: "Stout folk of stone and forge, hard to kill and harder to poison.", traits: [
    { name: "Dwarven toughness", text: "+2 Constitution and +3% damage reduction.", bonuses: [stat(P.Constitution, 2), stat(P.DamageReduction, 0.03)] },
    { name: "Stonecunning", text: "+8% Mining and Smithing speed.", bonuses: [speed(SkillId.Mining, 0.08), speed(SkillId.Smithing, 0.08)] },
    { name: "Dwarven resilience", text: "Poison damage over time on you is halved.", bonuses: [] },
  ] },
  { id: "elf", name: "Elf", description: "Graceful and keen-eyed, with old magic in their blood.", traits: [
    { name: "Keen senses", text: "+2 Dexterity and +1 Perception.", bonuses: [stat(P.Dexterity, 2), stat(P.Perception, 1)] },
    { name: "Fey ancestry", text: "You can't be charmed.", bonuses: [] },
    { name: "Elven training", text: "+1 archery damage and +1 spell damage.", bonuses: [stat(P.ArcheryDamage, 1), stat(P.SpellDamage, 1)] },
  ] },
  { id: "halfling", name: "Halfling", description: "Small, cheerful and unreasonably lucky.", traits: [
    { name: "Lucky", text: "A natural 1 on an attack or saving throw is rerolled once.", bonuses: [] },
    { name: "Nimble", text: "+2 Luck and +1 Agility.", bonuses: [stat(P.Luck, 2), stat(P.Agility, 1)] },
    { name: "Light fingers", text: "+8% Thieving and Cooking speed.", bonuses: [speed(SkillId.Thieving, 0.08), speed(SkillId.Cooking, 0.08)] },
  ] },
  { id: "half_orc", name: "Half-orc", description: "Fierce and strong, and very hard to put down.", traits: [
    { name: "Mighty", text: "+2 Strength and +1 melee damage.", bonuses: [stat(P.Strength, 2), stat(P.MeleeDamage, 1)] },
    { name: "Relentless endurance", text: "Once per fight, a blow that would drop you to 0 HP leaves you at 1 instead.", bonuses: [] },
  ] },
  { id: "gnome", name: "Gnome", description: "Clever tinkerers with a gift for the arcane.", traits: [
    { name: "Gnome cunning", text: "+2 Intelligence and +1 to saving throws.", bonuses: [stat(P.Intelligence, 2), stat(P.SavingThrows, 1)] },
    { name: "Tinker", text: "+6% production speed.", bonuses: [stat(P.ProductionSpeed, 0.06)] },
  ] },
  { id: "tiefling", name: "Tiefling", description: "Touched by fire from somewhere below; charming, and hard to burn.", traits: [
    { name: "Infernal legacy", text: "+2 Charisma and +1 Intelligence.", bonuses: [stat(P.Charisma, 2), stat(P.Intelligence, 1)] },
    { name: "Hellish resistance", text: "Fire damage on you (breath, specials, burning) is reduced by a third.", bonuses: [] },
  ] },
];

/** Changing class (after the first choice) costs this much gold per character level, at least the minimum. */
export const ClassChangeCostPerLevel = 200;
export const ClassChangeMinimum = 2000;
/** Changing ancestry is a powerful spell: five times as much. */
export const AncestryChangeFactor = 5;
