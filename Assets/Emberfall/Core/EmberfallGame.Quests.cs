using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// Quests: accept them, fight, gather or reach levels, then hand them in for rewards. Completed quests
    /// unlock bosses and are permanent: they survive prestige, and so do their skill point rewards.
    /// </summary>
    public sealed partial class EmberfallGame
    {
        sealed class QuestProgress
        {
            public QuestStatus Status;
            public int[] Baselines;
        }

        readonly Dictionary<string, QuestProgress> _quests = new Dictionary<string, QuestProgress>();
        readonly HashSet<string> _questsReadyNotified = new HashSet<string>();

        public QuestStatus QuestState(string questId)
        {
            QuestProgress p;
            if (_quests.TryGetValue(questId, out p)) return p.Status;
            var q = Content.Quests.Get(questId);
            if (q == null) return QuestStatus.Locked;
            foreach (var req in q.Requires)
            {
                QuestProgress rp;
                if (!_quests.TryGetValue(req, out rp) || rp.Status != QuestStatus.Complete) return QuestStatus.Locked;
            }
            return QuestStatus.Available;
        }

        public int QuestPoints
        {
            get
            {
                int n = 0;
                foreach (var q in Content.Quests.All) if (QuestState(q.Id) == QuestStatus.Complete) n += q.QuestPoints;
                return n;
            }
        }

        public int QuestPointsTotal
        {
            get
            {
                int n = 0;
                foreach (var q in Content.Quests.All) n += q.QuestPoints;
                return n;
            }
        }

        /// <summary>Permanent skill points earned from quests (added to every run's starting points).</summary>
        public int QuestSkillPoints
        {
            get
            {
                int n = 0;
                foreach (var q in Content.Quests.All) if (QuestState(q.Id) == QuestStatus.Complete) n += q.RewardSkillPoints;
                return n;
            }
        }

        public bool AcceptQuest(string questId)
        {
            var q = Content.Quests.Get(questId);
            if (q == null) return false;
            var state = QuestState(questId);
            if (state != QuestStatus.Available)
            {
                Say(state == QuestStatus.Locked ? "Finish the earlier quests first." : "You've already taken that quest.");
                return false;
            }
            var baselines = new int[q.Objectives.Count];
            for (int i = 0; i < q.Objectives.Count; i++)
                if (q.Objectives[i].Kind == QuestObjectiveKind.Kill) baselines[i] = Kills(q.Objectives[i].Target);
            _quests[questId] = new QuestProgress { Status = QuestStatus.Active, Baselines = baselines };
            Say("Quest accepted: " + q.Name + ".");
            Touch();
            return true;
        }

        /// <summary>Progress toward one objective, capped at its amount.</summary>
        public int ObjectiveProgress(QuestDef q, int index)
        {
            var o = q.Objectives[index];
            var state = QuestState(q.Id);
            if (state == QuestStatus.Complete) return o.Amount;
            switch (o.Kind)
            {
                case QuestObjectiveKind.Kill:
                    QuestProgress p;
                    if (state != QuestStatus.Active || !_quests.TryGetValue(q.Id, out p)) return 0;
                    int baseline = p.Baselines != null && index < p.Baselines.Length ? p.Baselines[index] : 0;
                    return Math.Min(o.Amount, Math.Max(0, Kills(o.Target) - baseline));
                case QuestObjectiveKind.Deliver:
                    return Math.Min(o.Amount, CountAnywhere(o.Target));
                case QuestObjectiveKind.ReachLevel:
                    return Math.Min(o.Amount, Skills.Level(o.Skill));
                default:
                    return 0;
            }
        }

        public bool CanHandIn(string questId)
        {
            var q = Content.Quests.Get(questId);
            if (q == null || QuestState(questId) != QuestStatus.Active) return false;
            for (int i = 0; i < q.Objectives.Count; i++)
                if (ObjectiveProgress(q, i) < q.Objectives[i].Amount) return false;
            return true;
        }

        public bool HandInQuest(string questId)
        {
            var q = Content.Quests.Get(questId);
            if (q == null || !CanHandIn(questId))
            {
                Say("That quest isn't finished yet.");
                return false;
            }
            foreach (var o in q.Objectives)
                if (o.Kind == QuestObjectiveKind.Deliver) Consume(o.Target, o.Amount);

            _quests[questId].Status = QuestStatus.Complete;
            _questsReadyNotified.Remove(questId);

            var rewards = new List<string>();
            if (q.RewardGold > 0)
            {
                Gold += q.RewardGold;
                rewards.Add(q.RewardGold.ToString("N0") + " gold");
            }
            if (q.RewardCombatXp > 0)
            {
                var skill = CombatStyles.Skill(Style);
                GrantQuestXp(skill, q.RewardCombatXp);
                rewards.Add(q.RewardCombatXp.ToString("N0") + " " + SkillInfo.Name(skill) + " XP");
            }
            foreach (var kv in q.RewardXp)
            {
                GrantQuestXp(kv.Key, kv.Value);
                rewards.Add(kv.Value.ToString("N0") + " " + SkillInfo.Name(kv.Key) + " XP");
            }
            foreach (var item in q.RewardItems)
            {
                Store(item.ItemId, item.Count, null);
                var def = Def(item.ItemId);
                rewards.Add(item.Count + " x " + (def != null ? def.Name : item.ItemId));
            }
            if (q.RewardSkillPoints > 0)
            {
                Tree.AddPoints(q.RewardSkillPoints);
                rewards.Add(q.RewardSkillPoints + " permanent skill point" + (q.RewardSkillPoints > 1 ? "s" : ""));
            }
            Say("Quest complete: " + q.Name + "! Rewards: " + string.Join(", ", rewards) + "."
                + (string.IsNullOrEmpty(q.Unlocks) ? "" : " Unlocked: " + q.Unlocks + "."));
            Touch();
            return true;
        }

        /// <summary>Quest XP isn't boosted by your XP multipliers, but does grant skill points on level-ups.</summary>
        void GrantQuestXp(SkillId skill, double xp)
        {
            int levels = Skills.AddXp(skill, xp);
            XpGained?.Invoke(skill, xp);
            if (levels > 0)
            {
                Tree.AddPoints(levels);
                Say("Level up! " + SkillInfo.Name(skill) + " is now level " + Skills.Level(skill) + ".");
            }
        }

        /// <summary>Lets you know once when an active quest is ready to hand in.</summary>
        void CheckQuestProgress()
        {
            foreach (var kv in _quests)
            {
                if (kv.Value.Status != QuestStatus.Active || _questsReadyNotified.Contains(kv.Key)) continue;
                if (!CanHandIn(kv.Key)) continue;
                _questsReadyNotified.Add(kv.Key);
                Say("Quest ready to hand in: " + Content.Quests.Get(kv.Key).Name + " (Quests tab).");
            }
        }

        public int ActiveQuestsReady
        {
            get
            {
                int n = 0;
                foreach (var kv in _quests) if (kv.Value.Status == QuestStatus.Active && CanHandIn(kv.Key)) n++;
                return n;
            }
        }

        void WriteQuests(SaveData save)
        {
            save.quests = new List<QuestSave>();
            foreach (var kv in _quests)
            {
                var qs = new QuestSave { id = kv.Key, status = (int)kv.Value.Status };
                if (kv.Value.Baselines != null) qs.baselines.AddRange(kv.Value.Baselines);
                save.quests.Add(qs);
            }
        }

        void ReadQuests(SaveData save)
        {
            _quests.Clear();
            _questsReadyNotified.Clear();
            if (save.quests == null) return;
            foreach (var qs in save.quests)
            {
                if (qs == null || Content.Quests.Get(qs.id) == null) continue;
                var status = qs.status == (int)QuestStatus.Complete ? QuestStatus.Complete : QuestStatus.Active;
                _quests[qs.id] = new QuestProgress
                {
                    Status = status,
                    Baselines = qs.baselines != null ? qs.baselines.ToArray() : new int[0]
                };
            }
        }
    }
}
