using System;
using System.Collections.Generic;
using System.Text;
using Emberfall.Core;
using UnityEngine.UIElements;

namespace Emberfall.UI
{
    /// <summary>Skill points / prestige, storage containers and hired workers tabs.</summary>
    public sealed partial class GameUI
    {
        sealed class TalentView
        {
            public TalentId Id;
            public Label Rank;
            public Button Buy;
        }

        sealed class ContainerView
        {
            public SkillId Skill;
            public Label Status;
            public ProgressBar Fill;
            public Label Contents;
            public Label Next;
            public Label Warning;
            public Button Craft;
            public Button Buy;
            public Button Empty;
        }

        sealed class WorkerView
        {
            public SkillId Skill;
            public VisualElement Root;
            public Label Status;
            public ProgressBar Bar;
            public Label Warning;
            public Button Hire;
            public Button Resume;
            public Button Upgrade;
            public readonly Dictionary<string, Button> Jobs = new Dictionary<string, Button>();
        }

        readonly List<TalentView> _talentViews = new List<TalentView>();
        readonly List<ContainerView> _containerViews = new List<ContainerView>();
        readonly List<WorkerView> _workerViews = new List<WorkerView>();
        Label _talentPointsLabel;
        Label _prestigeInfo;
        Button _prestigeButton;
        bool _confirmPrestige;

        static Label MakeLabel(string cssClass, string text = "")
        {
            var label = new Label(text);
            label.AddToClassList(cssClass);
            return label;
        }

        static Button MakeButton(string text, Action onClick, string extraClass = null)
        {
            var button = new Button(onClick) { text = text };
            button.AddToClassList("btn");
            if (extraClass != null) button.AddToClassList(extraClass);
            return button;
        }

        static VisualElement MakeCard(out VisualElement info, out VisualElement buttons)
        {
            var card = new VisualElement();
            card.AddToClassList("card");
            info = new VisualElement();
            info.AddToClassList("card-info");
            buttons = new VisualElement();
            buttons.AddToClassList("card-buttons");
            card.Add(info);
            card.Add(buttons);
            return card;
        }

        static string Pct(double fraction) => Math.Round(fraction * 100) + "%";

        static string GoldText(double gold) => Math.Floor(gold).ToString("N0");

        // ================================================================== building

        void BuildProgressionPanels()
        {
            BuildTalents();
            BuildStorage();
            BuildWorkers();
        }

        void BuildTalents()
        {
            _talentPointsLabel = _root.Q<Label>("talentPointsLabel");
            _prestigeInfo = _root.Q<Label>("prestigeInfo");
            _prestigeButton = _root.Q<Button>("prestigeButton");
            _prestigeButton.clicked += OnPrestigeClicked;

            var list = _root.Q<VisualElement>("talentList");
            foreach (var def in TalentInfo.All)
            {
                VisualElement info, buttons;
                var card = MakeCard(out info, out buttons);
                var view = new TalentView { Id = def.Id };
                info.Add(MakeLabel("card-title", def.Name));
                info.Add(MakeLabel("card-line", def.PerRankText + " per rank, up to rank " + def.MaxRank + "."));
                view.Rank = MakeLabel("card-line");
                info.Add(view.Rank);
                var id = def.Id;
                view.Buy = MakeButton("Buy", () => _game.BuyTalent(id), "btn-primary");
                buttons.Add(view.Buy);
                list.Add(card);
                _talentViews.Add(view);
            }
        }

        void BuildStorage()
        {
            var list = _root.Q<VisualElement>("storageList");
            foreach (var skill in ContainerInfo.Skills)
            {
                VisualElement info, buttons;
                var card = MakeCard(out info, out buttons);
                var view = new ContainerView { Skill = skill };
                info.Add(MakeLabel("card-title", ContainerInfo.Name(skill) + "  (" + SkillInfo.Name(skill) + ")"));
                view.Status = MakeLabel("card-line");
                view.Fill = new ProgressBar();
                view.Fill.AddToClassList("card-bar");
                InitBar(view.Fill);
                view.Contents = MakeLabel("card-line");
                view.Next = MakeLabel("card-line");
                view.Warning = MakeLabel("card-warning");
                info.Add(view.Status);
                info.Add(view.Fill);
                info.Add(view.Contents);
                info.Add(view.Next);
                info.Add(view.Warning);

                var s = skill;
                view.Craft = MakeButton("Craft", () => _game.CraftContainer(s), "btn-primary");
                view.Buy = MakeButton("Buy", () => _game.BuyContainer(s));
                view.Empty = MakeButton("Empty into bank", () => _game.EmptyContainer(s));
                buttons.Add(view.Craft);
                buttons.Add(view.Buy);
                buttons.Add(view.Empty);
                list.Add(card);
                _containerViews.Add(view);
            }
        }

