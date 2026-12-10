using System;
using System.Collections.Generic;
using System.Text;
using Emberfall.Core;
using UnityEngine;
using UnityEngine.UIElements;

namespace Emberfall.UI
{
    /// <summary>
    /// Binds the EmberfallMain.uxml layout to the game: character sheet, skills, bank,
    /// backpack and worn equipment. Redraws only when the game's Revision changes,
    /// except the activity progress bar which animates every frame.
    /// </summary>
    public sealed partial class GameUI : IDisposable
    {
        public enum Tab
        {
            Character,
            Skills,
            Combat,
            Quests,
            Tree,
            Storage,
            Workers,
            Bank
        }

        const int MaxLogLines = 60;

        sealed class SlotView
        {
            public VisualElement Root;
            public Label Icon;
            public Label Qty;
            public string TierClass;
        }

        sealed class ActivityRow
        {
            public ActivityDef Def;
            public VisualElement Root;
            public Label Req;
            public Label Recipe;
            public Label Status;
            public Button Button;
        }

        readonly VisualElement _root;
        readonly EmberfallGame _game;
        readonly GameController _controller;

        int _seenRevision = -1;
        Tab _tab = Tab.Skills;
        SkillId _selectedSkill = SkillId.Mining;
        int _withdrawAmount = 1;
        SlotRef _hovered = SlotRef.None;
        bool _editingName;
        bool _confirmNewGame;

        // top bar
        readonly Label _charNameLabel;
        readonly ProgressBar _charXpBar;
        readonly Label _activityLabel;
        readonly ProgressBar _activityBar;
        readonly Button _stopButton;
        readonly Toggle _bankLinkToggle;
        readonly Label _goldLabel;

        // tabs
        readonly Dictionary<Tab, Button> _tabButtons = new Dictionary<Tab, Button>();
        readonly Dictionary<Tab, VisualElement> _panels = new Dictionary<Tab, VisualElement>();

        // character
        readonly TextField _nameField;
        readonly Label _charModeLabel;
        readonly Label _charPointsLabel;
        readonly Button _confirmStatsButton;
        readonly Button _resetStatsButton;
        readonly Button _newGameButton;

        // skills
        readonly Dictionary<SkillId, VisualElement> _skillEntries = new Dictionary<SkillId, VisualElement>();
        readonly Dictionary<SkillId, Label> _skillLevelLabels = new Dictionary<SkillId, Label>();
        readonly Label _skillTitle;
        readonly Label _skillDescription;
        readonly ProgressBar _skillXpBar;
        readonly ScrollView _activityList;
        readonly Label _skillSpeedLabel;
        bool _showAllActivities;
        readonly Button _claimCapeButton;
        readonly List<ActivityRow> _activityRows = new List<ActivityRow>();

        // storage
        readonly VisualElement _bankPanel;
        readonly VisualElement _bankGrid;
        readonly Label _bankCountLabel;
        readonly Dictionary<int, Button> _withdrawButtons = new Dictionary<int, Button>();
        readonly Button _sellModeButton;
        readonly Label _bankHint;
        bool _sellMode;
        readonly List<SlotView> _bankSlots = new List<SlotView>();
        readonly VisualElement _backpackGrid;
        readonly Label _backpackTitle;
        readonly SlotView[] _backpackSlots;

        // info + log
        readonly Label _itemInfoTitle;
        readonly Label _itemInfoBody;
        readonly ScrollView _log;

