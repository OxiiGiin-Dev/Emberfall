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
            public Button Fight;
        }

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
                    info.Add(MakeLabel("card-title", m.Name + "   Lv " + m.Level));
                    info.Add(MakeLabel("card-line", "HP " + m.Hitpoints + "  ·  AC " + m.ArmorClass + "  ·  hits +" + m.ToHit
                                                     + " for " + Dice.Text(m.DiceCount, m.DiceSides, m.DamageBonus)));
                    var weakness = new StringBuilder();
                    if (m.Weakness != CombatStyle.None) weakness.Append("Weak to ").Append(CombatStyles.Name(m.Weakness));
                    if (m.Resistance != CombatStyle.None)
                        weakness.Append(weakness.Length > 0 ? "  ·  " : "").Append("Resists ").Append(CombatStyles.Name(m.Resistance));
                    if (weakness.Length > 0) info.Add(MakeLabel("card-line", weakness.ToString()));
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
            _monsterInfo.text = m != null ? m.Description : "Pick a monster on the left. Weapons decide your style: swords and tools are Melee, bows are Archery, staffs are Magic.";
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
                view.Root.EnableInClassList("card--active", current);
                view.Fight.text = current ? "Fighting" : "Fight";
                view.Fight.SetEnabled(!current);
            }
        }
    }
}
