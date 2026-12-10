using System.Collections.Generic;
using System.Text;
using Emberfall.Core;
using UnityEngine.UIElements;

namespace Emberfall.UI
{
    /// <summary>The Combat tab: monster list by area, the live fight, spells, auto-eat and the battle log.</summary>
    public sealed partial class GameUI
    {
        const int MaxFeedLines = 12;

        sealed class MonsterView
        {
            public MonsterDef Def;
            public VisualElement Root;
            public Label Kills;
            public Label Lock;
            public Button Fight;
        }

        sealed class ActiveSkillView
        {
            public string Id;
            public VisualElement Root;
            public Button Use;
            public Toggle Auto;
        }

        readonly List<ActiveSkillView> _activeSkillViews = new List<ActiveSkillView>();
        VisualElement _activeSkillRow;
        Label _combatStatus;
        string _activeSkillKey;
        VisualElement _stanceRow;
        Label _stanceTitle;
        Label _stanceInfo;
        readonly List<Button> _stanceButtons = new List<Button>();
        CombatStyle _stanceStyle = (CombatStyle)(-1);

        readonly List<MonsterView> _monsterViews = new List<MonsterView>();
        readonly Dictionary<string, Button> _spellButtons = new Dictionary<string, Button>();
        readonly Dictionary<int, Button> _eatButtons = new Dictionary<int, Button>();

        Label _combatTitle;
        Label _combatStyleLabel;
        Label _playerFighterName;
        Label _monsterFighterName;
        Label _monsterInfo;
        ProgressBar _playerHpBar;
        ProgressBar _manaBar;
        ProgressBar _playerSwingBar;
        ProgressBar _monsterHpBar;
        ProgressBar _monsterSwingBar;
        Button _retreatButton;
        VisualElement _combatFeed;

        void BuildCombatPanel()
        {
            _combatTitle = _root.Q<Label>("combatTitle");
            _combatStyleLabel = _root.Q<Label>("combatStyleLabel");
            _playerFighterName = _root.Q<Label>("playerFighterName");
            _monsterFighterName = _root.Q<Label>("monsterFighterName");
            _monsterInfo = _root.Q<Label>("monsterInfo");
            _playerHpBar = _root.Q<ProgressBar>("playerHpBar");
            _manaBar = _root.Q<ProgressBar>("manaBar");
            _playerSwingBar = _root.Q<ProgressBar>("playerSwingBar");
            _monsterHpBar = _root.Q<ProgressBar>("monsterHpBar");
            _monsterSwingBar = _root.Q<ProgressBar>("monsterSwingBar");
            foreach (var bar in new[] { _playerHpBar, _manaBar, _playerSwingBar, _monsterHpBar, _monsterSwingBar }) InitBar(bar);
            _combatFeed = _root.Q<VisualElement>("combatFeed");
            _combatStatus = _root.Q<Label>("combatStatus");
            _activeSkillRow = _root.Q<VisualElement>("activeSkillRow");
            _stanceRow = _root.Q<VisualElement>("stanceRow");
            _stanceTitle = _root.Q<Label>("stanceTitle");
            _stanceInfo = _root.Q<Label>("stanceInfo");

            _retreatButton = _root.Q<Button>("retreatButton");
            _retreatButton.clicked += () => _game.StopCombat("You retreat from the fight.");

            BindEat("eatOff", 0);
            BindEat("eat30", 30);
            BindEat("eat50", 50);
            BindEat("eat70", 70);

            var spellRow = _root.Q<VisualElement>("spellRow");
            foreach (var spell in _game.Content.Spells.All)
            {
                var id = spell.Id;
                var b = MakeButton(spell.Name, () => _game.SelectSpell(id), "btn-small");
                b.tooltip = spell.Description + "  " + spell.DamageText() + (spell.IsCantrip ? ", free." : ", " + spell.Mana + " mana.")
                            + " Needs Magic " + spell.Level + ".";
                _spellButtons[id] = b;
                spellRow.Add(b);
            }

            var list = _root.Q<ScrollView>("monsterList");
            foreach (var area in _game.Content.Monsters.Areas)
            {
                list.Add(MakeLabel("area-title", area));
                foreach (var m in _game.Content.Monsters.All)
                {
                    if (m.Area != area) continue;
                    VisualElement info, buttons;
                    var card = MakeCard(out info, out buttons);
                    var view = new MonsterView { Def = m, Root = card };
                    if (m.IsBoss)
                    {
                        card.AddToClassList("boss-card");
                        info.Add(MakeLabel("boss-tag", "BOSS"));
                    }
                    info.Add(MakeLabel("card-title", m.Name + "   Lv " + m.Level));
                    info.Add(MakeLabel("card-line", "HP " + m.Hitpoints + "  ·  AC " + m.ArmorClass + "  ·  hits +" + m.ToHit
                                                     + " for " + Dice.Text(m.DiceCount, m.DiceSides, m.DamageBonus)));
                    var weakness = new StringBuilder();
                    if (m.Weakness != CombatStyle.None) weakness.Append("Weak to ").Append(CombatStyles.Name(m.Weakness));
                    if (m.Resistance != CombatStyle.None)
                        weakness.Append(weakness.Length > 0 ? "  ·  " : "").Append("Resists ").Append(CombatStyles.Name(m.Resistance));
                    if (weakness.Length > 0) info.Add(MakeLabel("card-line", weakness.ToString()));
                    if (m.Abilities.Count > 0)
                    {
                        var names = new List<string>();
                        foreach (var a in m.Abilities) names.Add(a.Name);
                        info.Add(MakeLabel("card-line", "Abilities: " + string.Join(", ", names)));
                    }
                    view.Lock = MakeLabel("card-warning");
                    info.Add(view.Lock);
                    view.Kills = MakeLabel("card-line");
                    info.Add(view.Kills);
                    var monsterId = m.Id;
                    view.Fight = MakeButton("Fight", () => _game.StartCombat(monsterId), "btn-primary");
                    buttons.Add(view.Fight);
                    list.Add(card);
                    _monsterViews.Add(view);
                }
            }

            _game.CombatLog += OnCombatLog;
        }

