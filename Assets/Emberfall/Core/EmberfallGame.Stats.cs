using System;

namespace Emberfall.Core
{
    /// <summary>
    /// Everything derived from abilities, gear, the passive tree and prestige.
    /// Each ability modifier gives one combat stat and one idle/skilling stat (see AbilityInfo).
    /// Combat stats are shown now and will drive the combat module.
    /// </summary>
    public sealed partial class EmberfallGame
    {
        public const double BaseOfflineHours = 8;
        public const double OfflineHoursPerEndurance = 0.5;
        public const double BaseRareFindChance = 1.0 / 400.0;
        public const double BaseGemChance = 1.0 / 60.0;

        // ------------------------------------------------------------------ abilities

        public int EquipmentBonus(Ability a)
        {
            int bonus = 0;
            foreach (var def in Equipment.Worn()) bonus += def.Bonus(a);
            return bonus;
        }

        public int EffectiveScore(Ability a) => Character.BaseScore(a) + EquipmentBonus(a) + PassiveInt((PassiveStat)(int)a);

        /// <summary>Total of a stat from allocated passive nodes.</summary>
        public double Passive(PassiveStat s) => Tree.Value(s);
        public int PassiveInt(PassiveStat s) => (int)Math.Round(Tree.Value(s));

        static PassiveStat StyleDamageStat(CombatStyle style)
        {
            switch (style)
            {
                case CombatStyle.Ranged: return PassiveStat.ArcheryDamage;
                case CombatStyle.Magic: return PassiveStat.SpellDamage;
                default: return PassiveStat.MeleeDamage;
            }
        }

        /// <summary>Multiplier on all damage you deal: passives, Glass Cannon and Hunter's Mark.</summary>
        public double DamageMultiplier => (1 + Passive(PassiveStat.DamagePct))
                                          * (Tree.Has(PassiveStat.KsGlassCannon) ? 1.4 : 1)
                                          * (IsActive(ActiveSkills.HuntersMark) ? 1.2 : 1);

        public int Mod(Ability a) => AbilityInfo.Modifier(EffectiveScore(a));

        int GearDefense()
        {
            int total = 0;
            foreach (var def in Equipment.Worn()) total += def.Defense;
            return total;
        }

        // ------------------------------------------------------------------ combat stats (D&D-style)

        /// <summary>D&amp;D-style proficiency bonus from a combat skill level: +2 at level 1, +1 per 10 levels.</summary>
        public static int Proficiency(int skillLevel) => 2 + skillLevel / 10;

        /// <summary>Hit points: 40 + 4 per character level + 3 per Defense level + 10 per CON and 5 per END modifier.</summary>
        public int MaxHitpoints => Math.Max(10, (int)Math.Round(
            (40 + 4 * Character.Level + 5 * (Skills.Level(SkillId.Vitality) - 1) + 10 * Mod(Ability.Constitution) + 5 * Mod(Ability.Endurance))
            * (1 + Passive(PassiveStat.MaxHpPct)) * (Tree.Has(PassiveStat.KsGlassCannon) ? 0.75 : 1)));

        /// <summary>Mana for spells: 20 + 3 per Magic level + 10 per INT modifier.</summary>
        public int MaxMana => Math.Max(10, (int)Math.Round(
            (20 + 3 * Skills.Level(SkillId.Magic) + 10 * Mod(Ability.Intelligence)) * (1 + Passive(PassiveStat.ManaPct))
            * (Tree.Has(PassiveStat.KsArcaneOverflow) ? 2 : 1) * (Tree.Has(PassiveStat.KsGracefulPlate) ? 0.85 : 1)));

        /// <summary>Mana regained per second: 0.5 + 0.03 per Magic level + 0.25 per WIS modifier.</summary>
        public double ManaRegen => Math.Max(0.2, 0.5 + 0.03 * Skills.Level(SkillId.Magic) + 0.25 * Mod(Ability.Wisdom) + Passive(PassiveStat.ManaRegen));

        /// <summary>Heaviest armour category worn.</summary>
        public ArmourWeight HeaviestArmour
        {
            get
            {
                var w = ArmourWeight.None;
                foreach (var def in Equipment.Worn()) if (def.Weight > w) w = def.Weight;
                return w;
            }
        }

