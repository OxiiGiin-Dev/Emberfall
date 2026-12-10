using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// The whole game simulation: character, skills, storage and the idle activity loop.
    /// Engine-free so it can be unit tested and simulated offline.
    /// Derived stats live in EmberfallGame.Stats.cs; items and equipment in EmberfallGame.Items.cs;
    /// economy, talents, prestige, containers and workers in EmberfallGame.Economy.cs.
    /// </summary>
    public sealed partial class EmberfallGame
    {
        public readonly GameContent Content;
        public readonly CharacterSheet Character = new CharacterSheet();
        public readonly SkillSet Skills = new SkillSet();
        /// <summary>Path of Exile-style passive tree, bought with skill points. Resets on prestige.</summary>
        public readonly PassiveTree Tree;
        public readonly Backpack Backpack;
        public readonly Bank Bank;
        public readonly Equipment Equipment;
        public readonly Toolbelt Toolbelt;
        public readonly GatherContainer[] Containers;
        public readonly Worker[] Workers;

        /// <summary>
        /// Idle convenience: when on, production pulls missing inputs from the bank and
        /// output that doesn't fit in the backpack goes straight to the bank.
        /// </summary>
        public bool BankLink = true;

        public double Gold;
        public int PrestigeLevel;

        /// <summary>A one-off message produced while loading (for example a save migration).</summary>
        public string LoadNotice { get; private set; }

        /// <summary>Bumped on every state change so the UI knows when to redraw.</summary>
        public int Revision { get; private set; }

        public ActivityDef CurrentActivity { get; private set; }
        double _progressSeconds;

        readonly Random _rng;

        public event Action<string> Message;
        public event Action<string, int> ItemGained;
        public event Action<SkillId, double> XpGained;

        public EmberfallGame(GameContent content, int seed = 0)
        {
            Content = content;
            Tree = new PassiveTree(content.Tree);
            Backpack = new Backpack(content.Items);
            Bank = new Bank(content.Items);
            Equipment = new Equipment(content.Items);
            Toolbelt = new Toolbelt(content.Items);
            Containers = new GatherContainer[ContainerInfo.Skills.Length];
            Workers = new Worker[ContainerInfo.Skills.Length];
            for (int i = 0; i < ContainerInfo.Skills.Length; i++)
            {
                Containers[i] = new GatherContainer(ContainerInfo.Skills[i]);
                Workers[i] = new Worker(ContainerInfo.Skills[i]);
            }
            _rng = seed == 0 ? new Random() : new Random(seed);
        }

        // ------------------------------------------------------------------ setup

        public void NewGame()
        {
            Character.ResetToCreation();
            PrestigeLevel = 0;
            _quests.Clear();
            _kills.Clear();
            _manualOnly.Clear();
            ResetRun();
            Say("Welcome to Emberfall. Spend your " + CharacterSheet.CreationPointBudget + " ability points, then pick a skill to train.");
        }

        /// <summary>Resets everything a prestige resets: skills, talents, items, gold, containers, workers.</summary>
        void ResetRun()
        {
            StopActivity(null);
            StopCombat(null);
            Skills.Reset();
            Tree.Reset(PrestigeStartingPoints);
            ResetActiveSkills();
            Backpack.Clear();
            Bank.Clear();
            Equipment.Clear();
            Toolbelt.Clear();
            foreach (var c in Containers) c.Reset();
            foreach (var w in Workers) w.Reset();
            Gold = 0;
            foreach (var item in Content.StarterBackpack) Backpack.Add(item.ItemId, item.Count);
            foreach (var item in Content.StarterBank) Bank.Add(item.ItemId, item.Count);
            foreach (var id in Content.StarterToolbelt)
            {
                var def = Def(id);
                if (def != null) Toolbelt.Set(def.Tool, def.Id);
            }
            ResetVitals();
            Touch();
        }

        public void Touch() => Revision++;

        void Say(string text)
        {
            Message?.Invoke(text);
        }

        ItemDef Def(string id) => Content.Items.Get(id);

        public GatherContainer GetContainer(SkillId skill)
        {
            int i = ContainerInfo.IndexOf(skill);
            return i < 0 ? null : Containers[i];
        }

        public Worker GetWorker(SkillId skill)
        {
            int i = ContainerInfo.IndexOf(skill);
            return i < 0 ? null : Workers[i];
        }

        // ------------------------------------------------------------------ requirements

        public bool MeetsRequirements(ItemDef def, out string reason)
        {
            reason = null;
            if (Character.Level < def.RequiredCharacterLevel)
            {
                reason = "Requires character level " + def.RequiredCharacterLevel + ".";
                return false;
            }
            if (def.HasSkillRequirement && Skills.Level(def.RequiredSkill) < def.RequiredSkillLevel)
            {
                reason = "Requires " + SkillInfo.Name(def.RequiredSkill) + " level " + def.RequiredSkillLevel + ".";
                return false;
            }
            if (def.RequiredDefenseLevel > 1 && Skills.Level(SkillId.Defense) < def.RequiredDefenseLevel)
            {
                reason = "Requires Defense level " + def.RequiredDefenseLevel + ".";
                return false;
            }
            return true;
        }

        /// <summary>Best usable tool tier of a type on the toolbelt, in the backpack or worn. 0 if none.</summary>
        public int BestToolTier(ToolType tool)
        {
            int best = 0;
            string unused;
            for (int i = 0; i < Backpack.Size; i++)
            {
                var s = Backpack.Get(i);
                if (s.IsEmpty) continue;
                var def = Def(s.itemId);
                if (def != null && def.Tool == tool && def.ToolTier > best && MeetsRequirements(def, out unused)) best = def.ToolTier;
            }
            foreach (var def in Equipment.Worn())
                if (def.Tool == tool && def.ToolTier > best && MeetsRequirements(def, out unused)) best = def.ToolTier;
            var belt = Toolbelt.GetDef(tool);
            if (belt != null && belt.ToolTier > best && MeetsRequirements(belt, out unused)) best = belt.ToolTier;
            return best;
        }

        int ContainersCount(string itemId)
        {
            int n = 0;
            foreach (var c in Containers) n += c.Count(itemId);
            return n;
        }

        /// <summary>Items an activity can use: backpack, containers, plus the bank when Bank Link is on.</summary>
        public int AvailableInput(string itemId)
        {
            int n = Backpack.Count(itemId) + ContainersCount(itemId);
            if (BankLink) n += Bank.Count(itemId);
            return n;
        }

        /// <summary>Everything you own of an item, wherever it is (used for crafting and upgrades).</summary>
        public int CountAnywhere(string itemId) => Backpack.Count(itemId) + ContainersCount(itemId) + Bank.Count(itemId);

        /// <summary>Removes items from the backpack first, then containers, then the bank.</summary>
        void Consume(string itemId, int count)
        {
            int left = count - Backpack.Remove(itemId, count);
            foreach (var c in Containers)
            {
                if (left <= 0) break;
                left -= c.Remove(itemId, left);
            }
            if (left > 0) Bank.Remove(itemId, left);
        }

        public bool LevelMet(ActivityDef a) => Skills.Level(a.Skill) >= a.Level;

        public bool CanRun(ActivityDef a, out string reason)
        {
            reason = null;
            if (!LevelMet(a))
            {
                reason = "Requires " + SkillInfo.Name(a.Skill) + " level " + a.Level + ".";
                return false;
            }
            if (a.Tool != ToolType.None && BestToolTier(a.Tool) < a.ToolTier)
            {
                reason = "You need " + Content.ToolTierName(a.Tool, a.ToolTier) + " or better.";
                return false;
            }
            foreach (var input in a.Inputs)
            {
                if (AvailableInput(input.ItemId) < input.Count)
                {
                    var def = Def(input.ItemId);
                    reason = "You've run out of " + (def != null ? def.Name.ToLowerInvariant() : input.ItemId) + ".";
                    return false;
                }
            }
            if (!HasRoomFor(a))
            {
                reason = "Your backpack is full.";
                return false;
            }
            return true;
        }

        GatherContainer OutputContainer(ActivityDef a)
        {
            if (!a.IsGathering) return null;
            var c = GetContainer(a.Skill);
            return c != null && c.Owned ? c : null;
        }

        public int ContainerCapacity(GatherContainer c)
        {
            return (int)Math.Floor(c.BaseCapacity * (1 + Passive(PassiveStat.ContainerCapacity)));
        }

        bool HasRoomFor(ActivityDef a)
        {
            var container = OutputContainer(a);
            int containerSpace = container != null ? ContainerCapacity(container) - container.Total : 0;

            // Production frees backpack slots as it consumes inputs, so count those too.
            int freed = 0;
            foreach (var input in a.Inputs)
            {
                var def = Def(input.ItemId);
                if (def != null && !def.Stackable) freed += Math.Min(input.Count, Backpack.Count(input.ItemId));
            }
            int needed = 0;
            foreach (var output in a.Outputs)
            {
                var def = Def(output.ItemId);
                if (def == null) continue;
                if (containerSpace >= output.Count)
                {
                    containerSpace -= output.Count;
                    continue;
                }
                if (def.Stackable)
                {
                    if (Backpack.SpaceFor(output.ItemId) > 0) continue;
                    if (BankLink && Bank.CanAdd(output.ItemId)) continue;
                    needed += 1;
                }
                else
                {
                    needed += output.Count;
                }
            }
            if (needed <= Backpack.FreeSlots + freed) return true;
            if (!BankLink) return false;
            foreach (var output in a.Outputs) if (!Bank.CanAdd(output.ItemId)) return false;
            return true;
        }

        /// <summary>Speed for this activity: the skill's speed (abilities, talents) times the tool bonus.</summary>
        public double SpeedMultiplier(ActivityDef a)
        {
            double speed = SkillSpeed(a.Skill);
            if (a.Tool != ToolType.None)
            {
                int extraTiers = Math.Max(0, BestToolTier(a.Tool) - a.ToolTier);
                speed *= 1 + 0.15 * extraTiers;
            }
            return speed;
        }

        /// <summary>Real seconds one cycle of this activity takes for this character.</summary>
        public double CycleSeconds(ActivityDef a) => a.Seconds / SpeedMultiplier(a);

        public float ActivityProgress
        {
            get
            {
                if (CurrentActivity == null) return 0f;
                return (float)Math.Max(0, Math.Min(1, _progressSeconds / CurrentActivity.Seconds));
            }
        }

        // ------------------------------------------------------------------ activity loop

        public bool StartActivity(string activityId)
        {
            var a = Content.Activities.Get(activityId);
            if (a == null) return false;
            if (!Character.CreationComplete)
            {
                Say("Finish creating your character first (Character tab).");
                return false;
            }
            string reason;
            if (!CanRun(a, out reason))
            {
                Say(reason);
                return false;
            }
            if (CurrentActivity != a) _progressSeconds = 0;
            StopCombat(null);
            CurrentActivity = a;
            Say("You begin: " + a.Name + ".");
            Touch();
            return true;
        }

        public void StopActivity(string reason)
        {
            if (CurrentActivity == null) return;
            CurrentActivity = null;
            _progressSeconds = 0;
            if (!string.IsNullOrEmpty(reason)) Say(reason);
            Touch();
        }

        /// <summary>Advances the player's activity and every hired worker by real <paramref name="deltaSeconds"/>.</summary>
        public void Tick(double deltaSeconds)
        {
            if (deltaSeconds <= 0) return;
            if (!InCombat)
            {
                if (CurrentActivity != null && HasSkillingSkill)
                {
                    // Small steps so skilling buffs (Artisan's Focus, Bountiful Harvest) last the right time offline too.
                    double left = deltaSeconds;
                    while (left > 0 && CurrentActivity != null)
                    {
                        double step = Math.Min(left, 2.0);
                        TickActiveSkills(step);
                        UseSkillingSkills();
                        TickPlayer(step);
                        left -= step;
                    }
                }
                else
                {
                    TickActiveSkills(deltaSeconds);
                    TickPlayer(deltaSeconds);
                }
            }
            else
            {
                TickPlayer(deltaSeconds);
            }
            TickCombat(deltaSeconds);
            TickWorkers(deltaSeconds);
        }

        void TickPlayer(double deltaSeconds)
        {
            if (CurrentActivity == null) return;
            _progressSeconds += deltaSeconds * SpeedMultiplier(CurrentActivity);

            int guard = 0;
            while (CurrentActivity != null && _progressSeconds >= CurrentActivity.Seconds && guard++ < 200000)
            {
                _progressSeconds -= CurrentActivity.Seconds;
                CompleteCycle(CurrentActivity);
            }
        }

        void CompleteCycle(ActivityDef a)
        {
            string reason;
            if (!CanRun(a, out reason))
            {
                StopActivity(reason + " You stop " + a.Name.ToLowerInvariant() + ".");
                return;
            }

            bool conserved = !a.IsGathering && a.Inputs.Length > 0 && _rng.NextDouble() < ConservationChance;
            if (!conserved)
                foreach (var input in a.Inputs) Consume(input.ItemId, input.Count);

            int batches = 1;
            if (a.IsGathering && _rng.NextDouble() < BonusYieldChance) batches = 2;
            var container = OutputContainer(a);
            foreach (var output in a.Outputs) Store(output.ItemId, output.Count * batches, container);

            if (a.IsGathering) RollRareFind(a.Skill);
            if (a.Skill == SkillId.Mining) RollGem();

            double xp = a.Xp * XpMultiplier;
            int skillLevels = Skills.AddXp(a.Skill, xp);
            XpGained?.Invoke(a.Skill, xp);
            if (skillLevels > 0)
            {
                Tree.AddPoints(skillLevels);
                Say("Level up! " + SkillInfo.Name(a.Skill) + " is now level " + Skills.Level(a.Skill)
                    + ". +" + skillLevels + " skill point" + (skillLevels > 1 ? "s" : "") + ".");
                if (Skills.Level(a.Skill) >= XpTable.MaxLevel)
                    Say("You've mastered " + SkillInfo.Name(a.Skill) + "! Claim its mastery cloak on the Skills tab.");
            }

            int charLevels = Character.AddXp(xp * CharacterSheet.CharacterXpShare);
            if (charLevels > 0)
                Say("Character level " + Character.Level + "! You gained " + charLevels * CharacterSheet.PointsPerLevel + " ability point(s).");

            Touch();
        }

        void RollRareFind(SkillId skill)
        {
            var rareId = Content.RareFind(skill);
            if (rareId == null || _rng.NextDouble() >= RareFindChance) return;
            Store(rareId, 1, null);
            var def = Def(rareId);
            Say("Rare find! You discover a " + (def != null ? def.Name.ToLowerInvariant() : rareId) + ".");
        }

        void RollGem()
        {
            if (_rng.NextDouble() >= GemChance) return;
            var table = Content.GemTable();
            int total = 0;
            foreach (var kv in table) total += kv.Value;
            int roll = _rng.Next(total);
            foreach (var kv in table)
            {
                roll -= kv.Value;
                if (roll >= 0) continue;
                Store(kv.Key, 1, null);
                var def = Def(kv.Key);
                Say("You find an " + (def != null ? def.Name.ToLowerInvariant() : kv.Key) + ".");
                return;
            }
        }

        /// <summary>Puts output in the container first (if any), then the backpack, then the bank when Bank Link is on.</summary>
        void Store(string itemId, int amount, GatherContainer container)
        {
            int left = amount;
            if (container != null)
            {
                int put = Math.Min(left, Math.Max(0, ContainerCapacity(container) - container.Total));
                container.Add(itemId, put);
                left -= put;
            }
            if (left > 0) left -= Backpack.Add(itemId, left);
            if (left > 0 && BankLink) Bank.Add(itemId, left);
            if (amount > 0) ItemGained?.Invoke(itemId, amount);
        }

        /// <summary>
        /// Simulates time spent away, up to <see cref="OfflineCapSeconds"/>. Returns a readable summary,
        /// or null if nothing happened.
        /// </summary>
        public string ApplyOfflineProgress(double secondsAway)
        {
            if (secondsAway < 5) return null;
            bool anyWorker = false;
            foreach (var w in Workers) if (w.Hired && !w.Paused && w.ActivityId != null) anyWorker = true;
            if (CurrentActivity == null && !InCombat && !anyWorker) return null;

            double seconds = Math.Min(secondsAway, OfflineCapSeconds);
            var items = new Dictionary<string, int>();
            var xp = new Dictionary<SkillId, double>();
            Action<string, int> onItem = (id, n) => { int c; items.TryGetValue(id, out c); items[id] = c + n; };
            Action<SkillId, double> onXp = (s, x) => { double c; xp.TryGetValue(s, out c); xp[s] = c + x; };
            ItemGained += onItem;
            XpGained += onXp;
            int totalBefore = Skills.TotalLevel;
            double goldBefore = Gold;
            try
            {
                Tick(seconds);
            }
            finally
            {
                ItemGained -= onItem;
                XpGained -= onXp;
            }

            if (items.Count == 0 && xp.Count == 0) return null;
            var parts = new List<string>();
            foreach (var kv in xp) parts.Add("+" + Math.Round(kv.Value).ToString("N0") + " " + SkillInfo.Name(kv.Key) + " XP");
            foreach (var kv in items)
            {
                var def = Def(kv.Key);
                parts.Add(kv.Value + " x " + (def != null ? def.Name : kv.Key));
            }
            double goldChange = Gold - goldBefore;
            if (goldChange >= 1) parts.Add("+" + Math.Round(goldChange).ToString("N0") + " gold");
            else if (goldChange <= -1) parts.Add(Math.Round(-goldChange).ToString("N0") + " gold spent on wages");
            int levelsGained = Skills.TotalLevel - totalBefore;
            string head = "While you were away (" + FormatDuration(seconds) + "): ";
            string tail = levelsGained > 0 ? " (+" + levelsGained + " skill levels)" : "";
            if (secondsAway > seconds) tail += " Your offline cap is " + FormatDuration(OfflineCapSeconds) + " (Endurance raises it).";
            return head + string.Join(", ", parts) + tail;
        }

        public static string FormatDuration(double seconds)
        {
            var t = TimeSpan.FromSeconds(seconds);
            if (t.TotalHours >= 1) return (int)t.TotalHours + "h " + t.Minutes + "m";
            if (t.TotalMinutes >= 1) return t.Minutes + "m " + t.Seconds + "s";
            return t.Seconds + "s";
        }

        // ------------------------------------------------------------------ character

        public bool IncreaseAbility(Ability a)
        {
            bool ok = Character.Increase(a);
            if (ok) Touch();
            return ok;
        }

        public bool DecreaseAbility(Ability a)
        {
            bool ok = Character.Decrease(a);
            if (ok) Touch();
            return ok;
        }

        public void ConfirmAbilities()
        {
            bool wasCreation = !Character.CreationComplete;
            if (!Character.Confirm()) return;
            Say(wasCreation ? Character.Name + " is ready for adventure." : "Ability points spent.");
            Touch();
        }

        public void ResetPendingAbilities()
        {
            Character.ClearPending();
            Touch();
        }

        public void Rename(string name)
        {
            name = (name ?? "").Trim();
            if (name.Length == 0 || name.Length > 20) return;
            Character.Name = name;
            Touch();
        }

        // ------------------------------------------------------------------ save / load

        public SaveData ToSave(DateTime utcNow)
        {
            var save = new SaveData();
            save.savedUtcTicks = utcNow.Ticks;
            Character.WriteTo(save);
            Skills.WriteTo(save);
            Tree.WriteTo(save);
            save.backpack = Backpack.ToArray();
            save.bank = Bank.ToList();
            save.worn = Equipment.ToArray();
            save.toolbelt = Toolbelt.ToArray();
            save.bankLink = BankLink;
            save.activityId = CurrentActivity != null ? CurrentActivity.Id : null;
            save.activityProgress = _progressSeconds;
            save.gold = Gold;
            save.prestigeLevel = PrestigeLevel;
            WriteCombat(save);
            WriteActiveSkills(save);
            WriteQuests(save);
            save.containers = new List<ContainerSave>();
            foreach (var c in Containers) save.containers.Add(c.ToSave());
            save.workers = new List<WorkerSave>();
            foreach (var w in Workers) save.workers.Add(w.ToSave());
            return save;
        }

        /// <summary>
        /// Save version 6: the old Melee skill (id 7) is now Attack; Strength gets the same XP, and Vitality gets
        /// Defense's XP (Vitality would have earned about as much). Returns the levels gained, for skill points.
        /// </summary>
        int SplitOldMeleeSkill()
        {
            double melee = Skills.Xp(SkillId.Attack);
            double defense = Skills.Xp(SkillId.Defense);
            int levels = Skills.AddXp(SkillId.Strength, melee);
            levels += Skills.AddXp(SkillId.Vitality, defense);
            return levels;
        }

        public void Load(SaveData save)
        {
            LoadNotice = null;
            bool newAbilities = Character.ReadFrom(save);
            Skills.ReadFrom(save);
            int splitLevels = save.version < 6 ? SplitOldMeleeSkill() : 0;
            Tree.ReadFrom(save);
            if (splitLevels > 0) Tree.AddPoints(splitLevels);
            Backpack.Load(save.backpack);
            Bank.Load(save.bank);
            if (save.version >= 3) Equipment.Load(save.worn);
            else Equipment.LoadLegacy(save.equipment);
            Toolbelt.Load(save.toolbelt);
            BankLink = save.bankLink;
            CurrentActivity = Content.Activities.Get(save.activityId);
            _progressSeconds = CurrentActivity != null ? Math.Max(0, save.activityProgress) : 0;
            Gold = Math.Max(0, save.gold);
            PrestigeLevel = Math.Max(0, save.prestigeLevel);

            foreach (var c in Containers) c.Load(FindContainerSave(save, c.Skill), Content.Items);
            foreach (var w in Workers) w.Load(FindWorkerSave(save, w.Skill));

            ReadQuests(save);
            ReadActiveSkills(save);
            ReadCombat(save);

            // Saves from before the passive tree: refund every skill point spent on the old upgrades.
            if (save.version < 5 && save.talentRanks != null)
            {
                int refunded = 0;
                foreach (var rank in save.talentRanks) refunded += Math.Max(0, Math.Min(5, rank)) * (Math.Max(0, Math.Min(5, rank)) + 1) / 2;
                Tree.AddPoints(refunded);
                LoadNotice = "Skill points now buy nodes on the new passive tree (Skill tree tab). "
                             + (refunded > 0 ? refunded + " points from your old upgrades were refunded. " : "")
                             + "You have " + Tree.Points + " points to spend.";
            }

            if (save.version < 6 && save.version >= 4)
                LoadNotice = (LoadNotice != null ? LoadNotice + " " : "")
                             + "Melee is now Attack + Strength, and the new Vitality skill holds your hit points. Your Melee XP went to both, Vitality took over from Defense's HP"
                             + (splitLevels > 0 ? ", and you got " + splitLevels + " skill points for the new levels." : ".")
                             + " Pick a training stance on the Combat tab.";

            // Saves from before skill points existed: award one point per level already earned.
            if (save.version < 2) Tree.AddPoints(Skills.TotalLevel - SkillInfo.Count);

            bool beltEmpty = true;
            foreach (var type in Toolbelt.Types) if (Toolbelt.Get(type) != null) beltEmpty = false;
            if (save.version < 3 || beltEmpty) MoveCarriedToolsToToolbelt();

            if (newAbilities)
            {
                LoadNotice = Character.CreationComplete
                    ? "New abilities (Perception, Luck, Agility, Endurance) were added. You received "
                      + (CharacterSheet.CreationPointBudget - 27) + " ability points to spend on the Character tab."
                    : "New abilities (Perception, Luck, Agility, Endurance) were added, and point-buy is now "
                      + CharacterSheet.CreationPointBudget + " points. Your character sheet is open again: spend the extra points and confirm.";
                if (!Character.CreationComplete) CurrentActivity = null;
            }
            Touch();
        }

        /// <summary>
        /// Older saves carried tools in the backpack or bank. Put the best of each type on the toolbelt
        /// (worn tools stay worn).
        /// </summary>
        void MoveCarriedToolsToToolbelt()
        {
            foreach (var type in Toolbelt.Types)
            {
                if (Toolbelt.Get(type) != null) continue;
                ItemDef best = null;
                foreach (var def in Content.Items.All)
                {
                    if (def.Tool != type || Backpack.Count(def.Id) + Bank.Count(def.Id) == 0) continue;
                    if (best == null || def.ToolTier > best.ToolTier) best = def;
                }
                if (best == null) continue;
                if (Backpack.Remove(best.Id, 1) == 0) Bank.Remove(best.Id, 1);
                Toolbelt.Set(type, best.Id);
            }
        }

        static ContainerSave FindContainerSave(SaveData save, SkillId skill)
        {
            if (save.containers == null) return null;
            foreach (var c in save.containers) if (c != null && c.skill == (int)skill) return c;
            return null;
        }

        static WorkerSave FindWorkerSave(SaveData save, SkillId skill)
        {
            if (save.workers == null) return null;
            foreach (var w in save.workers) if (w != null && w.skill == (int)skill) return w;
            return null;
        }
    }
}