        void BindEat(string name, int percent)
        {
            var b = _root.Q<Button>(name);
            _eatButtons[percent] = b;
            b.clicked += () => _game.SetAutoEat(percent / 100.0);
        }

        void OnCombatLog(string line)
        {
            if (_combatFeed == null) return;
            if (_combatFeed.childCount > 0) _combatFeed[0].RemoveFromClassList("log-line--new");
            var label = MakeLabel("log-line", line);
            label.AddToClassList("log-line--new");
            _combatFeed.Insert(0, label);
            while (_combatFeed.childCount > MaxFeedLines) _combatFeed.RemoveAt(_combatFeed.childCount - 1);
        }

        void DisposeCombat()
        {
            _game.CombatLog -= OnCombatLog;
        }

        /// <summary>Health, mana and swing timers move every frame.</summary>
        void RefreshCombatPerFrame()
        {
            if (_tab != Tab.Combat) return;
            int maxHp = _game.MaxHitpoints;
            _playerHpBar.value = maxHp > 0 ? (float)_game.PlayerHp / maxHp : 0f;
            _playerHpBar.title = "HP " + _game.PlayerHp + " / " + maxHp;
            _manaBar.value = _game.MaxMana > 0 ? (float)(_game.Mana / _game.MaxMana) : 0f;
            _manaBar.title = "Mana " + (int)_game.Mana + " / " + _game.MaxMana;
            _playerSwingBar.value = _game.PlayerSwingProgress;
            _combatStatus.text = CombatStatusText();
            foreach (var view in _activeSkillViews)
            {
                double cd = _game.CooldownLeft(view.Id);
                double buff = _game.BuffLeft(view.Id);
                var def = ActiveSkills.Get(view.Id);
                view.Use.text = def.Name + (buff > 0 ? " (" + System.Math.Ceiling(buff) + "s)" : cd > 0 ? " [" + System.Math.Ceiling(cd) + "s]" : "");
                view.Root.EnableInClassList("active-skill--live", buff > 0);
            }
            _monsterSwingBar.value = _game.MonsterSwingProgress;

            var m = _game.CombatTarget;
            if (m != null && _game.MonsterAlive)
            {
                _monsterHpBar.value = (float)_game.MonsterHp / m.Hitpoints;
                _monsterHpBar.title = "HP " + _game.MonsterHp + " / " + m.Hitpoints;
            }
            else
            {
                _monsterHpBar.value = 0f;
                _monsterHpBar.title = m != null ? "Next one appears..." : "";
            }
        }