        public GameUI(VisualElement root, EmberfallGame game, GameController controller)
        {
            _root = root;
            _game = game;
            _controller = controller;

            _charNameLabel = root.Q<Label>("charNameLabel");
            _charXpBar = root.Q<ProgressBar>("charXpBar");
            _activityLabel = root.Q<Label>("activityLabel");
            _activityBar = root.Q<ProgressBar>("activityBar");
            _stopButton = root.Q<Button>("stopButton");
            _bankLinkToggle = root.Q<Toggle>("bankLinkToggle");
            _goldLabel = root.Q<Label>("goldLabel");
            InitBar(_charXpBar);
            InitBar(_activityBar);

            _stopButton.clicked += () =>
            {
                if (_game.InCombat) _game.StopCombat("You retreat from the fight.");
                else _game.StopActivity("You stop what you're doing.");
            };
            root.Q<Button>("saveButton").clicked += () =>
            {
                _controller.Save();
                Log("Game saved.");
            };
            _bankLinkToggle.RegisterValueChangedCallback(evt =>
            {
                _game.BankLink = evt.newValue;
                _game.Touch();
            });
            _bankLinkToggle.tooltip = "When on, production uses materials from your bank and overflow goes to the bank.";

            BindTab(Tab.Character, "tabCharacter", "characterPanel");
            BindTab(Tab.Skills, "tabSkills", "skillsPanel");
            BindTab(Tab.Combat, "tabCombat", "combatPanel");
            BindTab(Tab.Quests, "tabQuests", "questsPanel");
            BindTab(Tab.Tree, "tabTalents", "talentsPanel");
            BindTab(Tab.Storage, "tabStorage", "storagePanel");
            BindTab(Tab.Workers, "tabWorkers", "workersPanel");
            BindTab(Tab.Bank, "tabBank", "bankPanel");

            // character
            _nameField = root.Q<TextField>("nameField");
            _nameField.RegisterCallback<FocusInEvent>(_ => _editingName = true);
            _nameField.RegisterCallback<FocusOutEvent>(_ =>
            {
                _editingName = false;
                _game.Rename(_nameField.value);
            });
            _charModeLabel = root.Q<Label>("charModeLabel");
            _charPointsLabel = root.Q<Label>("charPointsLabel");
            _confirmStatsButton = root.Q<Button>("confirmStatsButton");
            _resetStatsButton = root.Q<Button>("resetStatsButton");
            _newGameButton = root.Q<Button>("newGameButton");
            _confirmStatsButton.clicked += () => _game.ConfirmAbilities();
            _resetStatsButton.clicked += () => _game.ResetPendingAbilities();
            _newGameButton.clicked += OnNewGameClicked;
            BuildCharacterPanel();

            // skills
            _skillTitle = root.Q<Label>("skillTitle");
            _skillDescription = root.Q<Label>("skillDescription");
            _skillXpBar = root.Q<ProgressBar>("skillXpBar");
            InitBar(_skillXpBar);
            _activityList = root.Q<ScrollView>("activityList");
            _skillSpeedLabel = root.Q<Label>("skillSpeedLabel");
            _claimCapeButton = root.Q<Button>("claimCapeButton");
            var showAll = root.Q<Toggle>("showAllToggle");
            showAll.tooltip = "Show every recipe, not just what you've unlocked and the next few.";
            showAll.RegisterValueChangedCallback(evt =>
            {
                _showAllActivities = evt.newValue;
                _seenRevision = -1;
            });
            _claimCapeButton.clicked += () => _game.ClaimSkillcape(_selectedSkill);
            BuildSkillList(root.Q<ScrollView>("skillList"));

            // bank
            _bankPanel = root.Q<VisualElement>("bankPanel");
            _bankGrid = root.Q<VisualElement>("bankGrid");
            _bankCountLabel = root.Q<Label>("bankCountLabel");
            BindWithdraw("withdraw1", 1);
            BindWithdraw("withdraw5", 5);
            BindWithdraw("withdraw10", 10);
            BindWithdraw("withdrawAll", int.MaxValue);
            _bankHint = root.Q<Label>("bankHint");
            _sellModeButton = root.Q<Button>("sellModeButton");
            _sellModeButton.clicked += () =>
            {
                _sellMode = !_sellMode;
                RefreshBankHint();
            };
            root.Q<Button>("sortBankButton").clicked += () => _game.SortBank();
            root.Q<Button>("sortBackpackButton").clicked += () => _game.SortBackpack();
            root.Q<Button>("depositAllButton").clicked += () =>
            {
                if (_game.DepositAll() == 0) Log("Nothing to deposit.");
            };

            // backpack + equipment
            _backpackGrid = root.Q<VisualElement>("backpackGrid");
            _backpackTitle = root.Q<Label>("backpackTitle");
            _backpackSlots = new SlotView[_game.Backpack.Size];
            for (int i = 0; i < _backpackSlots.Length; i++)
            {
                _backpackSlots[i] = CreateSlot(new SlotRef(SlotArea.Backpack, i), null);
                _backpackGrid.Add(_backpackSlots[i].Root);
            }
            BuildEquipmentPanel();

            _itemInfoTitle = root.Q<Label>("itemInfoTitle");
            _itemInfoBody = root.Q<Label>("itemInfoBody");
            _log = root.Q<ScrollView>("log");

            _game.Message += Log;
            BuildProgressionPanels();
            BuildCombatPanel();
            BuildQuests();

            SelectSkill(_selectedSkill);
            ShowTab(_tab);
            ShowInfo(SlotRef.None);
            Refresh();
        }

        public void Dispose()
        {
            DisposeCombat();
            _game.Message -= Log;
        }

        static void InitBar(ProgressBar bar)
        {
            bar.lowValue = 0f;
            bar.highValue = 1f;
        }

        // ================================================================== building

        void BindTab(Tab tab, string buttonName, string panelName)
        {
            var button = _root.Q<Button>(buttonName);
            _tabButtons[tab] = button;
            _panels[tab] = _root.Q<VisualElement>(panelName);
            button.clicked += () => ShowTab(tab);
        }

