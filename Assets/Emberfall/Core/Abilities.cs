using System;

namespace Emberfall.Core
{
    /// <summary>
    /// The ten ability scores. Enum values are save indices: append new ones at the end.
    /// Every ability gives one combat stat and one idle/skilling stat.
    /// </summary>
    public enum Ability
    {
        Strength = 0,
        Dexterity = 1,
        Constitution = 2,
        Intelligence = 3,
        Wisdom = 4,
        Charisma = 5,
        Perception = 6,
        Luck = 7,
        Agility = 8,
        Endurance = 9
    }

    public static class AbilityInfo
    {
        public const int Count = 10;

        /// <summary>Display order: body, mind, then fortune.</summary>
        public static readonly Ability[] All =
        {
            Ability.Strength, Ability.Dexterity, Ability.Agility, Ability.Constitution, Ability.Endurance,
            Ability.Intelligence, Ability.Wisdom, Ability.Perception, Ability.Charisma, Ability.Luck
        };

        public static string ShortName(Ability a)
        {
            switch (a)
            {
                case Ability.Strength: return "STR";
                case Ability.Dexterity: return "DEX";
                case Ability.Constitution: return "CON";
                case Ability.Intelligence: return "INT";
                case Ability.Wisdom: return "WIS";
                case Ability.Charisma: return "CHA";
                case Ability.Perception: return "PER";
                case Ability.Luck: return "LCK";
                case Ability.Agility: return "AGI";
                case Ability.Endurance: return "END";
                default: return "?";
            }
        }

        /// <summary>Combat effect, per +1 modifier.</summary>
        public static string CombatEffect(Ability a)
        {
            switch (a)
            {
                case Ability.Strength: return "+2 melee power";
                case Ability.Dexterity: return "+2 ranged power, +2% accuracy";
                case Ability.Constitution: return "+10 hit points, +1% damage reduction";
                case Ability.Intelligence: return "+2 magic power";
                case Ability.Wisdom: return "+2 magic defense";
                case Ability.Charisma: return "-";
                case Ability.Perception: return "+1% critical chance";
                case Ability.Luck: return "+5% critical damage";
                case Ability.Agility: return "+3% attack speed, +2% evasion";
                case Ability.Endurance: return "+2 defense";
                default: return "";
            }
        }

        /// <summary>Idle/skilling effect, per +1 modifier.</summary>
        public static string IdleEffect(Ability a)
        {
            switch (a)
            {
                case Ability.Strength: return "+4% Mining speed";
                case Ability.Dexterity: return "+4% Fletching speed";
                case Ability.Constitution: return "+4% Woodcutting speed";
                case Ability.Intelligence: return "+4% Smithing speed";
                case Ability.Wisdom: return "+3% XP on all skills, +4% Cooking speed";
                case Ability.Charisma: return "+4% Crafting speed, +2% sell prices, -3% wages, +3% worker speed";
                case Ability.Perception: return "+4% Fishing speed, +15% rare-find chance";
                case Ability.Luck: return "+2% double yield, +2% save materials";
                case Ability.Agility: return "+1.5% speed on every skill";
                case Ability.Endurance: return "+30 min offline-progress cap";
                default: return "";
            }
        }

        /// <summary>Standard D&amp;D modifier: floor((score - 10) / 2).</summary>
        public static int Modifier(int score)
        {
            return (int)Math.Floor((score - 10) / 2.0);
        }

        public static string FormatModifier(int mod)
        {
            return mod >= 0 ? "+" + mod : mod.ToString();
        }
    }
}
