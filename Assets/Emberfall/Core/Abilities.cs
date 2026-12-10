using System;

namespace Emberfall.Core
{
    /// <summary>The six D&amp;D-style ability scores.</summary>
    public enum Ability
    {
        Strength = 0,
        Dexterity = 1,
        Constitution = 2,
        Intelligence = 3,
        Wisdom = 4,
        Charisma = 5
    }

    public static class AbilityInfo
    {
        public const int Count = 6;

        public static readonly Ability[] All =
        {
            Ability.Strength, Ability.Dexterity, Ability.Constitution,
            Ability.Intelligence, Ability.Wisdom, Ability.Charisma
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
                default: return "?";
            }
        }

        public static string Effect(Ability a)
        {
            switch (a)
            {
                case Ability.Strength: return "Melee attack power";
                case Ability.Dexterity: return "Gathering speed, defense";
                case Ability.Constitution: return "Maximum hit points";
                case Ability.Intelligence: return "Production speed";
                case Ability.Wisdom: return "Bonus skill XP";
                case Ability.Charisma: return "Chance of bonus yield";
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
