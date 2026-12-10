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
            Talents,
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
        readonly Label[] _statScore = new Label[AbilityInfo.Count];
        readonly Label[] _statGear = new Label[AbilityInfo.Count];
        readonly Label[] _statMod = new Label[AbilityInfo.Count];
        readonly Button[] _statMinus = new Button[AbilityInfo.Count];
        readonly Button[] _statPlus = new Button[AbilityInfo.Count];
        readonly Dictionary<string, Label> _derived = new Dictionary<string, Label>();
        readonly VisualElement _derivedContainer;

        // skills
        readonly Dictionary<SkillId, VisualElement> _skillEntries = new Dictionary<SkillId, VisualElement>();
        readonly Dictionary<SkillId, Label> _skillLevelLabels = new Dictionary<SkillId, Label>();
        readonly Label _skillTitle;
        readonly Label _skillDescription;
        readonly ProgressBar _skillXpBar;
        readonly ScrollView _activityList;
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
        readonly VisualElement _equipmentGrid;
        readonly Dictionary<EquipSlot, SlotView> _equipSlots = new Dictionary<EquipSlot, SlotView>();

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

            _stopButton.clicked += () => _game.StopActivity("You stop what you're doing.");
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
            BindTab(Tab.Talents, "tabTalents", "talentsPanel");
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
            BuildStatRows(root.Q<VisualElement>("statRows"));
            _derivedContainer = root.Q<VisualElement>("derivedStats");

            // skills
            _skillTitle = root.Q<Label>("skillTitle");
            _skillDescription = root.Q<Label>("skillDescription");
            _skillXpBar = root.Q<ProgressBar>("skillXpBar");
            InitBar(_skillXpBar);
            _activityList = root.Q<ScrollView>("activityList");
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
            _equipmentGrid = root.Q<VisualElement>("equipmentGrid");
            BuildEquipment();

            _itemInfoTitle = root.Q<Label>("itemInfoTitle");
            _itemInfoBody = root.Q<Label>("itemInfoBody");
            _log = root.Q<ScrollView>("log");

            _game.Message += Log;
            BuildProgressionPanels();

            SelectSkill(_selectedSkill);
            ShowTab(_tab);
            ShowInfo(SlotRef.None);
            Refresh();
        }

        public void Dispose()
        {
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

        void BuildStatRows(VisualElement container)
        {
            foreach (var ability in AbilityInfo.All)
            {
                int i = (int)ability;
                var row = new VisualElement();
                row.AddToClassList("stat-row");

                var name = new Label(AbilityInfo.ShortName(ability) + "  " + ability);
                name.AddToClassList("stat-name");
                _statScore[i] = new Label();
                _statScore[i].AddToClassList("stat-score");
                _statGear[i] = new Label();
                _statGear[i].AddToClassList("stat-gear");
                _statMod[i] = new Label();
                _statMod[i].AddToClassList("stat-mod");
                var effect = new Label(AbilityInfo.Effect(ability));
                effect.AddToClassList("stat-effect");

                var a = ability;
                _statMinus[i] = new Button(() => _game.DecreaseAbility(a)) { text = "-" };
                _statMinus[i].AddToClassList("btn");
                _statMinus[i].AddToClassList("stat-btn");
                _statPlus[i] = new Button(() => _game.IncreaseAbility(a)) { text = "+" };
                _statPlus[i].AddToClassList("btn");
                _statPlus[i].AddToClassList("stat-btn");

                row.Add(name);
                row.Add(_statScore[i]);
                row.Add(_statGear[i]);
                row.Add(_statMod[i]);
                row.Add(effect);
                row.Add(_statMinus[i]);
                row.Add(_statPlus[i]);
                container.Add(row);
            }
        }

        Label DerivedRow(string key)
        {
            Label value;
            if (_derived.TryGetValue(key, out value)) return value;
            var row = new VisualElement();
            row.AddToClassList("derived-row");
            var label = new Label(key);
            label.AddToClassList("derived-label");
            value = new Label();
            value.AddToClassList("derived-value");
            row.Add(label);
            row.Add(value);
            _derivedContainer.Add(row);
            _derived[key] = value;
            return value;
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

        void BuildEquipment()
        {
            // RuneScape-style worn equipment layout.
            var layout = new[]
            {
                new[] { EquipSlot.None, EquipSlot.Head, EquipSlot.None },
                new[] { EquipSlot.None, EquipSlot.Neck, EquipSlot.None },
                new[] { EquipSlot.MainHand, EquipSlot.Body, EquipSlot.OffHand },
                new[] { EquipSlot.None, EquipSlot.Legs, EquipSlot.None },
                new[] { EquipSlot.Hands, EquipSlot.Feet, EquipSlot.Ring },
            };
            foreach (var rowSlots in layout)
            {
                var row = new VisualElement();
                row.AddToClassList("equip-row");
                foreach (var slot in rowSlots)
                {
                    if (slot == EquipSlot.None)
                    {
                        var spacer = new VisualElement();
                        spacer.AddToClassList("slot-spacer");
                        row.Add(spacer);
                        continue;
                    }
                    var view = CreateSlot(new SlotRef(SlotArea.Equipment, (int)slot), EquipSlots.Label(slot));
                    _equipSlots[slot] = view;
                    row.Add(view.Root);
                }
                _equipmentGrid.Add(row);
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
            _backpackTitle.text = tab == Tab.Bank ? "Backpack  (click to deposit)" : "Backpack";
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
            RefreshProgression();
            ShowInfo(_hovered);
        }

        void RefreshActivityBar()
        {
            RefreshProgressionPerFrame();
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
                                      + "Higher scores cost more points. Confirm to start your adventure.";
                _charPointsLabel.text = "Points remaining: " + c.CreationPointsRemaining + " / " + CharacterSheet.CreationPointBudget;
                _confirmStatsButton.text = "Confirm character";
                _resetStatsButton.text = "Reset all to 8";
                _confirmStatsButton.SetEnabled(true);
                _resetStatsButton.SetEnabled(true);
            }
            else
            {
                _charModeLabel.text = "Each character level grants " + CharacterSheet.PointsPerLevel
                                      + " ability point. Character XP comes from all skill training.";
                _charPointsLabel.text = "Ability points to spend: " + c.AvailablePoints
                                        + (c.PendingTotal > 0 ? "  (" + c.PendingTotal + " pending)" : "");
                _confirmStatsButton.text = "Confirm";
                _resetStatsButton.text = "Undo";
                _confirmStatsButton.SetEnabled(c.PendingTotal > 0);
                _resetStatsButton.SetEnabled(c.PendingTotal > 0);
            }

            foreach (var ability in AbilityInfo.All)
            {
                int i = (int)ability;
                int pending = c.PendingPoints(ability);
                int gear = _game.EquipmentBonus(ability);
                int total = c.DisplayScore(ability) + gear;
                _statScore[i].text = c.DisplayScore(ability) + (pending > 0 ? "  (+" + pending + ")" : "");
                _statGear[i].text = gear != 0 ? AbilityInfo.FormatModifier(gear) : "";
                _statMod[i].text = AbilityInfo.FormatModifier(AbilityInfo.Modifier(total));
                _statMinus[i].SetEnabled(c.CanDecrease(ability));
                _statPlus[i].SetEnabled(c.CanIncrease(ability));
            }

            DerivedRow("Character level").text = c.Level + "   (" + XpText(c.Xp) + ")";
            DerivedRow("Hit points").text = _game.MaxHitpoints.ToString();
            DerivedRow("Attack rating").text = _game.AttackRating.ToString();
            DerivedRow("Defense rating").text = _game.DefenseRating.ToString();
            DerivedRow("Gathering speed").text = Percent(_game.GatheringSpeed - 1);
            DerivedRow("Production speed").text = Percent(_game.ProductionSpeed - 1);
            DerivedRow("Skill XP bonus").text = Percent(_game.XpMultiplier - 1);
            DerivedRow("Bonus yield chance").text = Math.Round(_game.BonusYieldChance * 100) + "%";
            DerivedRow("Total skill level").text = _game.Skills.TotalLevel.ToString();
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
            _skillXpBar.value = _game.Skills.Progress(s);
            _skillXpBar.title = XpText(_game.Skills.Xp(s));

            foreach (var row in _activityRows)
            {
                var def = row.Def;
                bool levelMet = _game.LevelMet(def);
                bool active = _game.CurrentActivity == def;

                var req = new StringBuilder();
                req.Append("Level ").Append(def.Level);
                if (def.Tool != ToolType.None) req.Append("  -  needs ").Append(ToolLabel(def.Tool, def.ToolTier)).Append(" or better");
                req.Append("  -  ").Append(def.Xp.ToString("0.#")).Append(" xp, ").Append(_game.CycleSeconds(def).ToString("0.0")).Append("s");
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

        void RefreshEquipment()
        {
            foreach (var kv in _equipSlots)
            {
                var id = _game.Equipment.Get(kv.Key);
                SetSlot(kv.Value, id != null ? new ItemStack(id, 1) : ItemStack.Empty);
            }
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
            if (def == null)
            {
                view.Icon.text = "";
                view.Qty.text = "";
                return;
            }
            view.Icon.text = def.Icon;
            view.Qty.text = stack.count > 1 || def.Stackable ? FormatCount(stack.count) : "";
            view.TierClass = "tier-" + Math.Min(def.Tier, 5);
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
                    var id = _game.Equipment.Get((EquipSlot)slot.Index);
                    return id != null ? new ItemStack(id, 1) : ItemStack.Empty;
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
                _itemInfoBody.text = "Hover an item to inspect it.\nClick backpack items to equip (or deposit while the bank is open). Drag items between backpack, bank and equipment.";
                return;
            }

            _itemInfoTitle.text = def.Name + (stack.count > 1 ? "  x" + stack.count.ToString("N0") : "");
            var sb = new StringBuilder();
            sb.Append(def.Type);
            if (def.Tier > 0) sb.Append("  -  tier ").Append(def.Tier);
            if (def.IsEquippable) sb.Append("  -  ").Append(EquipSlots.Label(def.Slot)).Append(" slot");
            sb.Append('\n');
            if (def.Attack > 0) sb.Append("Attack +").Append(def.Attack).Append('\n');
            if (def.Defense > 0) sb.Append("Defense +").Append(def.Defense).Append('\n');
            foreach (var ability in AbilityInfo.All)
            {
                int bonus = def.Bonus(ability);
                if (bonus != 0) sb.Append(AbilityInfo.ShortName(ability)).Append(' ').Append(AbilityInfo.FormatModifier(bonus)).Append('\n');
            }
            if (def.Tool != ToolType.None) sb.Append("Tool: ").Append(ToolInfo.Name(def.Tool)).Append(", tier ").Append(def.ToolTier).Append('\n');
            if (def.Heals > 0) sb.Append("Heals ").Append(def.Heals).Append('\n');
            if (def.RequiredCharacterLevel > 1) sb.Append("Requires character level ").Append(def.RequiredCharacterLevel).Append('\n');
            if (def.HasSkillRequirement) sb.Append("Requires ").Append(SkillInfo.Name(def.RequiredSkill)).Append(' ').Append(def.RequiredSkillLevel).Append('\n');
            string reason;
            if ((def.IsEquippable || def.Tool != ToolType.None) && !_game.MeetsRequirements(def, out reason)) sb.Append("(You don't meet the requirements yet.)\n");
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
                    break;

                case SlotArea.Bank:
                    if (target.Area == SlotArea.Bank) _game.MoveBank(source.Index, target.Index);
                    else if (target.Area == SlotArea.Backpack) _game.Withdraw(source.Index, _withdrawAmount);
                    else if (target.Area == SlotArea.Equipment) EquipTo(source, (EquipSlot)target.Index);
                    break;

                case SlotArea.Equipment:
                    if (target.Area == SlotArea.Backpack) _game.Unequip((EquipSlot)source.Index, false);
                    else if (target.Area == SlotArea.Bank) _game.Unequip((EquipSlot)source.Index, true);
                    break;
            }
        }

        void EquipTo(SlotRef source, EquipSlot slot)
        {
            var def = _game.Content.Items.Get(StackAt(source).itemId);
            if (def == null) return;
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
            ghost.AddToClassList("tier-" + Math.Min(def != null ? def.Tier : 0, 5));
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
    }
}
