using System.Collections.Generic;
using System.Text;
using Emberfall.Core;
using UnityEngine.UIElements;

namespace Emberfall.UI
{
    /// <summary>The Quests tab: quest list by area on the left, the selected quest on the right.</summary>
    public sealed partial class GameUI
    {
        sealed class QuestView
        {
            public QuestDef Def;
            public VisualElement Root;
            public Label Title;
            public Label Status;
        }

        readonly List<QuestView> _questViews = new List<QuestView>();
        string _selectedQuest;
        Label _questPointsLabel;
        Label _questTitle;
        Label _questMeta;
        Label _questDescription;
        Label _questObjectives;
        Label _questRewards;
        Button _questAcceptButton;
        Button _questHandInButton;

        void BuildQuests()
        {
            _questPointsLabel = _root.Q<Label>("questPointsLabel");
            _questTitle = _root.Q<Label>("questTitle");
            _questMeta = _root.Q<Label>("questMeta");
            _questDescription = _root.Q<Label>("questDescription");
            _questObjectives = _root.Q<Label>("questObjectives");
            _questRewards = _root.Q<Label>("questRewards");
            _questAcceptButton = _root.Q<Button>("questAcceptButton");
            _questHandInButton = _root.Q<Button>("questHandInButton");
            _questAcceptButton.clicked += () =>
            {
                if (_selectedQuest != null) _game.AcceptQuest(_selectedQuest);
            };
            _questHandInButton.clicked += () =>
            {
                if (_selectedQuest != null) _game.HandInQuest(_selectedQuest);
            };

            var list = _root.Q<ScrollView>("questList");
            string area = null;
            foreach (var q in _game.Content.Quests.All)
            {
                if (q.Area != area)
                {
                    area = q.Area;
                    // Quests are listed in order, so each area heading appears once per run of quests.
                    bool seen = false;
                    foreach (var v in _questViews) if (v.Def.Area == area) seen = true;
                    if (!seen) list.Add(MakeLabel("area-title", area));
                }
                var view = new QuestView { Def = q };
                view.Root = new VisualElement();
                view.Root.AddToClassList("quest-row");
                view.Title = MakeLabel("card-title", q.Name);
                view.Status = MakeLabel("card-line");
                view.Root.Add(view.Title);
                view.Root.Add(view.Status);
                var id = q.Id;
                view.Root.RegisterCallback<ClickEvent>(_ =>
                {
                    _selectedQuest = id;
                    _seenRevision = -1;
                });
                list.Add(view.Root);
                _questViews.Add(view);
            }
            if (_game.Content.Quests.All.Count > 0) _selectedQuest = _game.Content.Quests.All[0].Id;
        }

        static string QuestStatusText(QuestStatus s, bool ready)
        {
            switch (s)
            {
                case QuestStatus.Locked: return "Locked";
                case QuestStatus.Available: return "Available";
                case QuestStatus.Active: return ready ? "Ready to hand in!" : "In progress";
                default: return "Complete";
            }
        }

        void RefreshQuests()
        {
            _questPointsLabel.text = "Quest points: " + _game.QuestPoints + " / " + _game.QuestPointsTotal;
            foreach (var view in _questViews)
            {
                var state = _game.QuestState(view.Def.Id);
                bool ready = state == QuestStatus.Active && _game.CanHandIn(view.Def.Id);
                view.Status.text = QuestStatusText(state, ready);
                view.Root.EnableInClassList("quest-row--selected", view.Def.Id == _selectedQuest);
                view.Root.EnableInClassList("quest-row--locked", state == QuestStatus.Locked);
                view.Root.EnableInClassList("quest-row--done", state == QuestStatus.Complete);
                view.Root.EnableInClassList("quest-row--ready", ready);
            }

            var q = _game.Content.Quests.Get(_selectedQuest);
            if (q == null) return;
            var status = _game.QuestState(q.Id);
            _questTitle.text = q.Name;
            _questMeta.text = q.Area + "  ·  given by " + q.Giver + "  ·  " + q.QuestPoints + " quest point" + (q.QuestPoints > 1 ? "s" : "")
                              + "  ·  " + QuestStatusText(status, _game.CanHandIn(q.Id));
            var desc = new StringBuilder(q.Description);
            if (status == QuestStatus.Locked)
            {
                var names = new List<string>();
                foreach (var r in q.Requires) names.Add(_game.Content.Quests.Get(r).Name);
                desc.Append("\n\nRequires: ").Append(string.Join(", ", names)).Append('.');
            }
            _questDescription.text = desc.ToString();

            var obj = new StringBuilder();
            for (int i = 0; i < q.Objectives.Count; i++)
            {
                var o = q.Objectives[i];
                int have = _game.ObjectiveProgress(q, i);
                bool done = have >= o.Amount;
                if (i > 0) obj.Append('\n');
                obj.Append(done ? "[x] " : "[  ] ");
                switch (o.Kind)
                {
                    case QuestObjectiveKind.Kill:
                        var m = _game.Content.Monsters.Get(o.Target);
                        obj.Append("Defeat ").Append(m != null ? m.Name : o.Target).Append(o.Amount > 1 ? " x" + o.Amount : "");
                        if (status == QuestStatus.Active) obj.Append("  (").Append(have).Append('/').Append(o.Amount).Append(')');
                        break;
                    case QuestObjectiveKind.Deliver:
                        obj.Append("Bring ").Append(o.Amount).Append(" x ").Append(ItemName(o.Target))
                           .Append("  (have ").Append(_game.CountAnywhere(o.Target)).Append(')');
                        break;
                    case QuestObjectiveKind.ReachLevel:
                        obj.Append("Reach ").Append(SkillInfo.Name(o.Skill)).Append(" level ").Append(o.Amount)
                           .Append("  (").Append(_game.Skills.Level(o.Skill)).Append(')');
                        break;
                }
            }
            if (status == QuestStatus.Available && HasKillObjective(q)) obj.Append("\n\nKills count from when you accept the quest.");
            _questObjectives.text = obj.ToString();

            var rew = new List<string>();
            if (q.RewardGold > 0) rew.Add(q.RewardGold.ToString("N0") + " gold");
            if (q.RewardCombatXp > 0) rew.Add(q.RewardCombatXp.ToString("N0") + " combat XP, split by your training stance ("
                                              + TrainingStances.Describe(_game.Style, _game.Stance(_game.Style)) + ", 25% Vitality)");
            foreach (var kv in q.RewardXp) rew.Add(kv.Value.ToString("N0") + " " + SkillInfo.Name(kv.Key) + " XP");
            foreach (var item in q.RewardItems) rew.Add(item.Count + " x " + ItemName(item.ItemId));
            if (q.RewardSkillPoints > 0) rew.Add(q.RewardSkillPoints + " permanent skill point" + (q.RewardSkillPoints > 1 ? "s" : "") + " (kept through prestige)");
            if (!string.IsNullOrEmpty(q.Unlocks)) rew.Add("Unlocks " + q.Unlocks);
            _questRewards.text = string.Join("\n", rew);

            _questAcceptButton.EnableInClassList("hidden", status != QuestStatus.Available);
            _questHandInButton.EnableInClassList("hidden", status != QuestStatus.Active);
            _questHandInButton.SetEnabled(_game.CanHandIn(q.Id));
        }

        static bool HasKillObjective(QuestDef q)
        {
            foreach (var o in q.Objectives) if (o.Kind == QuestObjectiveKind.Kill) return true;
            return false;
        }
    }
}
