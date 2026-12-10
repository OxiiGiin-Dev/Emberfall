using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    public enum ItemType
    {
        Resource,
        Material,
        Tool,
        Weapon,
        Armour,
        Food
    }

    public enum EquipSlot
    {
        None = 0,
        Head = 1,
        Neck = 2,
        Body = 3,
        Legs = 4,
        Hands = 5,
        Feet = 6,
        MainHand = 7,
        OffHand = 8,
        Ring = 9,
        Cape = 10,
        Ammo = 11,
        Pocket = 12
    }

    public static class EquipSlots
    {
        public const int ArraySize = 13;

        public static readonly EquipSlot[] All =
        {
            EquipSlot.Head, EquipSlot.Cape, EquipSlot.Neck, EquipSlot.Ammo, EquipSlot.MainHand, EquipSlot.Body,
            EquipSlot.OffHand, EquipSlot.Legs, EquipSlot.Hands, EquipSlot.Feet, EquipSlot.Ring, EquipSlot.Pocket
        };

        public static string Label(EquipSlot s)
        {
            switch (s)
            {
                case EquipSlot.MainHand: return "Weapon";
                case EquipSlot.OffHand: return "Off-hand";
                default: return s.ToString();
            }
        }
    }

    /// <summary>
    /// D&amp;D armour categories. Light (robes) keeps your full DEX bonus to AC; medium (leathers) caps it at +2;
    /// heavy (metal) gives none, and each heavy piece costs -1 to spell attacks and save DC.
    /// </summary>
    public enum ArmourWeight
    {
        None = 0,
        Light = 1,
        Medium = 2,
        Heavy = 3
    }

    public enum ToolType
    {
        None,
        Pickaxe,
        Hatchet,
        FishingGear
    }

    public static class ToolInfo
    {
        public static string Name(ToolType t)
        {
            switch (t)
            {
                case ToolType.Pickaxe: return "pickaxe";
                case ToolType.Hatchet: return "hatchet";
                case ToolType.FishingGear: return "fishing gear";
                default: return "";
            }
        }
    }

    /// <summary>Static definition of an item. Instances live in <see cref="ItemDatabase"/>.</summary>
    public sealed class ItemDef
    {
        public string Id;
        public string Name;
        /// <summary>Short text glyph shown in a slot until real icons exist.</summary>
        public string Icon;
        public string Description = "";
        public ItemType Type;
        /// <summary>0 = untiered, 1 bronze, 2 iron, 3 steel, 4 mithril...</summary>
        public int Tier;
        public bool Stackable;
        public int Value;

        public EquipSlot Slot = EquipSlot.None;
        public int Attack;
        public int Defense;
        /// <summary>Ability bonuses while worn, indexed by <see cref="Ability"/>. May be null.</summary>
        public int[] AbilityBonus;

        public ToolType Tool = ToolType.None;
        public int ToolTier;

        public int Heals;

        /// <summary>Two-handed weapons (like bows) also occupy the off-hand.</summary>
        public bool TwoHanded;
        /// <summary>Counts toward ranged power instead of melee power (bows, arrows).</summary>
        public bool Ranged;

        /// <summary>Weapons: which combat style wielding this gives you.</summary>
        public CombatStyle Style = CombatStyle.None;
        /// <summary>Weapon damage dice, e.g. 1d8.</summary>
        public int DiceCount;
        public int DiceSides;
        /// <summary>Seconds between attacks with this weapon (before Agility).</summary>
        public double AttackSeconds = 2.4;

        /// <summary>Armour category (robes, leathers or metal). None for weapons and jewellery.</summary>
        public ArmourWeight Weight = ArmourWeight.None;

        public int RequiredCharacterLevel = 1;
        public bool HasSkillRequirement;
        public SkillId RequiredSkill;
        public int RequiredSkillLevel = 1;
        /// <summary>Extra Defense level needed (robes and leathers need Defense as well as Magic or Archery). 0 = none.</summary>
        public int RequiredDefenseLevel;

        public bool IsEquippable => Slot != EquipSlot.None;

        public int Bonus(Ability a)
        {
            return AbilityBonus == null ? 0 : AbilityBonus[(int)a];
        }
    }

    [Serializable]
    public struct ItemStack
    {
        public string itemId;
        public int count;

        public ItemStack(string itemId, int count)
        {
            this.itemId = itemId;
            this.count = count;
        }

        public bool IsEmpty => string.IsNullOrEmpty(itemId) || count <= 0;

        public static ItemStack Empty => default(ItemStack);
    }

    public sealed class ItemAmount
    {
        public readonly string ItemId;
        public readonly int Count;

        public ItemAmount(string itemId, int count)
        {
            ItemId = itemId;
            Count = count;
        }
    }

    public sealed class ItemDatabase
    {
        readonly Dictionary<string, ItemDef> _byId = new Dictionary<string, ItemDef>();
        readonly List<ItemDef> _all = new List<ItemDef>();

        public IReadOnlyList<ItemDef> All => _all;

        public ItemDef Add(ItemDef def)
        {
            if (_byId.ContainsKey(def.Id)) throw new ArgumentException("Duplicate item id " + def.Id);
            _byId.Add(def.Id, def);
            _all.Add(def);
            return def;
        }

        public ItemDef Get(string id)
        {
            if (id == null) return null;
            ItemDef def;
            return _byId.TryGetValue(id, out def) ? def : null;
        }

        public bool Contains(string id) => id != null && _byId.ContainsKey(id);
    }
}
