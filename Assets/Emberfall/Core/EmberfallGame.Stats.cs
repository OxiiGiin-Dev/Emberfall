using System;

namespace Emberfall.Core
{
    /// <summary>
    /// Everything derived from abilities, gear, talents and prestige.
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

        public int EffectiveScore(Ability a) => Character.BaseScore(a) + EquipmentBonus(a);

        public int Mod(Ability a) => AbilityInfo.Modifier(EffectiveScore(a));

        int GearAttack(bool ranged)
        {
            int total = 0;
            foreach (var def in Equipment.Worn()) if (def.Ranged == ranged) total += def.Attack;
            return total;
        }

        int GearDefense()
        {
            int total = 0;
            foreach (var def in Equipment.Worn()) total += def.Defense;
            return total;
        }

        // ------------------------------------------------------------------ combat stats

        public int MaxHitpoints => Math.Max(10, 50 + 5 * (Character.Level - 1) + 10 * Mod(Ability.Constitution));
        public int MeleePower => Math.Max(0, GearAttack(false) + 2 * Mod(Ability.Strength));
        public int RangedPower => Math.Max(0, GearAttack(true) + 2 * Mod(Ability.Dexterity));
        public int MagicPower => Math.Max(0, 2 * Mod(Ability.Intelligence));

        /// <summary>Old name for <see cref="MeleePower"/>.</summary>
        public int AttackRating => MeleePower;

        public int DefenseRating => Math.Max(0, GearDefense() + 2 * Mod(Ability.Endurance));
        public int MagicDefense => Math.Max(0, 2 * Mod(Ability.Wisdom));

        public double Accuracy => Clamp(0.75 + 0.02 * Mod(Ability.Dexterity), 0.5, 0.99);
        public double DamageReduction => Clamp(0.01 * Mod(Ability.Constitution), 0, 0.5);
        public double Evasion => Clamp(0.05 + 0.02 * Mod(Ability.Agility), 0, 0.6);
        public double AttackSpeed => Math.Max(0.5, 1 + 0.03 * Mod(Ability.Agility));
        public double CritChance => Clamp(0.05 + 0.01 * Mod(Ability.Perception), 0, 0.75);
        public double CritDamage => Math.Max(1.25, 1.5 + 0.05 * Mod(Ability.Luck));

        // ------------------------------------------------------------------ idle / skilling stats

        /// <summary>
        /// Speed multiplier for a skill: +4% per modifier of its governing ability, +1.5% per Agility
        /// modifier, plus Swift Hands (gathering) or Artisan (production). Never below half speed.
        /// </summary>
        public double SkillSpeed(SkillId skill)
        {
            double speed = 1 + 0.04 * Mod(SkillInfo.GoverningAbility(skill)) + 0.015 * Mod(Ability.Agility);
            speed += SkillInfo.Category(skill) == SkillCategory.Gathering
                ? Talents.Value(TalentId.SwiftHands)
                : Talents.Value(TalentId.Artisan);
            return Math.Max(0.5, speed);
        }

        public double XpMultiplier => Math.Max(0.5, 1 + 0.03 * Mod(Ability.Wisdom) + Talents.Value(TalentId.Scholar)
                                                     + PrestigeXpBonusPerLevel * PrestigeLevel);

        public double BonusYieldChance => Math.Max(0, 0.02 * Mod(Ability.Luck) + Talents.Value(TalentId.Prospector));
        public double ConservationChance => Math.Max(0, 0.02 * Mod(Ability.Luck) + Talents.Value(TalentId.Conservation));

        /// <summary>Chance per gathering action to find that skill's rare trinket.</summary>
        public double RareFindChance => BaseRareFindChance * Math.Max(0.25, 1 + 0.15 * Mod(Ability.Perception));

        /// <summary>Chance per Mining action to find an uncut gem (Perception raises it).</summary>
        public double GemChance => BaseGemChance * Math.Max(0.25, 1 + 0.15 * Mod(Ability.Perception));

        public double OfflineCapSeconds => Math.Max(4, BaseOfflineHours + OfflineHoursPerEndurance * Mod(Ability.Endurance)) * 3600;

        static double Clamp(double v, double min, double max) => v < min ? min : (v > max ? max : v);
    }
}