        void RefreshCombat()
        {
            var m = _game.CombatTarget;
            var style = _game.Style;
            _combatTitle.text = m != null ? "Fighting: " + m.Name : "Combat";
            var sb = new StringBuilder();
            sb.Append("Combat level ").Append(_game.CombatLevel).Append(".  Style: ").Append(CombatStyles.Name(style))
              .Append(" (from your weapon)  ·  ").Append(AttackLine(style)).Append("  ·  AC ").Append(_game.ArmorClass);
            if (style == CombatStyle.Magic)
            {
                var spell = _game.ActiveSpell;
                if (spell != null) sb.Append("  ·  casting ").Append(spell.Name).Append(" (").Append(spell.DamageText()).Append(')');
            }
            if (style == CombatStyle.Ranged)
            {
                var ammo = _game.Equipment.GetStack(EquipSlot.Ammo);
                sb.Append("  ·  arrows: ").Append(ammo.IsEmpty ? "none!" : ammo.count.ToString("N0"));
            }
            _combatStyleLabel.text = sb.ToString();

            _playerFighterName.text = _game.Character.Name;
            _monsterFighterName.text = m != null ? m.Name + "  (Lv " + m.Level + ")" : "No target";
            if (m != null)
            {
                var info = new StringBuilder(m.Description);
                foreach (var a in m.Abilities) info.Append('\n').Append(a.Describe());
                _monsterInfo.text = info.ToString();
            }
            else
            {
                _monsterInfo.text = "Pick a monster on the left. Weapons decide your style: swords and tools are Melee, bows are Archery, staffs are Magic.";
            }
            RefreshActiveSkills();
            RefreshStances();
            _retreatButton.SetEnabled(m != null);
            _manaBar.EnableInClassList("hidden", style != CombatStyle.Magic);

            foreach (var kv in _eatButtons)
                kv.Value.EnableInClassList("btn-selected", (int)System.Math.Round(_game.AutoEatThreshold * 100) == kv.Key);

            int magic = _game.Skills.Level(SkillId.Magic);
            foreach (var kv in _spellButtons)
            {
                var spell = _game.Content.Spells.Get(kv.Key);
                kv.Value.SetEnabled(magic >= spell.Level);
                kv.Value.text = spell.Name + (spell.IsCantrip ? " (free)" : " " + spell.Mana + "mp");
                kv.Value.EnableInClassList("btn-selected", _game.SelectedSpellId == kv.Key);
            }

            foreach (var view in _monsterViews)
            {
                int kills = _game.Kills(view.Def.Id);
                view.Kills.text = kills > 0 ? "Defeated " + kills.ToString("N0") + " times" : "Not yet defeated";
                bool current = m == view.Def;
                string locked;
                bool unlocked = _game.IsUnlocked(view.Def, out locked);
                view.Lock.text = unlocked ? "" : locked;
                view.Lock.EnableInClassList("hidden", unlocked);
                view.Root.EnableInClassList("card--active", current);
                view.Fight.text = current ? "Fighting" : unlocked ? "Fight" : "Locked";
                view.Fight.SetEnabled(!current && unlocked);
            }
        }

        /// <summary>RuneScape-style stance buttons for the current weapon's style.</summary>
        void RefreshStances()
        {
            var style = _game.Style == CombatStyle.None ? CombatStyle.Melee : _game.Style;
            if (style != _stanceStyle)
            {
                _stanceStyle = style;
                _stanceRow.Clear();
                _stanceButtons.Clear();
                for (int i = 0; i < TrainingStances.Count(style); i++)
                {
                    int stance = i;
                    var b = MakeButton(TrainingStances.Name(style, i), () => _game.SetStance(style, stance), "btn-small");
                    _stanceRow.Add(b);
                    _stanceButtons.Add(b);
                }
            }
            int current = _game.Stance(style);
            for (int i = 0; i < _stanceButtons.Count; i++) _stanceButtons[i].EnableInClassList("btn-selected", i == current);
            _stanceTitle.text = "Training stance (" + CombatStyles.Name(style) + ")";
            _stanceInfo.text = "XP goes to " + TrainingStances.Describe(style, current)
                               + ". 25% of all combat XP always goes to Vitality.";
        }

        string CombatStatusText()
        {
            if (!_game.InCombat) return "";
            var parts = new List<string>();
            if (_game.IsPoisoned) parts.Add("Poisoned");
            foreach (var id in ActiveSkills.Ids)
            {
                double left = _game.BuffLeft(id);
                if (left > 0) parts.Add(ActiveSkills.Get(id).Name + " " + System.Math.Ceiling(left) + "s");
            }
            if (_game.MonsterEnraged) parts.Add(_game.CombatTarget.Name + " is ENRAGED");
            double breath = _game.BreathCountdown;
            if (breath >= 0 && breath < 1000) parts.Add("Breath attack in " + System.Math.Ceiling(breath) + "s");
            return string.Join("  ·  ", parts);
        }

        /// <summary>Rebuilds the skill bar when the set of unlocked skills changes, then updates it.</summary>
        void RefreshActiveSkills()
        {
            var ids = new List<string>();
            foreach (var def in _game.UnlockedActiveSkills) ids.Add(def.Id);
            string key = string.Join(",", ids);
            if (key != _activeSkillKey)
            {
                _activeSkillKey = key;
                _activeSkillRow.Clear();
                _activeSkillViews.Clear();
                if (ids.Count == 0) _activeSkillRow.Add(MakeLabel("muted", "None yet. Skill nodes on the passive tree unlock them."));
                foreach (var id in ids)
                {
                    var def = ActiveSkills.Get(id);
                    var view = new ActiveSkillView { Id = id, Root = new VisualElement() };
                    view.Root.AddToClassList("active-skill");
                    var skillId = id;
                    view.Use = MakeButton(def.Name, () => _game.UseActiveSkill(skillId), "btn-small");
                    view.Auto = new Toggle("Auto");
                    view.Auto.RegisterValueChangedCallback(evt => _game.SetAutoUse(skillId, evt.newValue));
                    view.Root.Add(view.Use);
                    view.Root.Add(view.Auto);
                    _activeSkillRow.Add(view.Root);
                    _activeSkillViews.Add(view);
                }
            }
            foreach (var view in _activeSkillViews)
            {
                view.Auto.SetValueWithoutNotify(_game.IsAutoUse(view.Id));
                string reason;
                view.Use.SetEnabled(_game.CanUseActiveSkill(view.Id, out reason));
            }
        }
    }
}