        void BindWithdraw(string name, int amount)
        {
            var button = _root.Q<Button>(name);
            _withdrawButtons[amount] = button;
            button.clicked += () =>
            {
                _withdrawAmount = amount;
                RefreshWithdrawButtons();
            };
        }

        void BuildSkillList(ScrollView list)
        {
            foreach (var skill in SkillInfo.All)
            {
                var s = skill;
                var entry = new Button(() => SelectSkill(s));
                entry.AddToClassList("skill-entry");
                var name = new Label(SkillInfo.Name(skill));
                name.AddToClassList("skill-entry-name");
                name.pickingMode = PickingMode.Ignore;
                var level = new Label();
                level.AddToClassList("skill-entry-level");
                level.pickingMode = PickingMode.Ignore;
                entry.Add(name);
                entry.Add(level);
                list.Add(entry);
                _skillEntries[skill] = entry;
                _skillLevelLabels[skill] = level;
            }
        }

        SlotView CreateSlot(SlotRef slotRef, string placeholder)
        {
            var view = new SlotView { Root = new VisualElement() };
            view.Root.AddToClassList("slot");
            view.Root.userData = slotRef;

            if (placeholder != null)
            {
                var ph = new Label(placeholder);
                ph.AddToClassList("slot-placeholder");
                ph.pickingMode = PickingMode.Ignore;
                view.Root.Add(ph);
            }

            view.Icon = new Label();
            view.Icon.AddToClassList("slot-icon");
            view.Icon.pickingMode = PickingMode.Ignore;
            view.Qty = new Label();
            view.Qty.AddToClassList("slot-qty");
            view.Qty.pickingMode = PickingMode.Ignore;
            view.Root.Add(view.Icon);
            view.Root.Add(view.Qty);

            view.Root.AddManipulator(new SlotDragManipulator(this, slotRef));
            view.Root.RegisterCallback<PointerEnterEvent>(_ => ShowInfo(slotRef));
            view.Root.RegisterCallback<PointerLeaveEvent>(_ =>
            {
                if (_hovered.Area == slotRef.Area && _hovered.Index == slotRef.Index) ShowInfo(SlotRef.None);
            });
            return view;
        }

        // ================================================================== navigation

        public void ShowTab(Tab tab)
        {
            _tab = tab;
            foreach (var kv in _panels) kv.Value.EnableInClassList("hidden", kv.Key != tab);
            foreach (var kv in _tabButtons) kv.Value.EnableInClassList("nav-tab--active", kv.Key == tab);
            _backpackTitle.text = "Backpack";
            _backpackTitle.tooltip = tab == Tab.Bank ? "Click an item to deposit it." : "Click an item to wear it. Right-click for more.";
            _seenRevision = -1;
        }

        void SelectSkill(SkillId skill)
        {
            _selectedSkill = skill;
            foreach (var kv in _skillEntries) kv.Value.EnableInClassList("skill-entry--selected", kv.Key == skill);
            BuildActivityRows();
            _seenRevision = -1;
        }

        void BuildActivityRows()
        {
            _activityList.Clear();
            _activityRows.Clear();
            foreach (var def in _game.Content.Activities.ForSkill(_selectedSkill))
            {
                var row = new ActivityRow { Def = def, Root = new VisualElement() };
                row.Root.AddToClassList("activity-row");

                var info = new VisualElement();
                info.AddToClassList("activity-info");
                var name = new Label(def.Name);
                name.AddToClassList("activity-name");
                row.Req = new Label();
                row.Req.AddToClassList("activity-req");
                row.Recipe = new Label();
                row.Recipe.AddToClassList("activity-recipe");
                row.Status = new Label();
                row.Status.AddToClassList("activity-status");
                info.Add(name);
                info.Add(row.Req);
                info.Add(row.Recipe);
                info.Add(row.Status);

                var captured = def;
                row.Button = new Button(() => OnActivityButton(captured));
                row.Button.AddToClassList("btn");
                row.Button.AddToClassList("activity-btn");

                row.Root.Add(info);
                row.Root.Add(row.Button);
                _activityList.Add(row.Root);
                _activityRows.Add(row);
            }
        }

        void OnActivityButton(ActivityDef def)
        {
            if (_game.CurrentActivity == def) _game.StopActivity("You stop " + def.Name.ToLowerInvariant() + ".");
            else _game.StartActivity(def.Id);
        }

        void OnNewGameClicked()
        {
            if (!_confirmNewGame)
            {
                _confirmNewGame = true;
                _newGameButton.text = "Click again to erase your save";
                _newGameButton.schedule.Execute(() =>
                {
                    _confirmNewGame = false;
                    _newGameButton.text = "Start new game";
                }).StartingIn(4000);
                return;
            }
            _confirmNewGame = false;
            _newGameButton.text = "Start new game";
            _controller.ResetSave();
            ShowTab(Tab.Character);
        }

