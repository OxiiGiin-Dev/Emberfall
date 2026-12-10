using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>The three combat styles. Your main-hand weapon decides which one you use.</summary>
    public enum CombatStyle
    {
        None = 0,
        Melee = 1,
        Ranged = 2,
        Magic = 3
    }

    public static class CombatStyles
    {
        public static string Name(CombatStyle s)
        {
            switch (s)
            {
                case CombatStyle.Melee: return "Melee";
                case CombatStyle.Ranged: return "Archery";
                case CombatStyle.Magic: return "Magic";
                default: return "None";
            }
        }

        public static SkillId Skill(CombatStyle s)
        {
            switch (s)
            {
                case CombatStyle.Ranged: return SkillId.Archery;
                case CombatStyle.Magic: return SkillId.Magic;
                default: return SkillId.Melee;
            }
        }

        public static Ability GoverningAbility(CombatStyle s)
        {
            switch (s)
            {
                case CombatStyle.Ranged: return Ability.Dexterity;
                case CombatStyle.Magic: return Ability.Intelligence;
                default: return Ability.Strength;
            }
        }
    }

    /// <summary>D&amp;D-style dice.</summary>
    public static class Dice
    {
        public static int Roll(Random rng, int count, int sides)
        {
            int total = 0;
            for (int i = 0; i < count; i++) total += rng.Next(1, sides + 1);
            return total;
        }

        public static string Text(int count, int sides, int bonus = 0)
        {
            string s = count + "d" + sides;
            if (bonus > 0) s += "+" + bonus;
            else if (bonus < 0) s += bonus;
            return s;
        }

        public static double Average(int count, int sides) => count * (sides + 1) / 2.0;
    }

    public sealed class DropDef
    {
        public string ItemId;
        public int Min;
        public int Max;
        public double Chance;

        public DropDef(string itemId, int min, int max, double chance)
        {
            ItemId = itemId;
            Min = min;
            Max = max;
            Chance = chance;
        }
    }

    public sealed class MonsterDef
    {
        public string Id;
        public string Name;
        public string Area;
        public int Level;
        public int Hitpoints;
        public int ArmorClass;
        public int ToHit;
        public int DiceCount;
        public int DiceSides;
        public int DamageBonus;
        public double AttackSeconds = 2.4;
        /// <summary>Bonus to saving throws against spells.</summary>
        public int SaveBonus;
        /// <summary>Takes +25% damage from this style.</summary>
        public CombatStyle Weakness;
        /// <summary>Takes -25% damage from this style.</summary>
        public CombatStyle Resistance;
        public int GoldMin;
        public int GoldMax;
        public List<DropDef> Drops = new List<DropDef>();
        public string Description = "";
    }

    /// <summary>
    /// A spell. Cantrips cost no mana. Attack spells roll d20 + spell attack vs AC for each hit;
    /// save spells always land but the target makes a saving throw for half damage; auto-hit spells never miss.
    /// </summary>
    public sealed class SpellDef
    {
        public string Id;
        public string Name;
        public int Level;
        public int Mana;
        public int DiceCount;
        public int DiceSides;
        public int PerHitBonus;
        public int Hits = 1;
        public bool AutoHit;
        public bool SaveForHalf;
        public string Description = "";

        public bool IsCantrip => Mana == 0;

        public string DamageText()
        {
            string dice = Dice.Text(DiceCount, DiceSides, PerHitBonus);
            return Hits > 1 ? Hits + " x " + dice : dice;
        }
    }

    public sealed class MonsterDatabase
    {
        readonly Dictionary<string, MonsterDef> _byId = new Dictionary<string, MonsterDef>();
        readonly List<MonsterDef> _all = new List<MonsterDef>();
        readonly List<string> _areas = new List<string>();

        public IReadOnlyList<MonsterDef> All => _all;
        public IReadOnlyList<string> Areas => _areas;

        public MonsterDef Add(MonsterDef m)
        {
            _byId.Add(m.Id, m);
            _all.Add(m);
            if (!_areas.Contains(m.Area)) _areas.Add(m.Area);
            return m;
        }

        public MonsterDef Get(string id)
        {
            if (id == null) return null;
            MonsterDef m;
            return _byId.TryGetValue(id, out m) ? m : null;
        }
    }

    public sealed class SpellBook
    {
        readonly Dictionary<string, SpellDef> _byId = new Dictionary<string, SpellDef>();
        readonly List<SpellDef> _all = new List<SpellDef>();

        public IReadOnlyList<SpellDef> All => _all;

        public SpellDef Add(SpellDef s)
        {
            _byId.Add(s.Id, s);
            _all.Add(s);
            return s;
        }

        public SpellDef Get(string id)
        {
            if (id == null) return null;
            SpellDef s;
            return _byId.TryGetValue(id, out s) ? s : null;
        }

        /// <summary>The free spell cast when you're out of mana.</summary>
        public SpellDef Cantrip => _all.Count > 0 ? _all[0] : null;
    }

    [Serializable]
    public class KillCount
    {
        public string monster;
        public int count;
    }
}
