using System;

namespace Emberfall.Core
{
    public enum SkillId
    {
        Mining = 0,
        Woodcutting = 1,
        Fishing = 2,
        Smithing = 3,
        Fletching = 4,
        Cooking = 5,
        Crafting = 6,
        /// <summary>Melee accuracy (was "Melee" before save version 6).</summary>
        Attack = 7,
        Archery = 8,
        Magic = 9,
        Defense = 10,
        /// <summary>Melee damage.</summary>
        Strength = 11,
        /// <summary>Hit points. Always gets 25% of combat XP.</summary>
        Vitality = 12
    }

    public enum SkillCategory
    {
        Gathering,
        Production,
        Combat
    }

    public static class SkillInfo
    {
        public const int Count = 13;

        public static readonly SkillId[] All =
        {
            SkillId.Attack, SkillId.Strength, SkillId.Defense, SkillId.Archery, SkillId.Magic, SkillId.Vitality,
            SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing,
            SkillId.Smithing, SkillId.Fletching, SkillId.Cooking, SkillId.Crafting
        };

        public static string Name(SkillId s) => s.ToString();

        public static SkillCategory Category(SkillId s)
        {
            switch (s)
            {
                case SkillId.Mining:
                case SkillId.Woodcutting:
                case SkillId.Fishing:
                    return SkillCategory.Gathering;
                case SkillId.Attack:
                case SkillId.Strength:
                case SkillId.Archery:
                case SkillId.Magic:
                case SkillId.Defense:
                case SkillId.Vitality:
                    return SkillCategory.Combat;
                default:
                    return SkillCategory.Production;
            }
        }

        /// <summary>The ability whose modifier speeds this skill up (+4% per modifier).</summary>
        public static Ability GoverningAbility(SkillId s)
        {
            switch (s)
            {
                case SkillId.Mining: return Ability.Strength;
                case SkillId.Woodcutting: return Ability.Constitution;
                case SkillId.Fishing: return Ability.Perception;
                case SkillId.Smithing: return Ability.Intelligence;
                case SkillId.Fletching: return Ability.Dexterity;
                case SkillId.Cooking: return Ability.Wisdom;
                case SkillId.Crafting: return Ability.Charisma;
                case SkillId.Attack: return Ability.Strength;
                case SkillId.Strength: return Ability.Strength;
                case SkillId.Vitality: return Ability.Constitution;
                case SkillId.Archery: return Ability.Dexterity;
                case SkillId.Magic: return Ability.Intelligence;
                case SkillId.Defense: return Ability.Endurance;
                default: return Ability.Agility;
            }
        }

        public static string Description(SkillId s)
        {
            switch (s)
            {
                case SkillId.Mining: return "Mine ore and coal for smithing. Better pickaxes open richer rocks, and you'll sometimes find uncut gems.";
                case SkillId.Woodcutting: return "Chop logs for fletching. Better hatchets fell tougher trees.";
                case SkillId.Fishing: return "Catch fish to cook. Better gear reaches deeper water.";
                case SkillId.Smithing: return "Smelt ingots and forge tools, weapons and armour.";
                case SkillId.Fletching: return "Carve logs into bows, arrows and fishing rods.";
                case SkillId.Cooking: return "Cook raw fish into food.";
                case SkillId.Crafting: return "Cut gems found while mining, set them in gold for enchanted jewellery, and carve gem staffs for mages.";
                case SkillId.Attack: return "Melee accuracy. Raises your melee proficiency (attack rolls) and lets you wield better swords.";
                case SkillId.Strength: return "Melee power. Raises your melee damage.";
                case SkillId.Vitality: return "Your hit points: +5 maximum HP per level. Always gets 25% of the XP from every fight.";
                case SkillId.Archery: return "Fight with bows and arrows. Raises your archery proficiency and damage.";
                case SkillId.Magic: return "Cast spells with a staff. Unlocks stronger spells and a bigger mana pool.";
                case SkillId.Defense: return "Raises your Armor Class and saving throws. Every armour type needs it.";
                default: return "";
            }
        }
    }

    public sealed class SkillSet
    {
        readonly double[] _xp = new double[SkillInfo.Count];

        public double Xp(SkillId s) => _xp[(int)s];
        public int Level(SkillId s) => XpTable.LevelForXp(_xp[(int)s]);
        public float Progress(SkillId s) => XpTable.ProgressToNext(_xp[(int)s]);

        public int TotalLevel
        {
            get
            {
                int total = 0;
                for (int i = 0; i < SkillInfo.Count; i++) total += XpTable.LevelForXp(_xp[i]);
                return total;
            }
        }

        /// <summary>Adds XP and returns how many levels were gained.</summary>
        public int AddXp(SkillId s, double amount)
        {
            if (amount <= 0) return 0;
            int before = Level(s);
            _xp[(int)s] += amount;
            return Level(s) - before;
        }

        public void Reset()
        {
            for (int i = 0; i < _xp.Length; i++) _xp[i] = 0;
        }

        public void WriteTo(SaveData save)
        {
            save.skillXp = (double[])_xp.Clone();
        }

        public void ReadFrom(SaveData save)
        {
            Reset();
            if (save.skillXp == null) return;
            int n = Math.Min(save.skillXp.Length, _xp.Length);
            for (int i = 0; i < n; i++) _xp[i] = Math.Max(0, save.skillXp[i]);
        }
    }
}