        // ================================================================== refresh

        public void Refresh()
        {
            RefreshActivityBar();
            if (_game.Revision == _seenRevision) return;
            _seenRevision = _game.Revision;

            RefreshTop();
            RefreshCharacter();
            RefreshSkills();
            RefreshBank();
            RefreshBackpack();
            RefreshEquipment();
            RefreshToolbelt();
            RefreshProgression();
            RefreshCombat();
            if (_tab == Tab.Quests) RefreshQuests();
            ShowInfo(_hovered);
        }

        void RefreshActivityBar()
        {
            RefreshProgressionPerFrame();
            RefreshCombatPerFrame();
            if (_game.InCombat)
            {
                var target = _game.CombatTarget;
                _activityLabel.text = "Fighting " + target.Name + "  (you: " + _game.PlayerHp + "/" + _game.MaxHitpoints + " HP"
                                      + (_game.MonsterAlive ? ", it: " + _game.MonsterHp + "/" + target.Hitpoints : "") + ")";
                _activityBar.value = _game.PlayerSwingProgress;
                _stopButton.SetEnabled(true);
                return;
            }
            var a = _game.CurrentActivity;
            if (a == null)
            {
                _activityLabel.text = _game.Character.CreationComplete
                    ? "Idle. Pick a skill and press Start."
                    : "Create your character to begin.";
                _activityBar.value = 0f;
                _activityBar.title = "";
                _stopButton.SetEnabled(false);
                return;
            }
            _activityLabel.text = a.Name + "  (" + SkillInfo.Name(a.Skill) + ", " + _game.CycleSeconds(a).ToString("0.0") + "s each)";
            _activityBar.value = _game.ActivityProgress;
            _stopButton.SetEnabled(true);
        }

        void RefreshTop()
        {
            var c = _game.Character;
            _charNameLabel.text = c.Name + "  -  Level " + c.Level;
            _charXpBar.value = XpTable.ProgressToNext(c.Xp);
            _charXpBar.title = XpText(c.Xp);
            _bankLinkToggle.SetValueWithoutNotify(_game.BankLink);
            int points = _game.Tree.Points;
            _tabButtons[Tab.Tree].text = points > 0 ? "Skill tree (" + points + ")" : "Skill tree";
            int ready = _game.ActiveQuestsReady;
            _tabButtons[Tab.Quests].text = ready > 0 ? "Quests (" + ready + "!)" : "Quests";
        }

        static string XpText(double xp)
        {
            int level = XpTable.LevelForXp(xp);
            if (level >= XpTable.MaxLevel) return Math.Floor(xp).ToString("N0") + " xp (max)";
            return Math.Floor(xp).ToString("N0") + " / " + XpTable.XpForLevel(level + 1).ToString("N0") + " xp";
        }

        void RefreshCharacter()
        {
            var c = _game.Character;
            if (!_editingName) _nameField.SetValueWithoutNotify(c.Name);

            if (!c.CreationComplete)
            {
                _charModeLabel.text = "Character creation (point buy): every ability starts at 8 and can be raised to 15. "
                                      + "Scores of 14 and 15 cost 2 points each. Each ability's modifier is (score - 10) / 2, rounded down, "
                                      + "and every +1 modifier gives the combat and idle bonuses listed. Confirm to start your adventure.";
                _charPointsLabel.text = "Points remaining: " + c.CreationPointsRemaining + " / " + CharacterSheet.CreationPointBudget;
                _confirmStatsButton.text = "Confirm character";
                _resetStatsButton.text = "Reset all to 8";
                _confirmStatsButton.SetEnabled(true);
                _resetStatsButton.SetEnabled(true);
            }
            else
            {
                _charModeLabel.text = "Each character level grants " + CharacterSheet.PointsPerLevel
                                      + " ability point (scores go up to " + CharacterSheet.MaxScore + "). Character XP comes from all skill training. "
                                      + "Gear can add ability bonuses on top.";
                _charPointsLabel.text = "Ability points to spend: " + c.AvailablePoints
                                        + (c.PendingTotal > 0 ? "  (" + c.PendingTotal + " pending)" : "");
                _confirmStatsButton.text = "Confirm";
                _resetStatsButton.text = "Undo";
                _confirmStatsButton.SetEnabled(c.PendingTotal > 0);
                _resetStatsButton.SetEnabled(c.PendingTotal > 0);
            }

            RefreshAbilityRows();
            RefreshDerivedStats();
        }

        static string Percent(double fraction)
        {
            double p = Math.Round(fraction * 100);
            return (p >= 0 ? "+" : "") + p + "%";
        }