        /// <summary>Pieces of heavy (metal) armour worn. Each costs -1 to spell attacks and spell save DC.</summary>
        public int HeavyArmourPieces
        {
            get
            {
                if (Tree.Has(PassiveStat.KsGracefulPlate)) return 0;
                int n = 0;
                foreach (var def in Equipment.Worn()) if (def.Weight == ArmourWeight.Heavy) n++;
                return n;
            }
        }

        /// <summary>Most DEX can add to AC: +3 in robes or no armour, +2 in leathers, 0 in any heavy armour.</summary>
        public int DexCapForAC
        {
            get
            {
                if (Tree.Has(PassiveStat.KsGracefulPlate)) return 3;
                switch (HeaviestArmour)
                {
                    case ArmourWeight.Heavy: return 0;
                    case ArmourWeight.Medium: return 2;
                    default: return 3;
                }
            }
        }

        /// <summary>Armor Class: 10 + DEX modifier (capped by armour) + gear defense / 6 + Defense level / 10 + passives.</summary>
        public int ArmorClass => 10 + Math.Min(DexCapForAC, Mod(Ability.Dexterity)) + GearDefense() / 6
                                 + Skills.Level(SkillId.Defense) / 10 + PassiveInt(PassiveStat.ArmorClass);

        /// <summary>Saving throw bonus: ability modifier + Defense proficiency.</summary>
        public int SaveBonus(Ability a) => Mod(a) + Proficiency(Skills.Level(SkillId.Defense)) + PassiveInt(PassiveStat.SavingThrows);

        public ItemDef Weapon => Equipment.GetDef(EquipSlot.MainHand);

        /// <summary>Your weapon decides your style: bows are Archery, staffs are Magic, anything else is Melee.</summary>
        public CombatStyle Style
        {
            get
            {
                var w = Weapon;
                return w == null || w.Style == CombatStyle.None ? CombatStyle.Melee : w.Style;
            }
        }

        int StyleLevel(CombatStyle style) => Skills.Level(CombatStyles.Skill(style));

        /// <summary>Attack roll bonus: proficiency + ability modifier + weapon tier.</summary>
        public int ToHit(CombatStyle style)
        {
            var w = Weapon;
            int weaponTier = w != null && w.Style == style ? w.Tier : 0;
            int bonus = Proficiency(StyleLevel(style)) + Mod(CombatStyles.GoverningAbility(style)) + weaponTier
                        + PassiveInt(PassiveStat.AccuracyAll);
            if (style == CombatStyle.Magic) bonus -= HeavyArmourPieces;
            return bonus;
        }

        /// <summary>Flat damage bonus: ability modifier + style level / 10 + (gear power of this style) / 4.</summary>
        public int DamageBonus(CombatStyle style)
        {
            int power = 0;
            foreach (var def in Equipment.Worn())
            {
                bool matches = style == CombatStyle.Magic ? def.Style == CombatStyle.Magic
                             : style == CombatStyle.Ranged ? def.Ranged
                             : !def.Ranged && def.Style != CombatStyle.Magic;
                if (matches) power += def.Attack;
            }
            int damageLevel = style == CombatStyle.Melee ? Skills.Level(SkillId.Strength) : StyleLevel(style);
            return Mod(CombatStyles.GoverningAbility(style)) + damageLevel / 10 + power / 4 + PassiveInt(StyleDamageStat(style));
        }

        /// <summary>Spell save DC: 8 + proficiency + INT modifier.</summary>
        public int SpellSaveDC => 8 + Proficiency(Skills.Level(SkillId.Magic)) + Mod(Ability.Intelligence) - HeavyArmourPieces
                                  + PassiveInt(PassiveStat.SpellDC);

        public int MeleePower => DamageBonus(CombatStyle.Melee);
        public int RangedPower => DamageBonus(CombatStyle.Ranged);
        public int MagicPower => DamageBonus(CombatStyle.Magic);

        /// <summary>Old name for the melee attack bonus.</summary>
        public int AttackRating => ToHit(CombatStyle.Melee);

        public int DefenseRating => ArmorClass;
        public int MagicDefense => Math.Max(0, 2 * Mod(Ability.Wisdom));

        public double DamageReduction => Clamp(0.01 * Mod(Ability.Constitution) + Passive(PassiveStat.DamageReduction), 0, 0.5);

