using System;
using System.Collections.Generic;
using System.Text;
using Emberfall.Core;
using UnityEngine;
using UnityEngine.UIElements;

namespace Emberfall.UI
{
    /// <summary>Character sheet, worn equipment, toolbelt and the item right-click menu.</summary>
    public sealed partial class GameUI
    {
        readonly Label[] _statScore = new Label[AbilityInfo.Count];
        readonly Label[] _statGear = new Label[AbilityInfo.Count];
        readonly Label[] _statMod = new Label[AbilityInfo.Count];
        readonly Button[] _statMinus = new Button[AbilityInfo.Count];
        readonly Button[] _statPlus = new Button[AbilityInfo.Count];
        readonly Dictionary<string, Label> _combatStats = new Dictionary<string, Label>();
        readonly Dictionary<string, Label> _idleStats = new Dictionary<string, Label>();
        VisualElement _combatStatsContainer;
        VisualElement _idleStatsContainer;

        VisualElement _equipmentGrid;
        readonly Dictionary<EquipSlot, SlotView> _equipSlots = new Dictionary<EquipSlot, SlotView>();
        readonly Dictionary<ToolType, SlotView> _toolSlots = new Dictionary<ToolType, SlotView>();
        Label _gearSummary;
        Label _backpackCount;
        VisualElement _menuLayer;

        // ================================================================== character sheet

        void BuildCharacterPanel()
        {
            _combatStatsContainer = _root.Q<VisualElement>("combatStats");
            _idleStatsContainer = _root.Q<VisualElement>("idleStats");
            var container = _root.Q<VisualElement>("statRows");

            foreach (var ability in AbilityInfo.All)
            {
                int i = (int)ability;
                var row = new VisualElement();
                row.AddToClassList("stat-row");

                var name = new VisualElement();
                name.AddToClassList("stat-name");
                name.Add(MakeLabel("stat-short", AbilityInfo.ShortName(ability)));
                name.Add(MakeLabel("stat-full", ability.ToString()));

                _statScore[i] = MakeLabel("stat-score");
                _statGear[i] = MakeLabel("stat-gear");
                _statMod[i] = MakeLabel("stat-mod");

                var effects = new VisualElement();
                effects.AddToClassList("stat-effects");
                effects.Add(MakeLabel("stat-effect-line", "Combat: " + AbilityInfo.CombatEffect(ability)));
                effects.Add(MakeLabel("stat-effect-line", "Idle: " + AbilityInfo.IdleEffect(ability)));

                var a = ability;
                _statMinus[i] = MakeButton("-", () => _game.DecreaseAbility(a), "stat-btn");
                _statPlus[i] = MakeButton("+", () => _game.IncreaseAbility(a), "stat-btn");

                row.Add(name);
                row.Add(_statScore[i]);
                row.Add(_statGear[i]);
                row.Add(_statMod[i]);
                row.Add(effects);
                row.Add(_statMinus[i]);
                row.Add(_statPlus[i]);
                container.Add(row);
            }
        }

        static Label StatLine(VisualElement container, Dictionary<string, Label> map, string key)
        {
            Label value;
            if (map.TryGetValue(key, out value)) return value;
            var row = new VisualElement();
            row.AddToClassList("derived-row");
            row.Add(MakeLabel("derived-label", key));
            value = MakeLabel("derived-value");
            row.Add(value);
            container.Add(row);
            map[key] = value;
            return value;
        }

        Label Combat(string key) => StatLine(_combatStatsContainer, _combatStats, key);
        Label Idle(string key) => StatLine(_idleStatsContainer, _idleStats, key);