        void RefreshSkills()
        {
            foreach (var skill in SkillInfo.All) _skillLevelLabels[skill].text = _game.Skills.Level(skill).ToString();

            var s = _selectedSkill;
            _skillTitle.text = SkillInfo.Name(s) + "  -  Level " + _game.Skills.Level(s);
            _skillDescription.text = SkillInfo.Description(s);
            var governing = SkillInfo.GoverningAbility(s);
            _skillSpeedLabel.text = SkillSummary(s, governing);
            bool capeReady = _game.CanClaimSkillcape(s);
            _claimCapeButton.EnableInClassList("hidden", !capeReady);
            _skillXpBar.value = _game.Skills.Progress(s);
            _skillXpBar.title = XpText(_game.Skills.Xp(s));

            int lockedShown = 0;
            foreach (var row in _activityRows)
            {
                var def = row.Def;
                bool levelMet = _game.LevelMet(def);
                // Keep long recipe lists readable: unlocked recipes plus the next three, unless "Show all" is on.
                bool visible = levelMet || _showAllActivities || lockedShown++ < 3;
                row.Root.EnableInClassList("hidden", !visible);
                if (!visible) continue;
                bool active = _game.CurrentActivity == def;

                var req = new StringBuilder();
                req.Append("Level ").Append(def.Level);
                if (def.Tool != ToolType.None) req.Append("  -  needs ").Append(ToolLabel(def.Tool, def.ToolTier)).Append(" or better");
                double perHour = 3600.0 / _game.CycleSeconds(def);
                req.Append("  -  ").Append(def.Xp.ToString("0.#")).Append(" xp, ").Append(_game.CycleSeconds(def).ToString("0.0")).Append("s");
                if (levelMet && def.Outputs.Length > 0)
                {
                    req.Append("  -  ~").Append(Math.Round(perHour * def.Outputs[0].Count).ToString("N0")).Append("/hr, ")
                       .Append(Math.Round(perHour * def.Xp * _game.XpMultiplier).ToString("N0")).Append(" xp/hr");
                }
                row.Req.text = req.ToString();
                row.Recipe.text = RecipeText(def);

                string reason = null;
                if (!active && levelMet) _game.CanRun(def, out reason);
                row.Status.text = levelMet ? (reason ?? "") : "Requires level " + def.Level;

                row.Root.EnableInClassList("activity-row--locked", !levelMet);
                row.Root.EnableInClassList("activity-row--active", active);
                row.Button.text = active ? "Stop" : "Start";
                row.Button.SetEnabled(levelMet);
                row.Button.EnableInClassList("btn-primary", !active && levelMet);
            }
        }

        string SkillSummary(SkillId s, Ability governing)
        {
            var sb = new StringBuilder();
            if (SkillInfo.Category(s) == SkillCategory.Combat)
            {
                int lvl = _game.Skills.Level(s);
                if (s == SkillId.Vitality)
                {
                    sb.Append("Gets 25% of the XP from every fight, whatever your stance. Maximum HP ").Append(_game.MaxHitpoints).Append('.');
                    return sb.ToString();
                }
                sb.Append("Train by fighting on the Combat tab with a stance that trains it. Proficiency +").Append(EmberfallGame.Proficiency(lvl))
                  .Append(". Gear tier unlocks at 1, 10, 20, 35, 50 and 65.");
                if (s == SkillId.Magic)
                {
                    foreach (var spell in _game.Content.Spells.All)
                    {
                        if (spell.Level <= lvl) continue;
                        sb.Append(" Next spell: ").Append(spell.Name).Append(" at level ").Append(spell.Level).Append('.');
                        break;
                    }
                }
                return sb.ToString();
            }
            sb.Append("Governed by ").Append(AbilityInfo.ShortName(governing)).Append(" (")
              .Append(AbilityInfo.FormatModifier(_game.Mod(governing))).Append("). Speed ")
              .Append(Percent(_game.SkillSpeed(s) - 1)).Append('.');

            int level = _game.Skills.Level(s);
            foreach (var a in _game.Content.Activities.ForSkill(s))
            {
                if (a.Level <= level) continue;
                sb.Append("  Next unlock: level ").Append(a.Level).Append(", ").Append(a.Name).Append('.');
                break;
            }

            var current = _game.CurrentActivity;
            if (current != null && current.Skill == s && level < XpTable.MaxLevel)
            {
                double xpPerSecond = current.Xp * _game.XpMultiplier / _game.CycleSeconds(current);
                double remaining = XpTable.XpForLevel(level + 1) - _game.Skills.Xp(s);
                if (xpPerSecond > 0)
                    sb.Append("  Level ").Append(level + 1).Append(" in ~").Append(EmberfallGame.FormatDuration(remaining / xpPerSecond)).Append('.');
            }
            return sb.ToString();
        }

