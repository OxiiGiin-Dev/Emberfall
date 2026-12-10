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

    /// <summary>
    /// RuneScape-style training stances: which skills a style's combat XP goes to. 25% of all combat XP always goes
    /// to Vitality; the rest is split evenly between the stance's skills.
    /// </summary>
    public static class TrainingStances
    {
        public const double VitalityShare = 0.25;

        public static int Count(CombatStyle style) => style == CombatStyle.Melee || style == CombatStyle.None ? 4 : 3;

        public static string Name(CombatStyle style, int stance)
        {
            switch (style)
            {
                case CombatStyle.Ranged:
                    switch (stance) { case 1: return "Defensive"; case 2: return "Longrange"; default: return "Accurate"; }
                case CombatStyle.Magic:
                    switch (stance) { case 1: return "Defensive"; case 2: return "Warded"; default: return "Focused"; }
                default:
                    switch (stance) { case 1: return "Aggressive"; case 2: return "Defensive"; case 3: return "Controlled"; default: return "Accurate"; }
            }
        }

        public static SkillId[] Skills(CombatStyle style, int stance)
        {
            switch (style)
            {
                case CombatStyle.Ranged:
                    switch (stance)
                    {
                        case 1: return new[] { SkillId.Defense };
                        case 2: return new[] { SkillId.Archery, SkillId.Defense };
                        default: return new[] { SkillId.Archery };
                    }
                case CombatStyle.Magic:
                    switch (stance)
                    {
                        case 1: return new[] { SkillId.Defense };
                        case 2: return new[] { SkillId.Magic, SkillId.Defense };
                        default: return new[] { SkillId.Magic };
                    }
                default:
                    switch (stance)
                    {
                        case 1: return new[] { SkillId.Strength };
                        case 2: return new[] { SkillId.Defense };
                        case 3: return new[] { SkillId.Attack, SkillId.Strength, SkillId.Defense };
                        default: return new[] { SkillId.Attack };
                    }
            }
        }

        public static string Describe(CombatStyle style, int stance)
        {
            var skills = Skills(style, stance);
            var names = new string[skills.Length];
            for (int i = 0; i < skills.Length; i++) names[i] = SkillInfo.Name(skills[i]);
            return string.Join(" + ", names) + (skills.Length > 1 ? " (split evenly)" : "");
        }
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
                default: return SkillId.Attack;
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

    /// <summary>Special abilities monsters (and especially bosses) can have.</summary>
    public enum MonsterAbilityKind
    {
        /// <summary>On a hit: CON save or take damage over time.</summary>
        Poison,
        /// <summary>Heals every second. Damage from <see cref="MonsterAbility.StopStyle"/> halts it for a while.</summary>
        Regenerate,
        /// <summary>Below a share of its HP: hits harder and faster.</summary>
        Enrage,
        /// <summary>Every few seconds: an area attack. DEX save for half.</summary>
        Breath,
        /// <summary>On a hit: save or lose time before your next attack.</summary>
        Stun,
        /// <summary>Heals itself for part of the damage it deals.</summary>
        Drain,
        /// <summary>Several attack rolls per turn.</summary>
        Multiattack
    }

    public sealed class MonsterAbility
    {
        public MonsterAbilityKind Kind;
        public string Name;
        /// <summary>Saving throw DC (Poison, Breath, Stun).</summary>
        public int DC;
        /// <summary>Which of your abilities makes the save.</summary>
        public Ability Save = Ability.Constitution;
        public int DiceCount;
        public int DiceSides;
        /// <summary>Poison: duration. Breath: cooldown. Stun: seconds lost. Regenerate: how long it's halted.</summary>
        public double Seconds;
        /// <summary>Poison/Stun: chance per hit to trigger.</summary>
        public double Chance = 1.0;
        /// <summary>Regenerate: HP per second. Enrage: HP share it triggers at. Drain: share healed. Multiattack: attacks.</summary>
        public double Value;
        public CombatStyle StopStyle = CombatStyle.None;

        public string Describe()
        {
            switch (Kind)
            {
                case MonsterAbilityKind.Poison:
                    return Name + ": " + Pct(Chance) + " of hits poison you (" + Dice.Text(DiceCount, DiceSides) + " every 2s for "
                           + Seconds + "s). " + AbilityInfo.ShortName(Save) + " save DC " + DC + " resists.";
                case MonsterAbilityKind.Regenerate:
                    return Name + ": heals " + Value + " HP a second"
                           + (StopStyle != CombatStyle.None ? ". " + CombatStyles.Name(StopStyle) + " damage stops it for " + Seconds + "s." : ".");
                case MonsterAbilityKind.Enrage:
                    return Name + ": below " + Pct(Value) + " HP it hits 50% harder and 30% faster.";
                case MonsterAbilityKind.Breath:
                    return Name + ": every " + Seconds + "s, " + Dice.Text(DiceCount, DiceSides) + " damage. "
                           + AbilityInfo.ShortName(Save) + " save DC " + DC + " for half.";
                case MonsterAbilityKind.Stun:
                    return Name + ": " + Pct(Chance) + " of hits stun you for " + Seconds + "s. "
                           + AbilityInfo.ShortName(Save) + " save DC " + DC + " resists.";
                case MonsterAbilityKind.Drain:
                    return Name + ": heals for " + Pct(Value) + " of the damage it deals.";
                case MonsterAbilityKind.Multiattack:
                    return Name + ": attacks " + (int)Value + " times each turn.";
                default:
                    return Name;
            }
        }

        static string Pct(double v) => Math.Round(v * 100) + "%";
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

        public List<MonsterAbility> Abilities = new List<MonsterAbility>();
        /// <summary>Bosses are locked until a quest opens them, and take longer to return.</summary>
        public bool IsBoss;
        /// <summary>Quest that must be complete before you can fight this monster (bosses).</summary>
        public string UnlockedByQuest;
        public double RespawnSeconds = 1.5;

        public MonsterAbility FindAbility(MonsterAbilityKind kind)
        {
            foreach (var a in Abilities) if (a.Kind == kind) return a;
            return null;
        }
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