        /// <summary>Chance to dodge an attack outright before the monster rolls (Agility).</summary>
        public double Evasion => Tree.Has(PassiveStat.KsUnwavering) ? 0
            : Clamp(0.02 * Mod(Ability.Agility) + Passive(PassiveStat.Evasion) + (IsActive(ActiveSkills.Shadowstep) ? 0.3 : 0), 0, 0.6);

        public double AttackSpeed => Math.Max(0.5, 1 + 0.03 * Mod(Ability.Agility) + Passive(PassiveStat.AttackSpeed));

        /// <summary>
        /// Critical range, D&amp;D Champion style: a natural 20 always crits, and each Perception modifier
        /// above 0 widens it by one (19-20, 18-20...), up to 16-20.
        /// </summary>
        public int CritRange => Math.Max(1, Math.Min(5, 1 + Mod(Ability.Perception)));

        public double CritChance => CritRange * 0.05;
        public double CritDamage => Math.Max(1.5, 2.0 + 0.1 * Mod(Ability.Luck) + Passive(PassiveStat.CritDamage));

        /// <summary>RuneScape-style combat level from your best attack style, Defense and character level.</summary>
        public int CombatLevel
        {
            get
            {
                int melee = (Skills.Level(SkillId.Attack) + Skills.Level(SkillId.Strength)) / 2;
                int best = Math.Max(melee, Math.Max(Skills.Level(SkillId.Archery), Skills.Level(SkillId.Magic)));
                return Math.Max(1, (best + Skills.Level(SkillId.Defense) + Skills.Level(SkillId.Vitality)) / 3 + Character.Level / 4);
            }
        }

        // ------------------------------------------------------------------ idle / skilling stats

        /// <summary>
        /// Speed multiplier for a skill: +4% per modifier of its governing ability, +1.5% per Agility
        /// modifier, plus Swift Hands (gathering) or Artisan (production). Never below half speed.
        /// </summary>
        public double SkillSpeed(SkillId skill)
        {
            double speed = 1 + 0.04 * Mod(SkillInfo.GoverningAbility(skill)) + 0.015 * Mod(Ability.Agility);
            if (SkillInfo.Category(skill) == SkillCategory.Gathering)
            {
                speed += Passive(PassiveStat.GatherSpeed);
                if (Tree.Has(PassiveStat.KsPatientGatherer)) speed -= 0.2;
            }
            else if (SkillInfo.Category(skill) == SkillCategory.Production)
            {
                speed += Passive(PassiveStat.ProductionSpeed);
                if (Tree.Has(PassiveStat.KsMasterArtisan)) speed -= 0.15;
                if (IsActive(ActiveSkills.ArtisansFocus)) speed += 0.5;
            }
            return Math.Max(0.5, speed);
        }

        public double XpMultiplier => Math.Max(0.5, 1 + 0.03 * Mod(Ability.Wisdom) + Passive(PassiveStat.XpPct)
                                                     + PrestigeXpBonusPerLevel * PrestigeLevel);

        public double BonusYieldChance => IsActive(ActiveSkills.BountifulHarvest) ? 1.0
            : Math.Max(0, 0.02 * Mod(Ability.Luck) + Passive(PassiveStat.YieldChance) + (Tree.Has(PassiveStat.KsPatientGatherer) ? 0.25 : 0));
        public double ConservationChance => Math.Min(0.75, Math.Max(0, 0.02 * Mod(Ability.Luck) + Passive(PassiveStat.SaveMaterials)
                                                                     + (Tree.Has(PassiveStat.KsMasterArtisan) ? 0.25 : 0)));

        /// <summary>Chance per gathering action to find that skill's rare trinket.</summary>
        public double RareFindChance => BaseRareFindChance * Math.Max(0.25, 1 + 0.15 * Mod(Ability.Perception)) * (1 + Passive(PassiveStat.RareFind));

        /// <summary>Chance per Mining action to find an uncut gem (Perception raises it).</summary>
        public double GemChance => BaseGemChance * Math.Max(0.25, 1 + 0.15 * Mod(Ability.Perception)) * (1 + Passive(PassiveStat.RareFind));

        public double OfflineCapSeconds => Math.Max(4, BaseOfflineHours + OfflineHoursPerEndurance * Mod(Ability.Endurance) + Passive(PassiveStat.OfflineHours)) * 3600;

        static double Clamp(double v, double min, double max) => v < min ? min : (v > max ? max : v);
    }
}