        string ToolLabel(ToolType tool, int tier)
        {
            foreach (var def in _game.Content.Items.All)
                if (def.Tool == tool && def.ToolTier == tier) return def.Name;
            return ToolInfo.Name(tool);
        }

        string RecipeText(ActivityDef def)
        {
            var sb = new StringBuilder();
            for (int i = 0; i < def.Inputs.Length; i++)
            {
                if (i > 0) sb.Append(" + ");
                var input = def.Inputs[i];
                int have = _game.AvailableInput(input.ItemId);
                sb.Append(input.Count).Append(" ").Append(ItemName(input.ItemId)).Append(" (").Append(have).Append(")");
            }
            sb.Append(def.Inputs.Length > 0 ? "  ->  " : "Gives  ");
            for (int i = 0; i < def.Outputs.Length; i++)
            {
                if (i > 0) sb.Append(", ");
                sb.Append(def.Outputs[i].Count).Append(" ").Append(ItemName(def.Outputs[i].ItemId));
            }
            return sb.ToString();
        }

        string ItemName(string id)
        {
            var def = _game.Content.Items.Get(id);
            return def != null ? def.Name : id;
        }

        void RefreshBank()
        {
            var bank = _game.Bank;
            _bankCountLabel.text = bank.UsedSlots + " / " + bank.Capacity + " slots";
            while (_bankSlots.Count < bank.UsedSlots + 1)
            {
                var view = CreateSlot(new SlotRef(SlotArea.Bank, _bankSlots.Count), null);
                _bankSlots.Add(view);
                _bankGrid.Add(view.Root);
            }
            for (int i = 0; i < _bankSlots.Count; i++)
            {
                var view = _bankSlots[i];
                // Show one empty slot after the last item as a drop target.
                view.Root.EnableInClassList("hidden", i > bank.UsedSlots);
                SetSlot(view, i < bank.UsedSlots ? bank.Get(i) : ItemStack.Empty);
            }
            RefreshWithdrawButtons();
            RefreshBankHint();
        }

        void RefreshWithdrawButtons()
        {
            foreach (var kv in _withdrawButtons) kv.Value.EnableInClassList("btn-selected", kv.Key == _withdrawAmount);
        }

        void RefreshBankHint()
        {
            _sellModeButton.EnableInClassList("btn-selected", _sellMode);
            _sellModeButton.text = _sellMode ? "Selling" : "Sell mode";
            _bankHint.text = _sellMode
                ? "Sell mode: click an item to sell the amount selected above. Hover to see its price."
                : "Click to withdraw. Drag to rearrange, or onto your backpack or equipment.";
        }

        void RefreshBackpack()
        {
            for (int i = 0; i < _backpackSlots.Length; i++) SetSlot(_backpackSlots[i], _game.Backpack.Get(i));
        }

        void SetSlot(SlotView view, ItemStack stack)
        {
            if (view.TierClass != null)
            {
                view.Root.RemoveFromClassList(view.TierClass);
                view.TierClass = null;
            }
            var def = stack.IsEmpty ? null : _game.Content.Items.Get(stack.itemId);
            view.Root.EnableInClassList("slot--empty", def == null);
            view.Qty.EnableInClassList("slot-qty--k", stack.count >= 100000 && stack.count < 10000000);
            view.Qty.EnableInClassList("slot-qty--m", stack.count >= 10000000);
            if (def == null)
            {
                view.Icon.text = "";
                view.Qty.text = "";
                return;
            }
            view.Icon.text = def.Icon;
            view.Qty.text = stack.count > 1 || def.Stackable ? FormatCount(stack.count) : "";
            view.TierClass = "tier-" + Math.Min(def.Tier, 7);
            view.Root.AddToClassList(view.TierClass);
        }

        static string FormatCount(int n)
        {
            if (n >= 10000000) return (n / 1000000) + "M";
            if (n >= 100000) return (n / 1000) + "K";
            return n.ToString();
        }

        // ================================================================== item info

        ItemStack StackAt(SlotRef slot)
        {
            switch (slot.Area)
            {
                case SlotArea.Backpack:
                    return slot.Index >= 0 && slot.Index < _game.Backpack.Size ? _game.Backpack.Get(slot.Index) : ItemStack.Empty;
                case SlotArea.Bank:
                    return slot.Index >= 0 && slot.Index < _game.Bank.UsedSlots ? _game.Bank.Get(slot.Index) : ItemStack.Empty;
                case SlotArea.Equipment:
                    return slot.Index > 0 && slot.Index < EquipSlots.ArraySize ? _game.Equipment.GetStack((EquipSlot)slot.Index) : ItemStack.Empty;
                case SlotArea.Toolbelt:
                    var tool = _game.Toolbelt.Get((ToolType)slot.Index);
                    return tool != null ? new ItemStack(tool, 1) : ItemStack.Empty;
                default:
                    return ItemStack.Empty;
            }
        }