        void RefreshAbilityRows()
        {
            var c = _game.Character;
            foreach (var ability in AbilityInfo.All)
            {
                int i = (int)ability;
                int pending = c.PendingPoints(ability);
                int gear = _game.EquipmentBonus(ability) + _game.PassiveInt((PassiveStat)i);
                int total = c.DisplayScore(ability) + gear;
                _statScore[i].text = c.DisplayScore(ability) + (pending > 0 ? " (+" + pending + ")" : "");
                _statGear[i].text = gear != 0 ? AbilityInfo.FormatModifier(gear) : "";
                _statMod[i].text = AbilityInfo.FormatModifier(AbilityInfo.Modifier(total));
                _statMinus[i].SetEnabled(c.CanDecrease(ability));
                _statPlus[i].SetEnabled(c.CanIncrease(ability));
            }
        }

        void RefreshDerivedStats()
        {
            var g = _game;
            Combat("Combat level").text = g.CombatLevel + "  (" + CombatStyles.Name(g.Style) + ")";
            Combat("Hit points").text = g.MaxHitpoints.ToString();
            Combat("Armor Class").text = g.ArmorClass.ToString();
            Combat("Armour").text = ArmourLine();
            Combat("Saving throws").text = "STR " + Signed(g.SaveBonus(Ability.Strength)) + ", DEX " + Signed(g.SaveBonus(Ability.Dexterity))
                                           + ", CON " + Signed(g.SaveBonus(Ability.Constitution)) + ", WIS " + Signed(g.SaveBonus(Ability.Wisdom));
            Combat("Melee attack").text = AttackLine(CombatStyle.Melee);
            Combat("Archery attack").text = AttackLine(CombatStyle.Ranged);
            Combat("Spell attack").text = AttackLine(CombatStyle.Magic) + ", DC " + g.SpellSaveDC;
            Combat("Mana").text = g.MaxMana + "  (+" + g.ManaRegen.ToString("0.##") + "/s)";
            Combat("Critical hits").text = (g.CritRange == 1 ? "20" : (21 - g.CritRange) + "-20") + ", x" + g.CritDamage.ToString("0.#");
            Combat("Attack speed").text = Percent(g.AttackSpeed - 1);
            Combat("Dodge").text = Pct(g.Evasion);
            Combat("Damage reduction").text = Pct(g.DamageReduction);

            Idle("Character level").text = g.Character.Level + "  (" + XpText(g.Character.Xp) + ")";
            foreach (var skill in SkillInfo.All)
            {
                Idle(SkillInfo.Name(skill) + " speed").text = Percent(g.SkillSpeed(skill) - 1)
                    + "  (" + AbilityInfo.ShortName(SkillInfo.GoverningAbility(skill)) + ")";
            }
            Idle("Skill XP bonus").text = Percent(g.XpMultiplier - 1);
            Idle("Double yield").text = Pct(g.BonusYieldChance);
            Idle("Save materials").text = Pct(g.ConservationChance);
            Idle("Rare-find chance").text = "1 in " + Math.Round(1.0 / g.RareFindChance).ToString("N0");
            Idle("Offline cap").text = EmberfallGame.FormatDuration(g.OfflineCapSeconds);
            Idle("Sell prices").text = Percent(g.SellMultiplier - 1);
            Idle("Worker wages").text = Percent(g.WageMultiplier - 1);
            Idle("Worker speed").text = Percent(g.WorkerSpeedMultiplier - 1);
            Idle("Total skill level").text = g.Skills.TotalLevel.ToString();
        }

        static string Signed(int v) => (v >= 0 ? "+" : "") + v;

        string ArmourLine()
        {
            switch (_game.HeaviestArmour)
            {
                case ArmourWeight.Heavy:
                    int pieces = _game.HeavyArmourPieces;
                    return pieces > 0 ? "Heavy: no DEX to AC, -" + pieces + " spells" : "Heavy (Graceful Plate)";
                case ArmourWeight.Medium: return "Medium: DEX to AC max +2";
                case ArmourWeight.Light: return "Light: full DEX to AC";
                default: return "None";
            }
        }

        string AttackLine(CombatStyle style)
        {
            int bonus = _game.ToHit(style);
            int dmg = _game.DamageBonus(style);
            return (bonus >= 0 ? "+" : "") + bonus + " to hit, " + (dmg >= 0 ? "+" : "") + dmg + " dmg";
        }