        void BuildWorkers()
        {
            var list = _root.Q<VisualElement>("workerList");
            foreach (var skill in ContainerInfo.Skills)
            {
                VisualElement info, buttons;
                var card = MakeCard(out info, out buttons);
                var view = new WorkerView { Skill = skill, Root = card };
                info.Add(MakeLabel("card-title", WorkerInfo.Title(skill) + "  (" + SkillInfo.Name(skill) + ")"));
                view.Status = MakeLabel("card-line");
                view.Bar = new ProgressBar();
                view.Bar.AddToClassList("card-bar");
                InitBar(view.Bar);
                view.Warning = MakeLabel("card-warning");
                info.Add(view.Status);
                info.Add(view.Bar);
                info.Add(view.Warning);

                var s = skill;
                var jobs = new VisualElement();
                jobs.AddToClassList("job-row");
                foreach (var a in _game.Content.Activities.ForSkill(skill))
                {
                    var activityId = a.Id;
                    var job = MakeButton(a.Name, () => _game.AssignWorker(s, activityId), "btn-small");
                    view.Jobs[a.Id] = job;
                    jobs.Add(job);
                }
                info.Add(jobs);

                view.Hire = MakeButton("Hire", () =>
                {
                    var w = _game.GetWorker(s);
                    if (w.Hired) _game.DismissWorker(s);
                    else _game.HireWorker(s);
                }, "btn-primary");
                view.Resume = MakeButton("Resume work", () => _game.ResumeWorker(s));
                view.Upgrade = MakeButton("Give tool", () => _game.UpgradeWorker(s));
                buttons.Add(view.Hire);
                buttons.Add(view.Resume);
                buttons.Add(view.Upgrade);
                list.Add(card);
                _workerViews.Add(view);
            }
        }

        void OnPrestigeClicked()
        {
            if (!_game.CanPrestige) return;
            if (!_confirmPrestige)
            {
                _confirmPrestige = true;
                _prestigeButton.text = "Click again to prestige (resets this run)";
                _prestigeButton.schedule.Execute(() =>
                {
                    _confirmPrestige = false;
                    _seenRevision = -1;
                }).StartingIn(5000);
                return;
            }
            _confirmPrestige = false;
            _game.Prestige();
            _controller.Save();
        }

        // ================================================================== refresh

        /// <summary>Things that change every frame: gold drains while workers are paid, and their progress bars.</summary>
        void RefreshProgressionPerFrame()
        {
            _goldLabel.text = GoldText(_game.Gold) + " gold";
            if (_tab != Tab.Workers) return;
            foreach (var view in _workerViews)
            {
                var w = _game.GetWorker(view.Skill);
                view.Bar.value = w.Hired && !w.Paused && w.ActivityId != null ? (float)w.Progress : 0f;
            }
        }

        void RefreshProgression()
        {
            RefreshTalents();
            RefreshStorage();
            RefreshWorkers();
        }

        void RefreshTalents()
        {
            _talentPointsLabel.text = _game.Talents.Points + " unspent";
            foreach (var view in _talentViews)
            {
                var def = TalentInfo.Get(view.Id);
                int rank = _game.Talents.Rank(view.Id);
                view.Rank.text = "Rank " + rank + " / " + def.MaxRank + "  -  current bonus " + Pct(_game.Talents.Value(view.Id));
                view.Buy.text = _game.Talents.IsMaxed(view.Id) ? "Maxed" : "Buy (" + _game.Talents.NextCost(view.Id) + " pt)";
                view.Buy.SetEnabled(_game.Talents.CanBuy(view.Id));
            }

            int p = _game.PrestigeLevel;
            var sb = new StringBuilder();
            sb.Append("Prestige level ").Append(p).Append(". ");
            if (p > 0)
            {
                sb.Append("Permanent bonuses: +").Append(Pct(EmberfallGame.PrestigeXpBonusPerLevel * p)).Append(" skill XP, +")
                  .Append(Pct(EmberfallGame.PrestigeSellBonusPerLevel * p)).Append(" sell prices, ")
                  .Append(_game.PrestigeStartingPoints).Append(" starting skill points.");
            }
            sb.Append("\nNext prestige needs a total skill level of ").Append(_game.PrestigeRequirement)
              .Append(" (you have ").Append(_game.Skills.TotalLevel).Append(").");
            sb.Append("\nPrestiging resets your skills, skill-point upgrades, items, bank, gold, storage containers and workers. ")
              .Append("Your character (name, abilities and character level) is kept. ")
              .Append("Each prestige permanently adds +").Append(Pct(EmberfallGame.PrestigeXpBonusPerLevel)).Append(" skill XP, +")
              .Append(Pct(EmberfallGame.PrestigeSellBonusPerLevel)).Append(" sell prices and ")
              .Append(EmberfallGame.PrestigePointsPerLevel).Append(" starting skill points.");
            _prestigeInfo.text = sb.ToString();
            if (!_confirmPrestige) _prestigeButton.text = "Prestige (to level " + (p + 1) + ")";
            _prestigeButton.SetEnabled(_game.CanPrestige);
        }