        public bool IsEmpty(SlotRef slot) => StackAt(slot).IsEmpty;

        void ShowInfo(SlotRef slot)
        {
            _hovered = slot;
            var stack = StackAt(slot);
            var def = stack.IsEmpty ? null : _game.Content.Items.Get(stack.itemId);
            if (def == null)
            {
                _itemInfoTitle.text = "Item details";
                _itemInfoBody.text = "Hover an item to inspect it. Right-click for options.\n"
                                     + "Click a backpack item to wear it (or deposit it while the bank is open). "
                                     + "Drag items between the backpack, bank, worn equipment and toolbelt.";
                return;
            }

            _itemInfoTitle.text = def.Name + (stack.count > 1 ? "  x" + stack.count.ToString("N0") : "");
            var sb = new StringBuilder();
            sb.Append(def.Type);
            if (def.Tier > 0) sb.Append("  -  tier ").Append(def.Tier);
            if (def.IsEquippable) sb.Append("  -  ").Append(EquipSlots.Label(def.Slot)).Append(" slot");
            if (def.TwoHanded) sb.Append(", two-handed");
            if (def.Weight != ArmourWeight.None) sb.Append("  -  ").Append(WeightName(def.Weight));
            sb.Append('\n');
            if (def.DiceCount > 0) sb.Append("Damage ").Append(Dice.Text(def.DiceCount, def.DiceSides)).Append(", ").Append(def.AttackSeconds.ToString("0.0")).Append("s per attack\n");
            if (def.Attack > 0) sb.Append(def.Style == CombatStyle.Magic ? "Spell" : def.Ranged ? "Archery" : "Melee").Append(" power +").Append(def.Attack).Append('\n');
            if (def.Defense > 0) sb.Append("Defense +").Append(def.Defense).Append('\n');
            foreach (var ability in AbilityInfo.All)
            {
                int bonus = def.Bonus(ability);
                if (bonus != 0) sb.Append(AbilityInfo.ShortName(ability)).Append(' ').Append(AbilityInfo.FormatModifier(bonus)).Append('\n');
            }
            if (def.Tool != ToolType.None) sb.Append("Tool: ").Append(ToolInfo.Name(def.Tool)).Append(", tier ").Append(def.ToolTier).Append(" (can go on your toolbelt)\n");
            if (def.Heals > 0) sb.Append("Heals ").Append(def.Heals).Append('\n');
            if (def.RequiredCharacterLevel > 1) sb.Append("Requires character level ").Append(def.RequiredCharacterLevel).Append('\n');
            if (def.HasSkillRequirement)
            {
                sb.Append("Requires ").Append(SkillInfo.Name(def.RequiredSkill)).Append(' ').Append(def.RequiredSkillLevel);
                if (def.RequiredDefenseLevel > 1) sb.Append(" and Defense ").Append(def.RequiredDefenseLevel);
                sb.Append('\n');
            }
            string reason;
            if ((def.IsEquippable || def.Tool != ToolType.None) && !_game.MeetsRequirements(def, out reason)) sb.Append("(You don't meet the requirements yet.)\n");
            if (def.Weight == ArmourWeight.Heavy) sb.Append("Heavy: no DEX bonus to AC, -1 to spell attacks and save DC.\n");
            else if (def.Weight == ArmourWeight.Medium) sb.Append("Medium: DEX bonus to AC capped at +2.\n");
            sb.Append("Sells for ").Append(_game.SellPrice(def)).Append(" gold each.\n");
            sb.Append(def.Description);
            _itemInfoBody.text = sb.ToString();
        }

        // ================================================================== interaction

        public void HandleClick(SlotRef slot)
        {
            switch (slot.Area)
            {
                case SlotArea.Backpack:
                {
                    if (_tab == Tab.Bank)
                    {
                        _game.Deposit(slot.Index);
                        break;
                    }
                    var def = _game.Content.Items.Get(StackAt(slot).itemId);
                    if (def != null && def.IsEquippable) _game.Equip(slot.Index);
                    else ShowInfo(slot);
                    break;
                }
                case SlotArea.Bank:
                    if (_sellMode) _game.Sell(slot.Index, _withdrawAmount);
                    else _game.Withdraw(slot.Index, _withdrawAmount);
                    break;
                case SlotArea.Equipment:
                    _game.Unequip((EquipSlot)slot.Index, _tab == Tab.Bank);
                    break;
                case SlotArea.Toolbelt:
                    _game.TakeFromToolbelt((ToolType)slot.Index, _tab == Tab.Bank);
                    break;
            }
        }

