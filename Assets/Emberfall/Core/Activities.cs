using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// A repeatable idle action: mining a rock, smelting a bar, forging a sword.
    /// Each cycle takes <see cref="Seconds"/>, consumes <see cref="Inputs"/>,
    /// produces <see cref="Outputs"/> and awards <see cref="Xp"/>.
    /// </summary>
    public sealed class ActivityDef
    {
        public string Id;
        public string Name;
        public SkillId Skill;
        public int Level = 1;
        public double Seconds = 3;
        public double Xp;
        public ToolType Tool = ToolType.None;
        public int ToolTier;
        public ItemAmount[] Inputs = new ItemAmount[0];
        public ItemAmount[] Outputs = new ItemAmount[0];

        public bool IsGathering => SkillInfo.Category(Skill) == SkillCategory.Gathering;
    }

    public sealed class ActivityDatabase
    {
        readonly Dictionary<string, ActivityDef> _byId = new Dictionary<string, ActivityDef>();
        readonly List<ActivityDef> _all = new List<ActivityDef>();

        public IReadOnlyList<ActivityDef> All => _all;

        public ActivityDef Add(ActivityDef def)
        {
            _byId.Add(def.Id, def);
            _all.Add(def);
            return def;
        }

        public ActivityDef Get(string id)
        {
            if (id == null) return null;
            ActivityDef def;
            return _byId.TryGetValue(id, out def) ? def : null;
        }

        public List<ActivityDef> ForSkill(SkillId skill)
        {
            var list = new List<ActivityDef>();
            foreach (var a in _all) if (a.Skill == skill) list.Add(a);
            list.Sort((x, y) => x.Level.CompareTo(y.Level));
            return list;
        }
    }
}