        // ================================================================== worn equipment and toolbelt

        void BuildEquipmentPanel()
        {
            _equipmentGrid = _root.Q<VisualElement>("equipmentGrid");
            var silhouette = new EquipmentSilhouette();
            silhouette.AddToClassList("equip-silhouette");
            _equipmentGrid.Add(silhouette);

            // Paper-doll worn equipment layout.
            var layout = new[]
            {
                new[] { EquipSlot.None, EquipSlot.Head, EquipSlot.None },
                new[] { EquipSlot.Cape, EquipSlot.Neck, EquipSlot.Ammo },
                new[] { EquipSlot.MainHand, EquipSlot.Body, EquipSlot.OffHand },
                new[] { EquipSlot.None, EquipSlot.Legs, EquipSlot.None },
                new[] { EquipSlot.Hands, EquipSlot.Feet, EquipSlot.Ring },
                new[] { EquipSlot.None, EquipSlot.Pocket, EquipSlot.None },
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

            var belt = _root.Q<VisualElement>("toolbeltRow");
            foreach (var type in Toolbelt.Types)
            {
                string label = type == ToolType.FishingGear ? "Fishing" : (type == ToolType.Pickaxe ? "Pickaxe" : "Hatchet");
                var view = CreateSlot(new SlotRef(SlotArea.Toolbelt, (int)type), label);
                _toolSlots[type] = view;
                belt.Add(view.Root);
            }

            _gearSummary = _root.Q<Label>("gearSummary");
            _backpackCount = _root.Q<Label>("backpackCount");
        }

        void RefreshEquipment()
        {
            foreach (var kv in _equipSlots) SetSlot(kv.Value, _game.Equipment.GetStack(kv.Key));
            var main = _game.Equipment.GetDef(EquipSlot.MainHand);
            _equipSlots[EquipSlot.OffHand].Root.EnableInClassList("slot--blocked", main != null && main.TwoHanded);

            var sb = new StringBuilder();
            var style = _game.Style;
            var weapon = _game.Weapon;
            sb.Append(CombatStyles.Name(style)).Append("  ·  ").Append(AttackLine(style)).Append('\n');
            if (weapon != null && weapon.DiceCount > 0) sb.Append("Weapon ").Append(Dice.Text(weapon.DiceCount, weapon.DiceSides)).Append("  ·  ");
            sb.Append("AC ").Append(_game.ArmorClass).Append("  ·  HP ").Append(_game.MaxHitpoints);
            var bonuses = new List<string>();
            foreach (var ability in AbilityInfo.All)
            {
                int b = _game.EquipmentBonus(ability);
                if (b != 0) bonuses.Add(AbilityInfo.FormatModifier(b) + " " + AbilityInfo.ShortName(ability));
            }
            if (bonuses.Count > 0) sb.Append("\nGear: ").Append(string.Join(", ", bonuses));
            _gearSummary.text = sb.ToString();

            int used = _game.Backpack.Size - _game.Backpack.FreeSlots;
            _backpackCount.text = used + " / " + _game.Backpack.Size;
        }

        void RefreshToolbelt()
        {
            foreach (var kv in _toolSlots)
            {
                var id = _game.Toolbelt.Get(kv.Key);
                SetSlot(kv.Value, id != null ? new ItemStack(id, 1) : ItemStack.Empty);
            }
        }

        // ================================================================== right-click menu

        public void ShowContextMenu(SlotRef slot, Vector2 panelPosition)
        {
            CloseContextMenu();
            var stack = StackAt(slot);
            var def = stack.IsEmpty ? null : _game.Content.Items.Get(stack.itemId);
            if (def == null) return;

            var options = new List<KeyValuePair<string, Action>>();
            Action<string, Action> add = (text, action) => options.Add(new KeyValuePair<string, Action>(text, action));
            string wearVerb = def.Type == ItemType.Weapon || def.Type == ItemType.Tool ? "Wield" : "Wear";
            int index = slot.Index;

            switch (slot.Area)
            {
                case SlotArea.Backpack:
                {
                    int count = _game.Backpack.Count(def.Id);
                    if (def.IsEquippable) add(wearVerb, () => _game.Equip(index));
                    if (def.Tool != ToolType.None) add("Add to toolbelt", () => _game.AddToToolbelt(index));
                    add("Deposit", () => _game.Deposit(index));
                    add("Sell all (" + (count * _game.SellPrice(def)).ToString("N0") + " gold)", () => _game.SellFromBackpack(index));
                    add("Examine", () => _game.Examine(def.Id));
                    add("Drop", () => _game.Drop(index));
                    break;
                }
                case SlotArea.Bank:
                    add("Withdraw 1", () => _game.Withdraw(index, 1));
                    add("Withdraw 10", () => _game.Withdraw(index, 10));
                    add("Withdraw all", () => _game.Withdraw(index, int.MaxValue));
                    if (def.IsEquippable) add(wearVerb, () => _game.EquipFromBank(index));
                    if (def.Tool != ToolType.None) add("Add to toolbelt", () => _game.AddToToolbeltFromBank(index));
                    add("Sell 1 (" + _game.SellPrice(def).ToString("N0") + " gold)", () => _game.Sell(index, 1));
                    add("Sell all (" + (stack.count * _game.SellPrice(def)).ToString("N0") + " gold)", () => _game.Sell(index, int.MaxValue));
                    add("Examine", () => _game.Examine(def.Id));
                    break;
                case SlotArea.Equipment:
                    add("Remove", () => _game.Unequip((EquipSlot)index, false));
                    if (def.Tool != ToolType.None) add("Move to toolbelt", () => _game.AddToToolbeltFromEquipment((EquipSlot)index));
                    add("Remove to bank", () => _game.Unequip((EquipSlot)index, true));
                    add("Examine", () => _game.Examine(def.Id));
                    break;
                case SlotArea.Toolbelt:
                    add("Take out", () => _game.TakeFromToolbelt((ToolType)index, false));
                    add("Send to bank", () => _game.TakeFromToolbelt((ToolType)index, true));
                    add("Examine", () => _game.Examine(def.Id));
                    break;
            }

            _menuLayer = new VisualElement();
            _menuLayer.AddToClassList("menu-layer");
            _menuLayer.RegisterCallback<PointerDownEvent>(e =>
            {
                if (e.target != _menuLayer) return;
                CloseContextMenu();
                e.StopPropagation();
            });

            var menu = new VisualElement();
            menu.AddToClassList("context-menu");
            menu.Add(MakeLabel("context-title", def.Name + (stack.count > 1 ? "  x" + stack.count.ToString("N0") : "")));
            foreach (var option in options)
            {
                var action = option.Value;
                var item = new Button(() =>
                {
                    CloseContextMenu();
                    action();
                }) { text = option.Key };
                item.AddToClassList("context-item");
                menu.Add(item);
            }

            Vector2 local = _root.WorldToLocal(panelPosition);
            menu.style.left = local.x;
            menu.style.top = local.y;
            menu.RegisterCallback<GeometryChangedEvent>(_ => KeepOnScreen(menu));
            _menuLayer.Add(menu);
            _root.Add(_menuLayer);
        }

        void KeepOnScreen(VisualElement menu)
        {
            var bounds = _root.layout;
            float x = menu.layout.x;
            float y = menu.layout.y;
            float maxX = bounds.width - menu.layout.width - 4f;
            float maxY = bounds.height - menu.layout.height - 4f;
            if (x > maxX) menu.style.left = Math.Max(0f, maxX);
            if (y > maxY) menu.style.top = Math.Max(0f, maxY);
        }

        void CloseContextMenu()
        {
            if (_menuLayer == null) return;
            _menuLayer.RemoveFromHierarchy();
            _menuLayer = null;
        }
    }
}
