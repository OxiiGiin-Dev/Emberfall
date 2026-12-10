using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>One upgrade level of a gathering container.</summary>
    public sealed class ContainerTierDef
    {
        public int Tier;
        public int Capacity;
        public int GoldCost;
        public int SmithingLevel;
        public int WoodcuttingLevel;
        public ItemAmount[] Materials;
    }

    public static class ContainerInfo
    {
        public const int MaxTier = 4;

        /// <summary>Gathering skills that have a container (and a worker).</summary>
        public static readonly SkillId[] Skills = { SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing };

        /// <summary>Capacity of a tier (0 = none). Switch-based so Unity's statics analyzer stays quiet.</summary>
        public static int Capacity(int tier)
        {
            switch (tier)
            {
                case 1: return 50;
                case 2: return 100;
                case 3: return 200;
                case 4: return 350;
                default: return 0;
            }
        }

        /// <summary>Cost and requirements to build a tier, or null if it doesn't exist.</summary>
        public static ContainerTierDef GetTier(int tier)
        {
            switch (tier)
            {
                case 1:
                    return new ContainerTierDef
                    {
                        Tier = 1, Capacity = Capacity(1), GoldCost = 250, SmithingLevel = 5, WoodcuttingLevel = 5,
                        Materials = new[] { new ItemAmount("birch_logs", 10), new ItemAmount("bronze_ingot", 3) }
                    };
                case 2:
                    return new ContainerTierDef
                    {
                        Tier = 2, Capacity = Capacity(2), GoldCost = 1500, SmithingLevel = 20, WoodcuttingLevel = 20,
                        Materials = new[] { new ItemAmount("ash_logs", 15), new ItemAmount("iron_ingot", 5) }
                    };
                case 3:
                    return new ContainerTierDef
                    {
                        Tier = 3, Capacity = Capacity(3), GoldCost = 6000, SmithingLevel = 35, WoodcuttingLevel = 35,
                        Materials = new[] { new ItemAmount("cedar_logs", 20), new ItemAmount("cindersteel_ingot", 5) }
                    };
                case 4:
                    return new ContainerTierDef
                    {
                        Tier = 4, Capacity = Capacity(4), GoldCost = 20000, SmithingLevel = 55, WoodcuttingLevel = 40,
                        Materials = new[] { new ItemAmount("ironwood_logs", 25), new ItemAmount("moonsilver_ingot", 5) }
                    };
                default:
                    return null;
            }
        }

        public static int IndexOf(SkillId skill)
        {
            for (int i = 0; i < Skills.Length; i++) if (Skills[i] == skill) return i;
            return -1;
        }

        public static string Name(SkillId skill)
        {
            switch (skill)
            {
                case SkillId.Mining: return "Ore cart";
                case SkillId.Woodcutting: return "Timber rack";
                case SkillId.Fishing: return "Fish creel";
                default: return "Container";
            }
        }

        public static string TierName(int tier)
        {
            switch (tier)
            {
                case 1: return "Bronze-bound";
                case 2: return "Iron-bound";
                case 3: return "Cindersteel-bound";
                case 4: return "Moonsilver-bound";
                default: return "";
            }
        }
    }

    /// <summary>
    /// A storage container for one gathering skill (an ore cart, timber rack or fish creel). While you gather
    /// that skill, output goes here first so your backpack lasts longer. Production can use its contents.
    /// </summary>
    public sealed class GatherContainer
    {
        public readonly SkillId Skill;
        public int Tier;
        readonly List<ItemStack> _items = new List<ItemStack>();

        public GatherContainer(SkillId skill)
        {
            Skill = skill;
        }

        public IReadOnlyList<ItemStack> Items => _items;
        public bool Owned => Tier > 0;
        public int BaseCapacity => ContainerInfo.Capacity(Tier);

        public int Total
        {
            get
            {
                int total = 0;
                foreach (var s in _items) total += s.count;
                return total;
            }
        }

        public int Count(string itemId)
        {
            foreach (var s in _items) if (s.itemId == itemId) return s.count;
            return 0;
        }

        /// <summary>Adds without a capacity check; the game decides how much fits.</summary>
        public void Add(string itemId, int amount)
        {
            if (amount <= 0) return;
            for (int i = 0; i < _items.Count; i++)
            {
                if (_items[i].itemId != itemId) continue;
                _items[i] = new ItemStack(itemId, _items[i].count + amount);
                return;
            }
            _items.Add(new ItemStack(itemId, amount));
        }

        public int Remove(string itemId, int amount)
        {
            for (int i = 0; i < _items.Count; i++)
            {
                if (_items[i].itemId != itemId) continue;
                int take = Math.Min(amount, _items[i].count);
                int left = _items[i].count - take;
                if (left > 0) _items[i] = new ItemStack(itemId, left);
                else _items.RemoveAt(i);
                return take;
            }
            return 0;
        }

        public void Reset()
        {
            Tier = 0;
            _items.Clear();
        }

        public ContainerSave ToSave()
        {
            return new ContainerSave { skill = (int)Skill, tier = Tier, items = new List<ItemStack>(_items) };
        }

        public void Load(ContainerSave save, ItemDatabase db)
        {
            Reset();
            if (save == null) return;
            Tier = Math.Max(0, Math.Min(ContainerInfo.MaxTier, save.tier));
            if (save.items == null) return;
            foreach (var s in save.items)
                {
                if (s.IsEmpty) continue;
                var def = db.Get(GameContent.MigrateItemId(s.itemId));
                if (def != null) Add(def.Id, s.count);
            }
        }
    }

    public static class WorkerInfo
    {
        /// <summary>Workers gather at 35% of a base-speed player.</summary>
        public const double BaseSpeed = 0.35;

        public static string Title(SkillId skill)
        {
            switch (skill)
            {
                case SkillId.Mining: return "Hired miner";
                case SkillId.Woodcutting: return "Hired woodcutter";
                case SkillId.Fishing: return "Hired fisher";
                default: return "Worker";
            }
        }

        public static ToolType ToolFor(SkillId skill)
        {
            switch (skill)
            {
                case SkillId.Mining: return ToolType.Pickaxe;
                case SkillId.Woodcutting: return ToolType.Hatchet;
                case SkillId.Fishing: return ToolType.FishingGear;
                default: return ToolType.None;
            }
        }

        /// <summary>Gold per hour before the Merchant discount. Better-equipped workers cost more.</summary>
        public static int WagePerHour(int toolTier)
        {
            switch (toolTier)
            {
                case 1: return 120;
                case 2: return 300;
                case 3: return 700;
                default: return 1500;
            }
        }
    }

    /// <summary>
    /// An NPC who gathers one skill for you, slowly, for an hourly wage. Give them better tools
    /// for their skill to unlock better resources and faster work. Output goes to the bank.
    /// </summary>
    public sealed class Worker
    {
        public readonly SkillId Skill;
        public bool Hired;
        public int ToolTier = 1;
        public string ActivityId;
        /// <summary>Progress through the current gathering cycle, 0..1.</summary>
        public double Progress;
        /// <summary>Stopped because you couldn't pay them or the bank was full.</summary>
        public bool Paused;

        public Worker(SkillId skill)
        {
            Skill = skill;
        }

        public void Reset()
        {
            Hired = false;
            ToolTier = 1;
            ActivityId = null;
            Progress = 0;
            Paused = false;
        }

        public WorkerSave ToSave()
        {
            return new WorkerSave
            {
                skill = (int)Skill, hired = Hired, toolTier = ToolTier, activityId = ActivityId, progress = Progress, paused = Paused
            };
        }

        public void Load(WorkerSave save)
        {
            Reset();
            if (save == null) return;
            Hired = save.hired;
            ToolTier = Math.Max(1, save.toolTier);
            ActivityId = string.IsNullOrEmpty(save.activityId) ? null : save.activityId;
            Progress = Math.Max(0, Math.Min(1, save.progress));
            Paused = save.paused;
        }
    }
}