        public void HandleDrop(SlotRef source, Vector2 panelPosition)
        {
            var target = SlotUnder(panelPosition);
            switch (source.Area)
            {
                case SlotArea.Backpack:
                    if (target.Area == SlotArea.Backpack && target.Index >= 0) _game.SwapBackpack(source.Index, target.Index);
                    else if (target.Area == SlotArea.Bank) _game.Deposit(source.Index);
                    else if (target.Area == SlotArea.Equipment) EquipTo(source, (EquipSlot)target.Index);
                    else if (target.Area == SlotArea.Toolbelt) _game.AddToToolbelt(source.Index);
                    break;

                case SlotArea.Bank:
                    if (target.Area == SlotArea.Bank) _game.MoveBank(source.Index, target.Index);
                    else if (target.Area == SlotArea.Backpack) _game.Withdraw(source.Index, _withdrawAmount);
                    else if (target.Area == SlotArea.Equipment) EquipTo(source, (EquipSlot)target.Index);
                    else if (target.Area == SlotArea.Toolbelt) _game.AddToToolbeltFromBank(source.Index);
                    break;

                case SlotArea.Equipment:
                    if (target.Area == SlotArea.Backpack) _game.Unequip((EquipSlot)source.Index, false);
                    else if (target.Area == SlotArea.Bank) _game.Unequip((EquipSlot)source.Index, true);
                    else if (target.Area == SlotArea.Toolbelt) _game.AddToToolbeltFromEquipment((EquipSlot)source.Index);
                    break;

                case SlotArea.Toolbelt:
                    if (target.Area == SlotArea.Backpack) _game.TakeFromToolbelt((ToolType)source.Index, false);
                    else if (target.Area == SlotArea.Bank) _game.TakeFromToolbelt((ToolType)source.Index, true);
                    break;
            }
        }

        void EquipTo(SlotRef source, EquipSlot slot)
        {
            var def = _game.Content.Items.Get(StackAt(source).itemId);
            if (def == null) return;
            if (slot == EquipSlot.OffHand && def.TwoHanded) slot = EquipSlot.MainHand;
            if (def.Slot != slot)
            {
                Log(def.IsEquippable
                    ? def.Name + " goes in the " + EquipSlots.Label(def.Slot).ToLowerInvariant() + " slot."
                    : "You can't wear that.");
                return;
            }
            if (source.Area == SlotArea.Backpack) _game.Equip(source.Index);
            else _game.EquipFromBank(source.Index);
        }

        SlotRef SlotUnder(Vector2 panelPosition)
        {
            var picked = _root.panel?.Pick(panelPosition);
            for (var e = picked; e != null; e = e.parent)
            {
                if (e.userData is SlotRef slot) return slot;
                if (e == _bankPanel) return new SlotRef(SlotArea.Bank, -1);
                if (e == _backpackGrid) return new SlotRef(SlotArea.Backpack, -1);
            }
            return SlotRef.None;
        }

        public VisualElement CreateDragGhost(SlotRef slot)
        {
            var stack = StackAt(slot);
            var def = _game.Content.Items.Get(stack.itemId);
            var ghost = new VisualElement();
            ghost.AddToClassList("drag-ghost");
            ghost.AddToClassList("tier-" + Math.Min(def != null ? def.Tier : 0, 7));
            ghost.pickingMode = PickingMode.Ignore;
            ghost.usageHints = UsageHints.DynamicTransform;
            var icon = new Label(def != null ? def.Icon : "?");
            icon.AddToClassList("slot-icon");
            icon.pickingMode = PickingMode.Ignore;
            ghost.Add(icon);
            _root.Add(ghost);
            return ghost;
        }

        public void MoveDragGhost(VisualElement ghost, Vector2 panelPosition)
        {
            Vector2 local = _root.WorldToLocal(panelPosition);
            ghost.style.translate = new StyleTranslate(new Translate(
                new Length(local.x - 24f, LengthUnit.Pixel),
                new Length(local.y - 24f, LengthUnit.Pixel)));
        }

        // ================================================================== log

        public void Log(string message)
        {
            if (string.IsNullOrEmpty(message) || _log == null) return;
            if (_log.contentContainer.childCount > 0) _log.contentContainer[0].RemoveFromClassList("log-line--new");
            var line = new Label(DateTime.Now.ToString("HH:mm:ss") + "  " + message);
            line.AddToClassList("log-line");
            line.AddToClassList("log-line--new");
            _log.Insert(0, line);
            while (_log.contentContainer.childCount > MaxLogLines)
                _log.contentContainer.RemoveAt(_log.contentContainer.childCount - 1);
        }
    
        static string WeightName(ArmourWeight w)
        {
            switch (w)
            {
                case ArmourWeight.Light: return "light armour";
                case ArmourWeight.Medium: return "medium armour";
                case ArmourWeight.Heavy: return "heavy armour";
                default: return "";
            }
        }
    }
}
