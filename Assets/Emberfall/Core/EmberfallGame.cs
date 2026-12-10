using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// The whole game simulation: character, skills, storage and the idle activity loop.
    /// Engine-free so it can be unit tested and simulated offline.
    /// </summary>
    public sealed class EmberfallGame
    {
        /// <summary>Offline progress is capped so a long break doesn't break the economy.</summary>
        public const double MaxOfflineSeconds = 8 * 60 * 60;

        public readonly GameContent Content;
        public readonly CharacterSheet Character = new CharacterSheet();
        public readonly SkillSet Skills = new SkillSet();
        public readonly Backpack Backpack;
        public readonly Bank Bank;
        public readonly Equipment Equipment;

        /// <summary>
        /// Idle convenience: when on, production pulls missing inputs from the bank and
        /// output that doesn't fit in the backpack goes straight to the bank.
        /// </summary>
        public bool BankLink = true;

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
            Backpack = new Backpack(content.Items);
            Bank = new Bank(content.Items);
            Equipment = new Equipment(content.Items);
            _rng = seed == 0 ? new Random() : new Random(seed);
        }

        // ------------------------------------------------------------------ setup

        public void NewGame()
        {
            Character.ResetToCreation();
            Skills.Reset();
            Backpack.Clear();
            Bank.Clear();
            Equipment.Clear();
            StopActivity(null);
            foreach (var item in Content.StarterBackpack) Backpack.Add(item.ItemId, item.Count);
            foreach (var item in Content.StarterBank) Bank.Add(item.ItemId, item.Count);
            Say("Welcome to Emberfall. Spend your 27 ability points, then pick a skill to train.");
            Touch();
        }

        public void Touch() => Revision++;

        void Say(string text)
        {
            Message?.Invoke(text);
        }

        ItemDef Def(string id) => Content.Items.Get(id);

        // ------------------------------------------------------------------ derived stats

        public int EffectiveScore(Ability a)
        {
            int score = Character.BaseScore(a);
            foreach (var def in Equipment.Worn()) score += def.Bonus(a);
            return score;
        }

        public int Mod(Ability a) => AbilityInfo.Modifier(EffectiveScore(a));

        public int EquipmentBonus(Ability a)
        {
            int bonus = 0;
            foreach (var def in Equipment.Worn()) bonus += def.Bonus(a);
            return bonus;
        }

        public int MaxHitpoints => Math.Max(10, 50 + 5 * (Character.Level - 1) + 10 * Mod(Ability.Constitution));

        public int AttackRating
        {
            get
            {
                int attack = 0;
                foreach (var def in Equipment.Worn()) attack += def.Attack;
                return Math.Max(0, attack + 2 * Mod(Ability.Strength));
            }
        }

        public int DefenseRating
        {
            get
            {
                int defense = 0;
                foreach (var def in Equipment.Worn()) defense += def.Defense;
                return Math.Max(0, defense + 2 * Mod(Ability.Dexterity));
            }
        }

        public double GatheringSpeed => Math.Max(0.5, 1 + 0.04 * Mod(Ability.Dexterity));
        public double ProductionSpeed => Math.Max(0.5, 1 + 0.04 * Mod(Ability.Intelligence));
        public double XpMultiplier => Math.Max(0.5, 1 + 0.03 * Mod(Ability.Wisdom));
        public double BonusYieldChance => Math.Max(0, 0.02 * Mod(Ability.Charisma));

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
            return true;
        }

        /// <summary>Best usable tool tier of a type carried in the backpack or worn. 0 if none.</summary>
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
            return best;
        }

        /// <summary>Items available to an activity: backpack, plus bank when Bank Link is on.</summary>
        public int AvailableInput(string itemId)
        {
            int n = Backpack.Count(itemId);
            if (BankLink) n += Bank.Count(itemId);
            return n;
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

        bool HasRoomFor(ActivityDef a)
        {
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

        public double SpeedMultiplier(ActivityDef a)
        {
            double speed = a.IsGathering ? GatheringSpeed : ProductionSpeed;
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

        /// <summary>Advances the idle loop by real <paramref name="deltaSeconds"/>.</summary>
        public void Tick(double deltaSeconds)
        {
            if (CurrentActivity == null || deltaSeconds <= 0) return;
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

            foreach (var input in a.Inputs)
            {
                int fromPack = Backpack.Remove(input.ItemId, input.Count);
                if (fromPack < input.Count) Bank.Remove(input.ItemId, input.Count - fromPack);
            }

            int batches = 1;
            if (a.IsGathering && _rng.NextDouble() < BonusYieldChance) batches = 2;
            foreach (var output in a.Outputs) Store(output.ItemId, output.Count * batches);

            double xp = a.Xp * XpMultiplier;
            int skillLevels = Skills.AddXp(a.Skill, xp);
            XpGained?.Invoke(a.Skill, xp);
            if (skillLevels > 0)
                Say("Level up! " + SkillInfo.Name(a.Skill) + " is now level " + Skills.Level(a.Skill) + ".");

            int charLevels = Character.AddXp(xp * CharacterSheet.CharacterXpShare);
            if (charLevels > 0)
                Say("Character level " + Character.Level + "! You gained " + charLevels * CharacterSheet.PointsPerLevel + " ability point(s).");

            Touch();
        }

        void Store(string itemId, int amount)
        {
            int added = Backpack.Add(itemId, amount);
            int left = amount - added;
            if (left > 0 && BankLink) Bank.Add(itemId, left);
            if (amount > 0) ItemGained?.Invoke(itemId, amount);
        }

        /// <summary>
        /// Simulates time spent away. Returns a readable summary, or null if nothing happened.
        /// </summary>
        public string ApplyOfflineProgress(double secondsAway)
        {
            if (CurrentActivity == null || secondsAway < 5) return null;
            double seconds = Math.Min(secondsAway, MaxOfflineSeconds);
            var activity = CurrentActivity;

            var items = new Dictionary<string, int>();
            var xp = new Dictionary<SkillId, double>();
            Action<string, int> onItem = (id, n) => { int c; items.TryGetValue(id, out c); items[id] = c + n; };
            Action<SkillId, double> onXp = (s, x) => { double c; xp.TryGetValue(s, out c); xp[s] = c + x; };
            ItemGained += onItem;
            XpGained += onXp;
            int levelBefore = Skills.Level(activity.Skill);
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
            int levelsGained = Skills.Level(activity.Skill) - levelBefore;
            string head = "While you were away (" + FormatDuration(seconds) + "): ";
            string tail = levelsGained > 0 ? " (+" + levelsGained + " " + SkillInfo.Name(activity.Skill) + " levels)" : "";
            return head + string.Join(", ", parts) + tail;
        }

        static string FormatDuration(double seconds)
        {
            var t = TimeSpan.FromSeconds(seconds);
            if (t.TotalHours >= 1) return (int)t.TotalHours + "h " + t.Minutes + "m";
            if (t.TotalMinutes >= 1) return t.Minutes + "m " + t.Seconds + "s";
            return t.Seconds + "s";
        }

        // ------------------------------------------------------------------ storage actions

        public bool Equip(int backpackIndex)
        {
            var stack = Backpack.Get(backpackIndex);
            if (stack.IsEmpty) return false;
            var def = Def(stack.itemId);
            if (def == null || !def.IsEquippable)
            {
                Say("You can't wear that.");
                return false;
            }
            string reason;
            if (!MeetsRequirements(def, out reason))
            {
                Say(reason);
                return false;
            }

            var previous = Equipment.Get(def.Slot);
            if (def.Stackable && stack.count > 1)
            {
                // Only one goes on; the rest stays in the backpack.
                if (previous != null && Backpack.SpaceFor(previous) <= 0)
                {
                    Say("You need a free backpack slot to swap that.");
                    return false;
                }
                Backpack.Set(backpackIndex, new ItemStack(stack.itemId, stack.count - 1));
                if (previous != null) Backpack.Add(previous, 1);
            }
            else
            {
                Backpack.Set(backpackIndex, previous != null ? new ItemStack(previous, 1) : ItemStack.Empty);
            }
            Equipment.Set(def.Slot, def.Id);
            Touch();
            return true;
        }

        public bool EquipFromBank(int bankIndex)
        {
            if (bankIndex < 0 || bankIndex >= Bank.UsedSlots) return false;
            var stack = Bank.Get(bankIndex);
            var def = Def(stack.itemId);
            if (def == null || !def.IsEquippable)
            {
                Say("You can't wear that.");
                return false;
            }
            string reason;
            if (!MeetsRequirements(def, out reason))
            {
                Say(reason);
                return false;
            }
            var previous = Equipment.Get(def.Slot);
            if (previous != null && !Bank.CanAdd(previous))
            {
                Say("Your bank is full.");
                return false;
            }
            Bank.Remove(def.Id, 1);
            if (previous != null) Bank.Add(previous, 1);
            Equipment.Set(def.Slot, def.Id);
            Touch();
            return true;
        }

        public bool Unequip(EquipSlot slot, bool toBank)
        {
            var id = Equipment.Get(slot);
            if (id == null) return false;
            if (toBank)
            {
                if (!Bank.Add(id, 1))
                {
                    Say("Your bank is full.");
                    return false;
                }
            }
            else if (Backpack.Add(id, 1) == 0)
            {
                Say("Your backpack is full.");
                return false;
            }
            Equipment.Set(slot, null);
            Touch();
            return true;
        }

        public bool Deposit(int backpackIndex)
        {
            var stack = Backpack.Get(backpackIndex);
            if (stack.IsEmpty) return false;
            // RuneScape-style: depositing one ore deposits every ore of that kind.
            int total = Backpack.Count(stack.itemId);
            if (!Bank.Add(stack.itemId, total))
            {
                Say("Your bank is full.");
                return false;
            }
            Backpack.Remove(stack.itemId, total);
            Touch();
            return true;
        }

        public int DepositAll()
        {
            int moved = 0;
            for (int i = 0; i < Backpack.Size; i++)
            {
                var s = Backpack.Get(i);
                if (s.IsEmpty) continue;
                if (Bank.Add(s.itemId, s.count))
                {
                    Backpack.TakeAt(i);
                    moved++;
                }
            }
            if (moved > 0) Touch();
            return moved;
        }

        public int Withdraw(int bankIndex, int amount)
        {
            if (bankIndex < 0 || bankIndex >= Bank.UsedSlots || amount <= 0) return 0;
            var stack = Bank.Get(bankIndex);
            int want = Math.Min(amount, stack.count);
            int added = Backpack.Add(stack.itemId, want);
            if (added == 0)
            {
                Say("Your backpack is full.");
                return 0;
            }
            Bank.Remove(stack.itemId, added);
            Touch();
            return added;
        }

        public void SwapBackpack(int a, int b)
        {
            if (a == b) return;
            Backpack.Swap(a, b);
            Touch();
        }

        public void MoveBank(int from, int to)
        {
            Bank.Move(from, to);
            Touch();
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
            save.backpack = Backpack.ToArray();
            save.bank = Bank.ToList();
            save.equipment = Equipment.ToArray();
            save.bankLink = BankLink;
            save.activityId = CurrentActivity != null ? CurrentActivity.Id : null;
            save.activityProgress = _progressSeconds;
            return save;
        }

        public void Load(SaveData save)
        {
            Character.ReadFrom(save);
            Skills.ReadFrom(save);
            Backpack.Load(save.backpack);
            Bank.Load(save.bank);
            Equipment.Load(save.equipment);
            BankLink = save.bankLink;
            CurrentActivity = Content.Activities.Get(save.activityId);
            _progressSeconds = CurrentActivity != null ? Math.Max(0, save.activityProgress) : 0;
            Touch();
        }
    }
}
