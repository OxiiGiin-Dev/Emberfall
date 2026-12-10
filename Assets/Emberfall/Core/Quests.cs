using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    public enum QuestObjectiveKind
    {
        /// <summary>Defeat a monster a number of times after accepting the quest.</summary>
        Kill,
        /// <summary>Hand over items (taken from the backpack and bank when you hand in).</summary>
        Deliver,
        /// <summary>Reach a skill level.</summary>
        ReachLevel
    }

    public sealed class QuestObjective
    {
        public QuestObjectiveKind Kind;
        /// <summary>Monster id (Kill) or item id (Deliver).</summary>
        public string Target;
        public SkillId Skill;
        public int Amount;
    }

    public sealed class QuestDef
    {
        public string Id;
        public string Name;
        public string Area;
        public string Giver;
        public string Description = "";
        /// <summary>Quests that must be complete before this one can be accepted.</summary>
        public List<string> Requires = new List<string>();
        public List<QuestObjective> Objectives = new List<QuestObjective>();

        public int RewardGold;
        public List<ItemAmount> RewardItems = new List<ItemAmount>();
        /// <summary>Fixed XP rewards.</summary>
        public List<KeyValuePair<SkillId, double>> RewardXp = new List<KeyValuePair<SkillId, double>>();
        /// <summary>XP that goes to the combat style of the weapon you're holding when you hand in.</summary>
        public double RewardCombatXp;
        /// <summary>Permanent skill points: they come back after every prestige.</summary>
        public int RewardSkillPoints;
        public int QuestPoints = 1;
        /// <summary>Text shown for what else completing it opens (for example a boss).</summary>
        public string Unlocks;
    }

    public enum QuestStatus
    {
        Locked = 0,
        Available = 1,
        Active = 2,
        Complete = 3
    }

    public sealed class QuestDatabase
    {
        readonly Dictionary<string, QuestDef> _byId = new Dictionary<string, QuestDef>();
        readonly List<QuestDef> _all = new List<QuestDef>();

        public IReadOnlyList<QuestDef> All => _all;

        public QuestDef Add(QuestDef q)
        {
            _byId.Add(q.Id, q);
            _all.Add(q);
            return q;
        }

        public QuestDef Get(string id)
        {
            if (id == null) return null;
            QuestDef q;
            return _byId.TryGetValue(id, out q) ? q : null;
        }
    }

    [Serializable]
    public class QuestSave
    {
        public string id;
        /// <summary>2 = active, 3 = complete.</summary>
        public int status;
        /// <summary>Kill counts when the quest was accepted, one per objective (0 for other objectives).</summary>
        public List<int> baselines = new List<int>();
    }
}
