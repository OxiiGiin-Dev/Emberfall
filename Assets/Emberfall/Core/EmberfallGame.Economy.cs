using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>Gold and selling, the passive tree, prestige, storage containers and hired workers.</summary>
    public sealed partial class EmberfallGame
    {
        public const double PrestigeXpBonusPerLevel = 0.10;
        public const double PrestigeSellBonusPerLevel = 0.05;
        public const int PrestigePointsPerLevel = 3;

        // ------------------------------------------------------------------ gold and selling

        public double SellMultiplier => Math.Max(0.5, 1 + 0.02 * Mod(Ability.Charisma) + Passive(PassiveStat.SellPrice)
                                                      + PrestigeSellBonusPerLevel * PrestigeLevel);

        public int SellPrice(ItemDef def) => def == null ? 0 : Math.Max(1, (int)Math.Floor(def.Value * SellMultiplier));

        /// <summary>Sells up to <paramref name="amount"/> of the bank stack at <paramref name="bankIndex"/>. Returns gold earned.</summary>
        public int Sell(int bankIndex, int amount)
        {
            if (bankIndex < 0 || bankIndex >= Bank.UsedSlots || amount <= 0) return 0;
            var stack = Bank.Get(bankIndex);
            var def = Def(stack.itemId);
            if (def == null) return 0;
            int sold = Bank.Remove(def.Id, Math.Min(amount, stack.count));
            int earned = sold * SellPrice(def);
            Gold += earned;
            Say("Sold " + sold.ToString("N0") + " x " + def.Name + " for " + earned.ToString("N0") + " gold.");
            Touch();
            return earned;
        }

        // ------------------------------------------------------------------ passive tree and prestige

        /// <summary>Skill points you start each run with: 3 per prestige plus permanent quest rewards.</summary>
        public int PrestigeStartingPoints => PrestigePointsPerLevel * PrestigeLevel + QuestSkillPoints;

        /// <summary>Gold to take one node back off the tree.</summary>
        public int RefundCost => 25 + 10 * Character.Level;

        /// <summary>Total skill level needed for the next prestige: 100, then +25 each time.</summary>
        public int PrestigeRequirement => 100 + 25 * PrestigeLevel;

        public bool CanPrestige => Skills.TotalLevel >= PrestigeRequirement;

        /// <summary>Allocates a node, and every node on the cheapest path to it if it isn't connected yet.</summary>
        public bool AllocatePassive(string nodeId)
        {
            if (Tree.IsAllocated(nodeId)) return false;
            var path = Tree.PathTo(nodeId);
            if (path.Count == 0)
            {
                Say("That node can't be reached.");
                return false;
            }
            int cost = Tree.PathCost(path);
            if (Tree.Points < cost)
            {
                Say("That needs " + cost + " skill points (you have " + Tree.Points + ").");
                return false;
            }
            foreach (var id in path)
            {
                Tree.Allocate(id);
                var node = Content.Tree.Get(id);
                if (node.ActiveSkillId != null)
                    Say("New active skill: " + ActiveSkills.Get(node.ActiveSkillId).Name + ". It's used automatically; toggle it on the Combat tab.");
                if (node.Kind == PassiveNodeKind.Keystone) Say("Keystone: " + node.Name + ". " + KeystoneText(node));
            }
            ClampVitals();
            Touch();
            return true;
        }

        static string KeystoneText(PassiveNode node)
        {
            foreach (var m in node.Mods) return PassiveStats.Describe(m.Stat, m.Value);
            return "";
        }

        /// <summary>Takes a node back for <see cref="RefundCost"/> gold, if the rest of the tree stays connected.</summary>
        public bool RefundPassive(string nodeId)
        {
            if (!Tree.IsAllocated(nodeId)) return false;
            if (!Tree.CanRefund(nodeId))
            {
                Say("Other nodes depend on that one. Refund the outer ones first.");
                return false;
            }
            if (Gold < RefundCost)
            {
                Say("Refunding a node costs " + RefundCost + " gold.");
                return false;
            }
            Gold -= RefundCost;
            Tree.Refund(nodeId);
            ClampVitals();
            Touch();
            return true;
        }

        /// <summary>Gold to reset the whole tree: the per-node refund cost for every allocated node.</summary>
        public int ResetTreeCost => RefundCost * Tree.AllocatedCount;

        public bool ResetTree()
        {
            if (Tree.AllocatedCount == 0) return false;
            int cost = ResetTreeCost;
            if (Gold < cost)
            {
                Say("Resetting the tree costs " + cost.ToString("N0") + " gold.");
                return false;
            }
            Gold -= cost;
            int points = Tree.RefundAll();
            ClampVitals();
            Say("Passive tree reset. " + points + " skill points returned.");
            Touch();
            return true;
        }

        /// <summary>
        /// Resets skills, upgrades, items, gold, containers and workers. Keeps the character
        /// (name, abilities, character level). Each prestige permanently adds +10% skill XP,
        /// +5% sell prices and 3 starting skill points.
        /// </summary>
        public bool Prestige()
        {
            if (!CanPrestige)
            {
                Say("Prestige needs a total skill level of " + PrestigeRequirement + ".");
                return false;
            }
            PrestigeLevel++;
            ResetRun();
            Say("You prestige! Prestige " + PrestigeLevel + ": +" + Math.Round(PrestigeXpBonusPerLevel * PrestigeLevel * 100)
                + "% skill XP, and you start with " + PrestigeStartingPoints + " skill points.");
            return true;
        }

        // ------------------------------------------------------------------ storage containers

        public ContainerTierDef NextContainerTier(GatherContainer c)
        {
            return c.Tier >= ContainerInfo.MaxTier ? null : ContainerInfo.GetTier(c.Tier + 1);
        }

        public bool CanCraftContainer(GatherContainer c, out string reason)
        {
            reason = null;
            var next = NextContainerTier(c);
            if (next == null)
            {
                reason = "Fully upgraded.";
                return false;
            }
            if (Skills.Level(SkillId.Smithing) < next.SmithingLevel || Skills.Level(SkillId.Woodcutting) < next.WoodcuttingLevel)
            {
                reason = "Needs Smithing " + next.SmithingLevel + " and Woodcutting " + next.WoodcuttingLevel + ".";
                return false;
            }
            foreach (var m in next.Materials)
            {
                if (CountAnywhere(m.ItemId) < m.Count)
                {
                    var def = Def(m.ItemId);
                    reason = "Needs " + m.Count + " " + (def != null ? def.Name.ToLowerInvariant() : m.ItemId) + ".";
                    return false;
                }
            }
            return true;
        }

        /// <summary>Crafts or upgrades a container with materials from anywhere (backpack, containers, bank).</summary>
        public bool CraftContainer(SkillId skill)
        {
            var c = GetContainer(skill);
            if (c == null) return false;
            string reason;
            if (!CanCraftContainer(c, out reason))
            {
                Say(reason);
                return false;
            }
            var next = NextContainerTier(c);
            foreach (var m in next.Materials) Consume(m.ItemId, m.Count);
            c.Tier = next.Tier;
            // Crafting is real work: it trains the skills that built it.
            Skills.AddXp(SkillId.Smithing, 25 * next.Tier * XpMultiplier);
            Skills.AddXp(SkillId.Woodcutting, 15 * next.Tier * XpMultiplier);
            Say("You build a " + ContainerInfo.TierName(c.Tier).ToLowerInvariant() + " " + ContainerInfo.Name(skill).ToLowerInvariant()
                + " (holds " + ContainerCapacity(c) + ").");
            Touch();
            return true;
        }

        public bool BuyContainer(SkillId skill)
        {
            var c = GetContainer(skill);
            var next = c != null ? NextContainerTier(c) : null;
            if (next == null) return false;
            if (Gold < next.GoldCost)
            {
                Say("You need " + next.GoldCost.ToString("N0") + " gold.");
                return false;
            }
            Gold -= next.GoldCost;
            c.Tier = next.Tier;
            Say("You buy a " + ContainerInfo.TierName(c.Tier).ToLowerInvariant() + " " + ContainerInfo.Name(skill).ToLowerInvariant()
                + " (holds " + ContainerCapacity(c) + ").");
            Touch();
            return true;
        }

        int EmptyContainerToBank(GatherContainer c)
        {
            int moved = 0;
            var stacks = new List<ItemStack>(c.Items);
            foreach (var s in stacks)
            {
                if (!Bank.Add(s.itemId, s.count)) continue;
                c.Remove(s.itemId, s.count);
                moved++;
            }
            return moved;
        }

        public bool EmptyContainer(SkillId skill)
        {
            var c = GetContainer(skill);
            if (c == null || c.Total == 0) return false;
            EmptyContainerToBank(c);
            Touch();
            return true;
        }

        // ------------------------------------------------------------------ hired workers

        public double WorkerSpeedMultiplier => Math.Max(0.3, (1 + Passive(PassiveStat.WorkerSpeed) + 0.03 * Mod(Ability.Charisma))
                                                            * (Tree.Has(PassiveStat.KsIronPurse) ? 0.65 : 1));
        public double WageMultiplier => Tree.Has(PassiveStat.KsIronPurse) ? 0
            : Math.Max(0.4, 1 - Passive(PassiveStat.WageReduction) - 0.03 * Mod(Ability.Charisma));

        public double WorkerWagePerHour(Worker w) => WorkerInfo.WagePerHour(w.ToolTier) * WageMultiplier;

        public double WorkerCycleSeconds(Worker w, ActivityDef a)
        {
            double speed = WorkerInfo.BaseSpeed * (1 + 0.15 * Math.Max(0, w.ToolTier - a.ToolTier)) * WorkerSpeedMultiplier;
            return a.Seconds / speed;
        }

        public bool CanWorkerDo(Worker w, ActivityDef a, out string reason)
        {
            reason = null;
            if (a == null || a.Skill != w.Skill || !a.IsGathering)
            {
                reason = "They can't do that.";
                return false;
            }
            if (a.ToolTier > w.ToolTier)
            {
                reason = "Give them " + Content.ToolTierName(a.Tool, a.ToolTier) + ".";
                return false;
            }
            if (Skills.Level(a.Skill) < a.Level)
            {
                reason = "You need " + SkillInfo.Name(a.Skill) + " " + a.Level + " to show them how.";
                return false;
            }
            return true;
        }

        ActivityDef BestWorkerActivity(Worker w)
        {
            ActivityDef best = null;
            string unused;
            foreach (var a in Content.Activities.ForSkill(w.Skill))
                if (CanWorkerDo(w, a, out unused) && (best == null || a.Level >= best.Level)) best = a;
            return best;
        }

        public bool HireWorker(SkillId skill)
        {
            var w = GetWorker(skill);
            if (w == null || w.Hired) return false;
            if (!Character.CreationComplete)
            {
                Say("Finish creating your character first (Character tab).");
                return false;
            }
            double wage = WorkerWagePerHour(w);
            if (Gold < wage)
            {
                Say("You need at least " + Math.Ceiling(wage).ToString("N0") + " gold (one hour's wages) to hire them.");
                return false;
            }
            w.Hired = true;
            w.Paused = false;
            w.Progress = 0;
            var best = BestWorkerActivity(w);
            w.ActivityId = best != null ? best.Id : null;
            Say(WorkerInfo.Title(skill) + " joins you" + (best != null ? " and starts on: " + best.Name.ToLowerInvariant() : "") + ".");
            Touch();
            return true;
        }

        public void DismissWorker(SkillId skill)
        {
            var w = GetWorker(skill);
            if (w == null || !w.Hired) return;
            // They keep the tools you gave them, so rehiring later keeps the upgrade.
            w.Hired = false;
            w.Paused = false;
            w.ActivityId = null;
            w.Progress = 0;
            Say(WorkerInfo.Title(skill) + " heads home.");
            Touch();
        }

        public bool ResumeWorker(SkillId skill)
        {
            var w = GetWorker(skill);
            if (w == null || !w.Hired || !w.Paused) return false;
            if (Gold < 1)
            {
                Say("You can't pay them yet.");
                return false;
            }
            w.Paused = false;
            Touch();
            return true;
        }

        public bool AssignWorker(SkillId skill, string activityId)
        {
            var w = GetWorker(skill);
            var a = Content.Activities.Get(activityId);
            if (w == null || !w.Hired) return false;
            string reason;
            if (!CanWorkerDo(w, a, out reason))
            {
                Say(reason);
                return false;
            }
            if (w.ActivityId != a.Id) w.Progress = 0;
            w.ActivityId = a.Id;
            Touch();
            return true;
        }

        /// <summary>The best tool you own (backpack or bank) that would upgrade this worker, or null.</summary>
        public ItemDef WorkerToolUpgrade(Worker w)
        {
            var type = WorkerInfo.ToolFor(w.Skill);
            ItemDef best = null;
            foreach (var def in Content.Items.All)
            {
                if (def.Tool != type || def.ToolTier <= w.ToolTier) continue;
                if (Backpack.Count(def.Id) + Bank.Count(def.Id) <= 0) continue;
                if (best == null || def.ToolTier > best.ToolTier) best = def;
            }
            return best;
        }

        /// <summary>Gives the worker your best spare tool for their skill (it's used up) to raise their tier.</summary>
        public bool UpgradeWorker(SkillId skill)
        {
            var w = GetWorker(skill);
            if (w == null) return false;
            var tool = WorkerToolUpgrade(w);
            if (tool == null)
            {
                Say("You don't have a better " + ToolInfo.Name(WorkerInfo.ToolFor(skill)) + " to give them. Worn tools don't count.");
                return false;
            }
            if (Backpack.Remove(tool.Id, 1) == 0) Bank.Remove(tool.Id, 1);
            w.ToolTier = tool.ToolTier;
            Say("You give the " + WorkerInfo.Title(skill).ToLowerInvariant() + " your " + tool.Name.ToLowerInvariant()
                + ". Wage is now " + Math.Round(WorkerWagePerHour(w)).ToString("N0") + " gold/hour.");
            Touch();
            return true;
        }

        void TickWorkers(double deltaSeconds)
        {
            foreach (var w in Workers)
            {
                if (!w.Hired || w.Paused || w.ActivityId == null) continue;
                var a = Content.Activities.Get(w.ActivityId);
                string reason;
                if (!CanWorkerDo(w, a, out reason))
                {
                    w.ActivityId = null;
                    Say(WorkerInfo.Title(w.Skill) + " stopped: " + reason);
                    Touch();
                    continue;
                }

                // Wages are charged continuously while they work. If you run out, they stop.
                double wagePerSecond = WorkerWagePerHour(w) / 3600.0;
                double time = deltaSeconds;
                bool ranOut = false;
                if (wagePerSecond > 0 && Gold < time * wagePerSecond)
                {
                    time = Gold / wagePerSecond;
                    ranOut = true;
                }
                Gold = Math.Max(0, Gold - time * wagePerSecond);

                w.Progress += time / WorkerCycleSeconds(w, a);
                int cycles = (int)Math.Floor(w.Progress);
                if (cycles > 0)
                {
                    w.Progress -= cycles;
                    foreach (var output in a.Outputs)
                    {
                        int amount = output.Count * cycles;
                        if (!Bank.Add(output.ItemId, amount))
                        {
                            w.Paused = true;
                            Say(WorkerInfo.Title(w.Skill) + " stopped: your bank is full.");
                            break;
                        }
                        ItemGained?.Invoke(output.ItemId, amount);
                    }
                    Touch();
                }

                if (ranOut)
                {
                    w.Paused = true;
                    Say(WorkerInfo.Title(w.Skill) + " stopped working: you ran out of gold for wages.");
                    Touch();
                }
            }
        }
    }
}
