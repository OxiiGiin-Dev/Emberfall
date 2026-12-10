using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// What a passive node can change. The first ten match <see cref="Ability"/> one to one (flat ability score).
    /// Percentages are stored as fractions (0.04 = 4%). Keystones are flags (value 1).
    /// </summary>
    public enum PassiveStat
    {
        Strength = 0, Dexterity = 1, Constitution = 2, Intelligence = 3, Wisdom = 4,
        Charisma = 5, Perception = 6, Luck = 7, Agility = 8, Endurance = 9,

        // combat
        MaxHpPct, ArmorClass, SavingThrows, Evasion, DamageReduction, HpRegenPct,
        MeleeDamage, ArcheryDamage, SpellDamage, AccuracyAll, AttackSpeed, CritDamage, SpellDC,
        ManaPct, ManaRegen, DamagePct, HealOnKill, CombatXpPct,

        // skilling and economy
        GatherSpeed, ProductionSpeed, XpPct, YieldChance, SaveMaterials, RareFind, ContainerCapacity,
        WorkerSpeed, WageReduction, SellPrice, OfflineHours, DropChance, GoldFind,

        // keystones
        KsUnwavering, KsGracefulPlate, KsGlassCannon, KsArcaneOverflow, KsVampiric,
        KsPatientGatherer, KsMasterArtisan, KsIronPurse
    }

    public static class PassiveStats
    {
        public const int Count = (int)PassiveStat.KsIronPurse + 1;

        public static bool IsKeystone(PassiveStat s) => s >= PassiveStat.KsUnwavering;

        /// <summary>One-line description of a modifier, e.g. "+4% gathering speed".</summary>
        public static string Describe(PassiveStat s, double v)
        {
            if ((int)s < AbilityInfo.Count) return Signed(v) + " " + AbilityInfo.ShortName((Ability)(int)s);
            switch (s)
            {
                case PassiveStat.MaxHpPct: return Pct(v) + " maximum HP";
                case PassiveStat.ArmorClass: return Signed(v) + " Armor Class";
                case PassiveStat.SavingThrows: return Signed(v) + " to saving throws";
                case PassiveStat.Evasion: return Pct(v) + " dodge chance";
                case PassiveStat.DamageReduction: return Pct(v) + " damage reduction";
                case PassiveStat.HpRegenPct: return Pct(v) + " HP regeneration";
                case PassiveStat.MeleeDamage: return Signed(v) + " melee damage";
                case PassiveStat.ArcheryDamage: return Signed(v) + " archery damage";
                case PassiveStat.SpellDamage: return Signed(v) + " spell damage";
                case PassiveStat.AccuracyAll: return Signed(v) + " to attack rolls";
                case PassiveStat.AttackSpeed: return Pct(v) + " attack speed";
                case PassiveStat.CritDamage: return Pct(v) + " critical damage";
                case PassiveStat.SpellDC: return Signed(v) + " spell save DC";
                case PassiveStat.ManaPct: return Pct(v) + " maximum mana";
                case PassiveStat.ManaRegen: return "+" + v.ToString("0.##") + " mana per second";
                case PassiveStat.DamagePct: return Pct(v) + " damage";
                case PassiveStat.HealOnKill: return Pct(v) + " of max HP healed per kill";
                case PassiveStat.CombatXpPct: return Pct(v) + " combat XP";
                case PassiveStat.GatherSpeed: return Pct(v) + " gathering speed";
                case PassiveStat.ProductionSpeed: return Pct(v) + " production speed";
                case PassiveStat.XpPct: return Pct(v) + " skill XP";
                case PassiveStat.YieldChance: return Pct(v) + " chance of double gathering yield";
                case PassiveStat.SaveMaterials: return Pct(v) + " chance production uses no materials";
                case PassiveStat.RareFind: return Pct(v) + " rare find and gem chance";
                case PassiveStat.ContainerCapacity: return Pct(v) + " storage container capacity";
                case PassiveStat.WorkerSpeed: return Pct(v) + " worker speed";
                case PassiveStat.WageReduction: return Pct(v) + " lower worker wages";
                case PassiveStat.SellPrice: return Pct(v) + " sell prices";
                case PassiveStat.OfflineHours: return "+" + v.ToString("0.#") + " hour offline progress";
                case PassiveStat.DropChance: return Pct(v) + " monster drop chance";
                case PassiveStat.GoldFind: return Pct(v) + " gold from monsters";
                case PassiveStat.KsUnwavering: return "Immune to stuns. You can no longer dodge.";
                case PassiveStat.KsGracefulPlate: return "Armour never limits your DEX bonus to AC, and heavy armour no longer hinders spells. -15% maximum mana.";
                case PassiveStat.KsGlassCannon: return "+40% damage. -25% maximum HP.";
                case PassiveStat.KsArcaneOverflow: return "Double maximum mana. HP regeneration is halved.";
                case PassiveStat.KsVampiric: return "Heal for 8% of the damage you deal. No natural HP regeneration.";
                case PassiveStat.KsPatientGatherer: return "+25% chance of double gathering yield. -20% gathering speed.";
                case PassiveStat.KsMasterArtisan: return "+25% chance production uses no materials. -15% production speed.";
                case PassiveStat.KsIronPurse: return "Workers cost no wages, but work 35% slower.";
                default: return s + " " + v;
            }
        }

        static string Signed(double v) => (v >= 0 ? "+" : "") + v.ToString("0.#");
        static string Pct(double v) => (v >= 0 ? "+" : "") + Math.Round(v * 100) + "%";
    }

    public enum PassiveNodeKind
    {
        Start,
        Small,
        Notable,
        /// <summary>Unlocks an active skill.</summary>
        Skill,
        /// <summary>A build-defining trade-off.</summary>
        Keystone
    }

    public struct PassiveMod
    {
        public PassiveStat Stat;
        public double Value;

        public PassiveMod(PassiveStat stat, double value)
        {
            Stat = stat;
            Value = value;
        }
    }

    public sealed class PassiveNode
    {
        public string Id;
        public string Name;
        public PassiveNodeKind Kind;
        /// <summary>Position in tree units (the start is at 0,0; north is negative Y).</summary>
        public double X;
        public double Y;
        public string Branch;
        public readonly List<PassiveMod> Mods = new List<PassiveMod>();
        /// <summary>Skill nodes: the active skill they unlock.</summary>
        public string ActiveSkillId;
        public readonly List<string> Links = new List<string>();

        public int Cost
        {
            get
            {
                switch (Kind)
                {
                    case PassiveNodeKind.Start: return 0;
                    case PassiveNodeKind.Notable: return 3;
                    case PassiveNodeKind.Skill: return 4;
                    case PassiveNodeKind.Keystone: return 6;
                    default: return 1;
                }
            }
        }
    }

    /// <summary>The shape of the tree: nodes and links. Built once by <see cref="PassiveTreeData"/>.</summary>
    public sealed class PassiveTreeDef
    {
        readonly Dictionary<string, PassiveNode> _byId = new Dictionary<string, PassiveNode>();
        readonly List<PassiveNode> _all = new List<PassiveNode>();

        public const string StartId = "start";

        public IReadOnlyList<PassiveNode> All => _all;

        public PassiveNode Get(string id)
        {
            if (id == null) return null;
            PassiveNode n;
            return _byId.TryGetValue(id, out n) ? n : null;
        }

        public PassiveNode Add(PassiveNode n)
        {
            _byId.Add(n.Id, n);
            _all.Add(n);
            return n;
        }

        public void Link(string a, string b)
        {
            var na = Get(a);
            var nb = Get(b);
            if (na == null || nb == null || a == b) return;
            if (!na.Links.Contains(b)) na.Links.Add(b);
            if (!nb.Links.Contains(a)) nb.Links.Add(a);
        }

        public PassiveNode FindSkillNode(string skillId)
        {
            foreach (var n in _all) if (n.ActiveSkillId == skillId) return n;
            return null;
        }
    }

    /// <summary>
    /// The player's allocated nodes and unspent points. Nodes must connect back to the start (Path of Exile style).
    /// Lasts until prestige.
    /// </summary>
    public sealed class PassiveTree
    {
        readonly PassiveTreeDef _def;
        readonly HashSet<string> _allocated = new HashSet<string>();
        readonly double[] _totals = new double[PassiveStats.Count];

        public int Points { get; private set; }

        public PassiveTree(PassiveTreeDef def)
        {
            _def = def;
            Reset(0);
        }

        public PassiveTreeDef Def => _def;
        public IEnumerable<string> Allocated => _allocated;
        public int AllocatedCount => _allocated.Count - 1;

        public bool IsAllocated(string id) => _allocated.Contains(id);
        public double Value(PassiveStat s) => _totals[(int)s];
        public bool Has(PassiveStat keystone) => _totals[(int)keystone] > 0;

        /// <summary>Points spent on allocated nodes.</summary>
        public int SpentPoints
        {
            get
            {
                int n = 0;
                foreach (var id in _allocated)
                {
                    var node = _def.Get(id);
                    if (node != null) n += node.Cost;
                }
                return n;
            }
        }

        public bool IsReachable(string id)
        {
            var node = _def.Get(id);
            if (node == null) return false;
            foreach (var link in node.Links) if (_allocated.Contains(link)) return true;
            return false;
        }

        public bool CanAllocate(string id, out string reason)
        {
            reason = null;
            var node = _def.Get(id);
            if (node == null) { reason = "Unknown node."; return false; }
            if (_allocated.Contains(id)) { reason = "Already allocated."; return false; }
            if (!IsReachable(id)) { reason = "Connect it to your tree first."; return false; }
            if (Points < node.Cost) { reason = "Needs " + node.Cost + " skill point" + (node.Cost > 1 ? "s" : "") + "."; return false; }
            return true;
        }

        public bool Allocate(string id)
        {
            string unused;
            if (!CanAllocate(id, out unused)) return false;
            Points -= _def.Get(id).Cost;
            _allocated.Add(id);
            Recalculate();
            return true;
        }

        /// <summary>
        /// Shortest chain of unallocated nodes from your tree to <paramref name="id"/>, ending with it
        /// (fewest points first). Empty if it's already allocated or can't be reached.
        /// </summary>
        public List<string> PathTo(string id)
        {
            var result = new List<string>();
            if (_def.Get(id) == null || _allocated.Contains(id)) return result;

            // Dijkstra on node cost, starting from every allocated node at once.
            var dist = new Dictionary<string, int>();
            var prev = new Dictionary<string, string>();
            var open = new List<string>();
            foreach (var a in _allocated) { dist[a] = 0; open.Add(a); }
            while (open.Count > 0)
            {
                int best = 0;
                for (int i = 1; i < open.Count; i++) if (dist[open[i]] < dist[open[best]]) best = i;
                var current = open[best];
                open.RemoveAt(best);
                if (current == id) break;
                foreach (var link in _def.Get(current).Links)
                {
                    if (_allocated.Contains(link)) continue;
                    int d = dist[current] + _def.Get(link).Cost;
                    int known;
                    if (dist.TryGetValue(link, out known) && known <= d) continue;
                    dist[link] = d;
                    prev[link] = current;
                    if (!open.Contains(link)) open.Add(link);
                }
            }
            if (!prev.ContainsKey(id)) return result;
            for (var n = id; n != null && !_allocated.Contains(n); n = prev.ContainsKey(n) ? prev[n] : null) result.Add(n);
            result.Reverse();
            return result;
        }

        public int PathCost(List<string> path)
        {
            int cost = 0;
            foreach (var id in path) cost += _def.Get(id).Cost;
            return cost;
        }

        /// <summary>A node can be refunded if every other allocated node still connects to the start without it.</summary>
        public bool CanRefund(string id)
        {
            if (id == PassiveTreeDef.StartId || !_allocated.Contains(id)) return false;
            var seen = new HashSet<string> { PassiveTreeDef.StartId };
            var queue = new Queue<string>();
            queue.Enqueue(PassiveTreeDef.StartId);
            while (queue.Count > 0)
            {
                var node = _def.Get(queue.Dequeue());
                foreach (var link in node.Links)
                {
                    if (link == id || !_allocated.Contains(link) || !seen.Add(link)) continue;
                    queue.Enqueue(link);
                }
            }
            return seen.Count == _allocated.Count - 1;
        }

        public bool Refund(string id)
        {
            if (!CanRefund(id)) return false;
            _allocated.Remove(id);
            Points += _def.Get(id).Cost;
            Recalculate();
            return true;
        }

        /// <summary>Takes every node back and returns its points.</summary>
        public int RefundAll()
        {
            int spent = SpentPoints;
            Points += spent;
            _allocated.Clear();
            _allocated.Add(PassiveTreeDef.StartId);
            Recalculate();
            return spent;
        }

        public void AddPoints(int amount)
        {
            if (amount > 0) Points += amount;
        }

        public void Reset(int startingPoints)
        {
            _allocated.Clear();
            _allocated.Add(PassiveTreeDef.StartId);
            Points = Math.Max(0, startingPoints);
            Recalculate();
        }

        void Recalculate()
        {
            Array.Clear(_totals, 0, _totals.Length);
            foreach (var id in _allocated)
            {
                var node = _def.Get(id);
                if (node == null) continue;
                foreach (var mod in node.Mods) _totals[(int)mod.Stat] += mod.Value;
            }
        }

        public void WriteTo(SaveData save)
        {
            save.skillPoints = Points;
            save.passiveNodes = new List<string>();
            foreach (var id in _allocated) if (id != PassiveTreeDef.StartId) save.passiveNodes.Add(id);
        }

        /// <summary>Loads allocations. Nodes that no longer exist or no longer connect are refunded.</summary>
        public void ReadFrom(SaveData save)
        {
            Reset(save.skillPoints);
            if (save.passiveNodes == null) return;
            var pending = new List<string>(save.passiveNodes);
            bool progress = true;
            while (progress)
            {
                progress = false;
                for (int i = pending.Count - 1; i >= 0; i--)
                {
                    var node = _def.Get(pending[i]);
                    if (node == null || _allocated.Contains(node.Id)) { pending.RemoveAt(i); continue; }
                    if (!IsReachable(node.Id)) continue;
                    _allocated.Add(node.Id);
                    pending.RemoveAt(i);
                    progress = true;
                }
            }
            // Anything left can't connect any more (the tree changed): give the points back.
            foreach (var id in save.passiveNodes)
            {
                var node = _def.Get(id);
                if (node != null && !_allocated.Contains(id)) Points += node.Cost;
            }
            Recalculate();
        }
    }

    // ---------------------------------------------------------------------- active skills

    public enum ActiveSkillTrigger
    {
        /// <summary>Used whenever it's ready during a fight.</summary>
        InCombat,
        /// <summary>Used when HP drops below 40% in a fight.</summary>
        LowHealth,
        /// <summary>Used whenever it's ready while gathering.</summary>
        Gathering,
        /// <summary>Used whenever it's ready while producing.</summary>
        Production
    }

    public sealed class ActiveSkillDef
    {
        public string Id;
        public string Name;
        public string Description;
        public double Cooldown;
        /// <summary>How long its effect lasts (0 for instant).</summary>
        public double Duration;
        /// <summary>Only usable with this combat style (None = any).</summary>
        public CombatStyle Style = CombatStyle.None;
        public ActiveSkillTrigger Trigger = ActiveSkillTrigger.InCombat;
    }

    /// <summary>Activatable skills unlocked by Skill nodes on the passive tree.</summary>
    public static class ActiveSkills
    {
        public const string PowerStrike = "power_strike";
        public const string Volley = "volley";
        public const string Shadowstep = "shadowstep";
        public const string ManaShield = "mana_shield";
        public const string HuntersMark = "hunters_mark";
        public const string ArtisansFocus = "artisans_focus";
        public const string BountifulHarvest = "bountiful_harvest";
        public const string WarCry = "war_cry";
        public const string SecondWind = "second_wind";

        public static IEnumerable<string> Ids
        {
            get
            {
                yield return PowerStrike;
                yield return Volley;
                yield return Shadowstep;
                yield return ManaShield;
                yield return HuntersMark;
                yield return ArtisansFocus;
                yield return BountifulHarvest;
                yield return WarCry;
                yield return SecondWind;
            }
        }

        public static ActiveSkillDef Get(string id)
        {
            switch (id)
            {
                case PowerStrike: return new ActiveSkillDef { Id = id, Name = "Power Strike", Cooldown = 10, Style = CombatStyle.Melee,
                    Description = "Your next melee attack gets +5 to hit and rolls its damage dice twice." };
                case Volley: return new ActiveSkillDef { Id = id, Name = "Volley", Cooldown = 14, Style = CombatStyle.Ranged,
                    Description = "Loose three extra arrows at once, each with its own attack roll." };
                case Shadowstep: return new ActiveSkillDef { Id = id, Name = "Shadowstep", Cooldown = 30, Duration = 8,
                    Description = "+30% dodge chance for 8 seconds." };
                case ManaShield: return new ActiveSkillDef { Id = id, Name = "Mana Shield", Cooldown = 30, Duration = 12, Style = CombatStyle.Magic,
                    Description = "For 12 seconds, damage you take drains mana instead of HP while you have mana." };
                case HuntersMark: return new ActiveSkillDef { Id = id, Name = "Hunter's Mark", Cooldown = 30, Duration = 15,
                    Description = "Mark your target: it takes +20% damage from you for 15 seconds." };
                case ArtisansFocus: return new ActiveSkillDef { Id = id, Name = "Artisan's Focus", Cooldown = 180, Duration = 30,
                    Trigger = ActiveSkillTrigger.Production, Description = "+50% production speed for 30 seconds." };
                case BountifulHarvest: return new ActiveSkillDef { Id = id, Name = "Bountiful Harvest", Cooldown = 180, Duration = 30,
                    Trigger = ActiveSkillTrigger.Gathering, Description = "Every gathering action yields double for 30 seconds." };
                case WarCry: return new ActiveSkillDef { Id = id, Name = "War Cry", Cooldown = 30, Duration = 12,
                    Description = "For 12 seconds you get +2 to hit and the monster gets -2 to hit." };
                case SecondWind: return new ActiveSkillDef { Id = id, Name = "Second Wind", Cooldown = 60,
                    Trigger = ActiveSkillTrigger.LowHealth, Description = "Heal 35% of your maximum HP. Used automatically below 40% HP." };
                default: return null;
            }
        }
    }

    // ---------------------------------------------------------------------- the tree's layout

    /// <summary>
    /// Builds the tree: eight branches around a central start, like a compass, joined by bridge nodes so
    /// hybrid builds can path between neighbours. Each branch runs small, small, small, notable, small, small,
    /// small, notable, small, keystone outward, with an active-skill side path off its first notable.
    /// </summary>
    public static class PassiveTreeData
    {
        sealed class Branch
        {
            public string Key;
            public string Name;
            public double Angle;
            public Ability Primary;
            public Ability Secondary;
            public PassiveMod[] Smalls;     // cycled through the spoke's small nodes
            public string Notable1;
            public PassiveMod[] Notable1Mods;
            public string Notable2;
            public PassiveMod[] Notable2Mods;
            public string Keystone;
            public PassiveStat KeystoneStat;
            public string SkillId;
            public PassiveMod SideSmall;
        }

        static PassiveMod M(PassiveStat s, double v) => new PassiveMod(s, v);
        static PassiveMod A(Ability a, double v) => new PassiveMod((PassiveStat)(int)a, v);

        static Branch[] Branches => new[]
        {
            new Branch
            {
                Key = "warrior", Name = "Warrior", Angle = 0, Primary = Ability.Strength, Secondary = Ability.Constitution,
                Smalls = new[] { A(Ability.Strength, 1), M(PassiveStat.MeleeDamage, 1), M(PassiveStat.MaxHpPct, 0.03), M(PassiveStat.AccuracyAll, 1) },
                Notable1 = "Brute Force", Notable1Mods = new[] { A(Ability.Strength, 2), M(PassiveStat.MeleeDamage, 2) },
                Notable2 = "Bloodlust", Notable2Mods = new[] { M(PassiveStat.MeleeDamage, 3), M(PassiveStat.HealOnKill, 0.05) },
                Keystone = "Vampiric Strikes", KeystoneStat = PassiveStat.KsVampiric,
                SkillId = ActiveSkills.PowerStrike, SideSmall = A(Ability.Strength, 1)
            },
            new Branch
            {
                Key = "ranger", Name = "Ranger", Angle = 45, Primary = Ability.Dexterity, Secondary = Ability.Agility,
                Smalls = new[] { A(Ability.Dexterity, 1), M(PassiveStat.ArcheryDamage, 1), M(PassiveStat.AttackSpeed, 0.02), A(Ability.Agility, 1) },
                Notable1 = "Deadeye", Notable1Mods = new[] { A(Ability.Dexterity, 2), M(PassiveStat.AccuracyAll, 1) },
                Notable2 = "Fleet Foot", Notable2Mods = new[] { A(Ability.Agility, 2), M(PassiveStat.AttackSpeed, 0.05) },
                Keystone = "Graceful Plate", KeystoneStat = PassiveStat.KsGracefulPlate,
                SkillId = ActiveSkills.Volley, SideSmall = M(PassiveStat.ArcheryDamage, 1)
            },
            new Branch
            {
                Key = "mage", Name = "Mage", Angle = 90, Primary = Ability.Intelligence, Secondary = Ability.Wisdom,
                Smalls = new[] { A(Ability.Intelligence, 1), M(PassiveStat.ManaPct, 0.08), M(PassiveStat.SpellDamage, 1), M(PassiveStat.ManaRegen, 0.2) },
                Notable1 = "Arcane Mind", Notable1Mods = new[] { A(Ability.Intelligence, 2), M(PassiveStat.SpellDC, 1) },
                Notable2 = "Spellweaver", Notable2Mods = new[] { M(PassiveStat.SpellDamage, 3), M(PassiveStat.ManaPct, 0.15) },
                Keystone = "Arcane Overflow", KeystoneStat = PassiveStat.KsArcaneOverflow,
                SkillId = ActiveSkills.ManaShield, SideSmall = A(Ability.Wisdom, 1)
            },
            new Branch
            {
                Key = "rogue", Name = "Rogue", Angle = 135, Primary = Ability.Perception, Secondary = Ability.Luck,
                Smalls = new[] { A(Ability.Perception, 1), M(PassiveStat.CritDamage, 0.10), M(PassiveStat.DropChance, 0.05), M(PassiveStat.GoldFind, 0.10) },
                Notable1 = "Keen Eye", Notable1Mods = new[] { A(Ability.Perception, 2), M(PassiveStat.CritDamage, 0.15) },
                Notable2 = "Fortune's Favour", Notable2Mods = new[] { A(Ability.Luck, 2), M(PassiveStat.DropChance, 0.15), M(PassiveStat.GoldFind, 0.15) },
                Keystone = "Glass Cannon", KeystoneStat = PassiveStat.KsGlassCannon,
                SkillId = ActiveSkills.HuntersMark, SideSmall = A(Ability.Luck, 1)
            },
            new Branch
            {
                Key = "artisan", Name = "Artisan", Angle = 180, Primary = Ability.Wisdom, Secondary = Ability.Intelligence,
                Smalls = new[] { M(PassiveStat.ProductionSpeed, 0.04), M(PassiveStat.SaveMaterials, 0.03), M(PassiveStat.XpPct, 0.04) },
                Notable1 = "Master's Touch", Notable1Mods = new[] { M(PassiveStat.ProductionSpeed, 0.08), M(PassiveStat.SaveMaterials, 0.05) },
                Notable2 = "Workshop Lore", Notable2Mods = new[] { M(PassiveStat.XpPct, 0.10), M(PassiveStat.ProductionSpeed, 0.05) },
                Keystone = "Master Artisan", KeystoneStat = PassiveStat.KsMasterArtisan,
                SkillId = ActiveSkills.ArtisansFocus, SideSmall = M(PassiveStat.ProductionSpeed, 0.04)
            },
            new Branch
            {
                Key = "gatherer", Name = "Gatherer", Angle = 225, Primary = Ability.Endurance, Secondary = Ability.Perception,
                Smalls = new[] { M(PassiveStat.GatherSpeed, 0.04), M(PassiveStat.YieldChance, 0.02), M(PassiveStat.RareFind, 0.20), M(PassiveStat.ContainerCapacity, 0.15) },
                Notable1 = "Prospector", Notable1Mods = new[] { M(PassiveStat.GatherSpeed, 0.08), M(PassiveStat.YieldChance, 0.03) },
                Notable2 = "Packrat", Notable2Mods = new[] { M(PassiveStat.ContainerCapacity, 0.40), M(PassiveStat.YieldChance, 0.03) },
                Keystone = "Patient Gatherer", KeystoneStat = PassiveStat.KsPatientGatherer,
                SkillId = ActiveSkills.BountifulHarvest, SideSmall = M(PassiveStat.GatherSpeed, 0.04)
            },
            new Branch
            {
                Key = "merchant", Name = "Merchant", Angle = 270, Primary = Ability.Charisma, Secondary = Ability.Luck,
                Smalls = new[] { A(Ability.Charisma, 1), M(PassiveStat.SellPrice, 0.04), M(PassiveStat.WorkerSpeed, 0.08), M(PassiveStat.WageReduction, 0.05) },
                Notable1 = "Silver Tongue", Notable1Mods = new[] { A(Ability.Charisma, 2), M(PassiveStat.SellPrice, 0.08) },
                Notable2 = "Foreman", Notable2Mods = new[] { M(PassiveStat.WorkerSpeed, 0.20), M(PassiveStat.OfflineHours, 1) },
                Keystone = "Iron Purse", KeystoneStat = PassiveStat.KsIronPurse,
                SkillId = ActiveSkills.WarCry, SideSmall = A(Ability.Charisma, 1)
            },
            new Branch
            {
                Key = "guardian", Name = "Guardian", Angle = 315, Primary = Ability.Constitution, Secondary = Ability.Endurance,
                Smalls = new[] { A(Ability.Constitution, 1), M(PassiveStat.DamageReduction, 0.01), A(Ability.Endurance, 1), M(PassiveStat.HpRegenPct, 0.10) },
                Notable1 = "Thick Skin", Notable1Mods = new[] { M(PassiveStat.ArmorClass, 1), M(PassiveStat.MaxHpPct, 0.05) },
                Notable2 = "Bulwark", Notable2Mods = new[] { M(PassiveStat.ArmorClass, 1), M(PassiveStat.DamageReduction, 0.02), M(PassiveStat.SavingThrows, 1) },
                Keystone = "Unwavering Stance", KeystoneStat = PassiveStat.KsUnwavering,
                SkillId = ActiveSkills.SecondWind, SideSmall = M(PassiveStat.SavingThrows, 1)
            },
        };

        const double Step = 0.75;

        public static PassiveTreeDef Create()
        {
            var tree = new PassiveTreeDef();
            tree.Add(new PassiveNode { Id = PassiveTreeDef.StartId, Name = "Emberborn", Kind = PassiveNodeKind.Start, X = 0, Y = 0 });

            var branches = Branches;
            foreach (var b in branches) BuildBranch(tree, b);

            // Bridges between neighbouring branches: inner (third node) and outer (seventh node).
            for (int i = 0; i < branches.Length; i++)
            {
                var a = branches[i];
                var c = branches[(i + 1) % branches.Length];
                double mid = a.Angle + 22.5;
                var inner = Node(tree, "bridge_" + a.Key + "_" + c.Key + "_in", a.Name + "-" + c.Name + " Path", PassiveNodeKind.Small,
                    3 * Step + 1.0 - Step, mid, a.Key);
                inner.Mods.Add(A(a.Primary, 1));
                inner.Mods.Add(A(c.Primary, 1));
                tree.Link(inner.Id, a.Key + "_3");
                tree.Link(inner.Id, c.Key + "_3");

                var outer = Node(tree, "bridge_" + a.Key + "_" + c.Key + "_out", a.Name + "-" + c.Name + " Crossing", PassiveNodeKind.Small,
                    7 * Step + 1.0 - Step, mid, a.Key);
                outer.Mods.Add(A(a.Secondary, 1));
                outer.Mods.Add(A(c.Secondary, 1));
                tree.Link(outer.Id, a.Key + "_7");
                tree.Link(outer.Id, c.Key + "_7");
            }
            return tree;
        }

        static void BuildBranch(PassiveTreeDef tree, Branch b)
        {
            // Spoke positions 1..10: s s s N s s s N s K
            string previous = PassiveTreeDef.StartId;
            int small = 0;
            for (int i = 1; i <= 10; i++)
            {
                double r = 1.0 + (i - 1) * Step;
                PassiveNode node;
                if (i == 4)
                {
                    node = Node(tree, b.Key + "_" + i, b.Notable1, PassiveNodeKind.Notable, r, b.Angle, b.Key);
                    node.Mods.AddRange(b.Notable1Mods);
                }
                else if (i == 8)
                {
                    node = Node(tree, b.Key + "_" + i, b.Notable2, PassiveNodeKind.Notable, r, b.Angle, b.Key);
                    node.Mods.AddRange(b.Notable2Mods);
                }
                else if (i == 10)
                {
                    node = Node(tree, b.Key + "_" + i, b.Keystone, PassiveNodeKind.Keystone, r + 0.15, b.Angle, b.Key);
                    node.Mods.Add(new PassiveMod(b.KeystoneStat, 1));
                }
                else
                {
                    var mod = b.Smalls[small++ % b.Smalls.Length];
                    node = Node(tree, b.Key + "_" + i, b.Name, PassiveNodeKind.Small, r, b.Angle, b.Key);
                    node.Mods.Add(mod);
                }
                tree.Link(previous, node.Id);
                previous = node.Id;
            }

            // Active skill side path off the first notable.
            var side = Node(tree, b.Key + "_side", b.Name, PassiveNodeKind.Small, 4 * Step + 1.0 - Step + 0.55, b.Angle + 14, b.Key);
            side.Mods.Add(b.SideSmall);
            tree.Link(b.Key + "_4", side.Id);
            var skillDef = ActiveSkills.Get(b.SkillId);
            var skill = Node(tree, b.Key + "_skill", skillDef.Name, PassiveNodeKind.Skill, 4 * Step + 1.0 - Step + 1.2, b.Angle + 19, b.Key);
            skill.ActiveSkillId = b.SkillId;
            tree.Link(side.Id, skill.Id);

            if (b.Key == "ranger")
            {
                var step = ActiveSkills.Get(ActiveSkills.Shadowstep);
                var shadow = Node(tree, "ranger_shadowstep", step.Name, PassiveNodeKind.Skill, 8 * Step + 1.0 - Step + 0.7, b.Angle - 13, b.Key);
                shadow.ActiveSkillId = ActiveSkills.Shadowstep;
                tree.Link(b.Key + "_8", shadow.Id);
            }
        }

        static PassiveNode Node(PassiveTreeDef tree, string id, string name, PassiveNodeKind kind, double radius, double angleDegrees, string branch)
        {
            double rad = angleDegrees * Math.PI / 180.0;
            return tree.Add(new PassiveNode
            {
                Id = id, Name = name, Kind = kind, Branch = branch,
                X = Math.Round(radius * Math.Sin(rad), 3),
                Y = Math.Round(-radius * Math.Cos(rad), 3)
            });
        }
    }
}