        void RefreshStorage()
        {
            foreach (var view in _containerViews)
            {
                var c = _game.GetContainer(view.Skill);
                int capacity = _game.ContainerCapacity(c);
                if (c.Owned)
                {
                    view.Status.text = ContainerInfo.TierName(c.Tier) + " (tier " + c.Tier + " of " + ContainerInfo.MaxTier + ")  -  "
                                       + c.Total + " / " + capacity + " stored";
                    view.Fill.value = capacity > 0 ? (float)c.Total / capacity : 0f;
                }
                else
                {
                    view.Status.text = "Not owned.";
                    view.Fill.value = 0f;
                }
                view.Fill.EnableInClassList("hidden", !c.Owned);

                if (c.Total > 0)
                {
                    var parts = new List<string>();
                    foreach (var s in c.Items) parts.Add(s.count + " " + ItemName(s.itemId));
                    view.Contents.text = "Holding: " + string.Join(", ", parts);
                }
                else
                {
                    view.Contents.text = c.Owned ? "Empty." : "";
                }

                var next = _game.NextContainerTier(c);
                if (next == null)
                {
                    view.Next.text = "Fully upgraded.";
                    view.Warning.text = "";
                    view.Craft.EnableInClassList("hidden", true);
                    view.Buy.EnableInClassList("hidden", true);
                }
                else
                {
                    var sb = new StringBuilder();
                    sb.Append(c.Owned ? "Upgrade to " : "Build: ").Append(ContainerInfo.TierName(next.Tier))
                      .Append(", holds ").Append((int)Math.Floor(next.Capacity * (1 + _game.Talents.Value(TalentId.Packrat)))).Append(". ");
                    sb.Append("Craft with ");
                    for (int i = 0; i < next.Materials.Length; i++)
                    {
                        var m = next.Materials[i];
                        if (i > 0) sb.Append(" + ");
                        sb.Append(m.Count).Append(' ').Append(ItemName(m.ItemId)).Append(" (have ").Append(_game.CountAnywhere(m.ItemId)).Append(')');
                    }
                    sb.Append(", needs Smithing ").Append(next.SmithingLevel).Append(" and Woodcutting ").Append(next.WoodcuttingLevel)
                      .Append(". Or buy for ").Append(next.GoldCost.ToString("N0")).Append(" gold.");
                    view.Next.text = sb.ToString();

                    string reason;
                    bool canCraft = _game.CanCraftContainer(c, out reason);
                    view.Warning.text = canCraft ? "" : reason;
                    view.Craft.EnableInClassList("hidden", false);
                    view.Buy.EnableInClassList("hidden", false);
                    view.Craft.text = c.Owned ? "Craft upgrade" : "Craft";
                    view.Craft.SetEnabled(canCraft);
                    view.Buy.text = "Buy (" + next.GoldCost.ToString("N0") + " gold)";
                    view.Buy.SetEnabled(_game.Gold >= next.GoldCost);
                }
                view.Empty.SetEnabled(c.Total > 0);
            }
        }

        void RefreshWorkers()
        {
            foreach (var view in _workerViews)
            {
                var w = _game.GetWorker(view.Skill);
                var type = WorkerInfo.ToolFor(view.Skill);
                var a = _game.Content.Activities.Get(w.ActivityId);
                string wage = Math.Round(_game.WorkerWagePerHour(w)).ToString("N0") + " gold/hour";
                string tool = ToolLabel(type, w.ToolTier) + " (tier " + w.ToolTier + ")";

                if (!w.Hired)
                {
                    view.Status.text = "Not hired. Wage " + wage + ". Tool: " + tool + ".";
                    view.Warning.text = "";
                }
                else
                {
                    string job = a != null
                        ? a.Name + ", about " + Math.Round(3600.0 / _game.WorkerCycleSeconds(w, a)).ToString("N0") + " per hour"
                        : "no job (pick one below)";
                    view.Status.text = (w.Paused ? "Paused" : "Working") + ": " + job + ". Wage " + wage + ". Tool: " + tool + ".";
                    view.Warning.text = w.Paused ? "Stopped (out of gold or bank full). Press Resume when that's sorted." : "";
                }
                view.Root.EnableInClassList("card--active", w.Hired && !w.Paused && a != null);
                view.Bar.EnableInClassList("hidden", !w.Hired);

                view.Hire.text = w.Hired ? "Dismiss" : "Hire";
                view.Hire.EnableInClassList("btn-primary", !w.Hired);
                view.Resume.EnableInClassList("hidden", !(w.Hired && w.Paused));

                var upgrade = _game.WorkerToolUpgrade(w);
                view.Upgrade.text = upgrade != null ? "Give " + upgrade.Name.ToLowerInvariant() : "No better tool";
                view.Upgrade.SetEnabled(upgrade != null);

                foreach (var kv in view.Jobs)
                {
                    var def = _game.Content.Activities.Get(kv.Key);
                    string reason;
                    bool can = w.Hired && _game.CanWorkerDo(w, def, out reason);
                    kv.Value.SetEnabled(can);
                    kv.Value.EnableInClassList("btn-selected", w.ActivityId == kv.Key);
                }
            }
        }
    }
}
