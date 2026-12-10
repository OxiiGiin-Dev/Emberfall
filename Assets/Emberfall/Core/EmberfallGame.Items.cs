using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>Backpack, bank, worn equipment and toolbelt actions.</summary>
    public sealed partial class EmberfallGame
    {
        // ------------------------------------------------------------------ equipping

        /// <summary>Worn slots that must be emptied for <paramref name="def"/> to go on.</summary>
        List<EquipSlot> SlotsToClear(ItemDef def)
        {
            var list = new List<EquipSlot>();
            var current = Equipment.GetStack(def.Slot);
            bool merge = def.Stackable && !current.IsEmpty && current.itemId == def.Id;
            if (!current.IsEmpty && !merge) list.Add(def.Slot);
            if (def.TwoHanded && !Equipment.IsEmpty(EquipSlot.OffHand)) list.Add(EquipSlot.OffHand);
            if (def.Slot == EquipSlot.OffHand)
            {
                var main = Equipment.GetDef(EquipSlot.MainHand);
                if (main != null && main.TwoHanded) list.Add(EquipSlot.MainHand);
            }
            return list;
        }

        bool BackpackCanTake(List<ItemStack> stacks, int extraFreeSlots)
        {
            int needed = 0;
            foreach (var s in stacks)
            {
                var d = Def(s.itemId);
                if (d != null && d.Stackable && Backpack.Count(s.itemId) > 0) continue;
                needed++;
            }
            return needed <= Backpack.FreeSlots + extraFreeSlots;
        }

        bool CanWear(ItemDef def)
        {
            if (def == null || !def.IsEquippable)
            {
                Say("You can't wear that.");
                return false;
            }
            string reason;
            if (!MeetsRequirements(def, out reason))
            {
                Say(reason);
                return false;
            }
            return true;
        }

        void PutOn(ItemDef def, int count)
        {
            var current = Equipment.GetStack(def.Slot);
            if (def.Stackable && !current.IsEmpty && current.itemId == def.Id) count += current.count;
            Equipment.Set(def.Slot, new ItemStack(def.Id, def.Stackable ? count : 1));
        }

        /// <summary>
        /// Wears the backpack item. Whatever it replaces goes back into the backpack (into the same slot
        /// where possible). Two-handed weapons also take off the off-hand item, and vice versa.
        /// Ammo equips as a whole stack.
        /// </summary>
        public bool Equip(int backpackIndex)
        {
            var stack = Backpack.Get(backpackIndex);
            if (stack.IsEmpty) return false;
            var def = Def(stack.itemId);
            if (!CanWear(def)) return false;

            var clear = SlotsToClear(def);
            var displaced = new List<ItemStack>();
            foreach (var slot in clear) displaced.Add(Equipment.GetStack(slot));
            if (!BackpackCanTake(displaced, 1))
            {
                Say("You need more free backpack space to swap that.");
                return false;
            }

            Backpack.TakeAt(backpackIndex);
            foreach (var slot in clear) Equipment.Take(slot);
            PutOn(def, def.Stackable ? stack.count : 1);

            bool usedFreedSlot = false;
            foreach (var s in displaced)
            {
                var d = Def(s.itemId);
                bool merges = d != null && d.Stackable && Backpack.Count(s.itemId) > 0;
                if (!usedFreedSlot && !merges && Backpack.Get(backpackIndex).IsEmpty)
                {
                    Backpack.Set(backpackIndex, s);
                    usedFreedSlot = true;
                }
                else
                {
                    Backpack.Add(s.itemId, s.count);
                }
            }
            if (def.TwoHanded && clear.Contains(EquipSlot.OffHand)) Say("Two-handed: your off-hand item went to your backpack.");
            Touch();
            return true;
        }

        public bool EquipFromBank(int bankIndex)
        {
            if (bankIndex < 0 || bankIndex >= Bank.UsedSlots) return false;
            var stack = Bank.Get(bankIndex);
            var def = Def(stack.itemId);
            if (!CanWear(def)) return false;

            var clear = SlotsToClear(def);
            foreach (var slot in clear)
            {
                if (!Bank.CanAdd(Equipment.Get(slot)))
                {
                    Say("Your bank is full.");
                    return false;
                }
            }
            int count = def.Stackable ? stack.count : 1;
            Bank.Remove(def.Id, count);
            foreach (var slot in clear)
            {
                var s = Equipment.Take(slot);
                Bank.Add(s.itemId, s.count);
            }
            PutOn(def, count);
            Touch();
            return true;
        }

        public bool Unequip(EquipSlot slot, bool toBank)
        {
            var s = Equipment.GetStack(slot);
            if (s.IsEmpty) return false;
            if (toBank)
            {
                if (!Bank.Add(s.itemId, s.count))
                {
                    Say("Your bank is full.");
                    return false;
                }
            }
            else
            {
                var d = Def(s.itemId);
                bool fits = d != null && d.Stackable ? Backpack.SpaceFor(s.itemId) > 0 : Backpack.FreeSlots > 0;
                if (!fits)
                {
                    Say("Your backpack is full.");
                    return false;
                }
                Backpack.Add(s.itemId, s.count);
            }
            Equipment.Take(slot);
            Touch();
            return true;
        }

        // ------------------------------------------------------------------ toolbelt

        public bool AddToToolbelt(int backpackIndex)
        {
            var stack = Backpack.Get(backpackIndex);
            var def = stack.IsEmpty ? null : Def(stack.itemId);
            if (!CanBelt(def)) return false;
            var current = Toolbelt.GetDef(def.Tool);
            Backpack.TakeAt(backpackIndex);
            if (current != null) Backpack.Set(backpackIndex, new ItemStack(current.Id, 1));
            Toolbelt.Set(def.Tool, def.Id);
            Say("You add the " + def.Name.ToLowerInvariant() + " to your toolbelt" + (current != null ? " (the old one went to your backpack)." : "."));
            Touch();
            return true;
        }

        public bool AddToToolbeltFromBank(int bankIndex)
        {
            if (bankIndex < 0 || bankIndex >= Bank.UsedSlots) return false;
            var def = Def(Bank.Get(bankIndex).itemId);
            if (!CanBelt(def)) return false;
            var current = Toolbelt.GetDef(def.Tool);
            Bank.Remove(def.Id, 1);
            if (current != null) Bank.Add(current.Id, 1);
            Toolbelt.Set(def.Tool, def.Id);
            Say("You add the " + def.Name.ToLowerInvariant() + " to your toolbelt.");
            Touch();
            return true;
        }

        public bool AddToToolbeltFromEquipment(EquipSlot slot)
        {
            var def = Equipment.GetDef(slot);
            if (!CanBelt(def)) return false;
            var current = Toolbelt.GetDef(def.Tool);
            Equipment.Take(slot);
            if (current != null) Equipment.Set(slot, new ItemStack(current.Id, 1));
            Toolbelt.Set(def.Tool, def.Id);
            Say("You add the " + def.Name.ToLowerInvariant() + " to your toolbelt.");
            Touch();
            return true;
        }

        bool CanBelt(ItemDef def)
        {
            if (def == null || def.Tool == ToolType.None)
            {
                Say("Only gathering tools go on the toolbelt.");
                return false;
            }
            var current = Toolbelt.GetDef(def.Tool);
            if (current != null && current.ToolTier >= def.ToolTier)
            {
                Say("Your toolbelt already has a " + current.Name.ToLowerInvariant() + ".");
                return false;
            }
            return true;
        }

        public bool TakeFromToolbelt(ToolType type, bool toBank)
        {
            var id = Toolbelt.Get(type);
            if (id == null) return false;
            if (toBank) Bank.Add(id, 1);
            else if (Backpack.Add(id, 1) == 0)
            {
                Say("Your backpack is full.");
                return false;
            }
            Toolbelt.Set(type, null);
            Touch();
            return true;
        }

        // ------------------------------------------------------------------ backpack and bank

        public bool Deposit(int backpackIndex)
        {
            var stack = Backpack.Get(backpackIndex);
            if (stack.IsEmpty) return false;
            // RuneScape-style: depositing one ore deposits every ore of that kind.
            int total = Backpack.Count(stack.itemId);
            if (!Bank.Add(stack.itemId, total))
            {
                Say("Your bank is full.");
                return false;
            }
            Backpack.Remove(stack.itemId, total);
            Touch();
            return true;
        }

        /// <summary>Deposits the whole backpack and empties every storage container.</summary>
        public int DepositAll()
        {
            int moved = 0;
            for (int i = 0; i < Backpack.Size; i++)
            {
                var s = Backpack.Get(i);
                if (s.IsEmpty) continue;
                if (Bank.Add(s.itemId, s.count))
                {
                    Backpack.TakeAt(i);
                    moved++;
                }
            }
            foreach (var c in Containers) moved += EmptyContainerToBank(c);
            if (moved > 0) Touch();
            return moved;
        }

        public int Withdraw(int bankIndex, int amount)
        {
            if (bankIndex < 0 || bankIndex >= Bank.UsedSlots || amount <= 0) return 0;
            var stack = Bank.Get(bankIndex);
            int want = Math.Min(amount, stack.count);
            int added = Backpack.Add(stack.itemId, want);
            if (added == 0)
            {
                Say("Your backpack is full.");
                return 0;
            }
            Bank.Remove(stack.itemId, added);
            Touch();
            return added;
        }

        public void SwapBackpack(int a, int b)
        {
            if (a == b) return;
            Backpack.Swap(a, b);
            Touch();
        }

        public void MoveBank(int from, int to)
        {
            Bank.Move(from, to);
            Touch();
        }

        public void SortBackpack()
        {
            Backpack.Sort();
            Touch();
        }

        public void SortBank()
        {
            Bank.Sort();
            Touch();
        }

        /// <summary>Sells every one of this item in the backpack. Returns gold earned.</summary>
        public int SellFromBackpack(int backpackIndex)
        {
            var stack = Backpack.Get(backpackIndex);
            var def = stack.IsEmpty ? null : Def(stack.itemId);
            if (def == null) return 0;
            int sold = Backpack.Remove(def.Id, Backpack.Count(def.Id));
            int earned = sold * SellPrice(def);
            Gold += earned;
            Say("Sold " + sold.ToString("N0") + " x " + def.Name + " for " + earned.ToString("N0") + " gold.");
            Touch();
            return earned;
        }

        /// <summary>Drops (destroys) the stack in a backpack slot.</summary>
        public bool Drop(int backpackIndex)
        {
            var stack = Backpack.Get(backpackIndex);
            var def = stack.IsEmpty ? null : Def(stack.itemId);
            if (def == null) return false;
            Backpack.TakeAt(backpackIndex);
            Say("You drop the " + def.Name.ToLowerInvariant() + (stack.count > 1 ? " (x" + stack.count.ToString("N0") + ")." : "."));
            Touch();
            return true;
        }

        public void Examine(string itemId)
        {
            var def = Def(itemId);
            if (def != null) Say(def.Name + ": " + def.Description);
        }

        // ------------------------------------------------------------------ mastery cloaks (skillcapes)

        public bool OwnsItem(string itemId)
        {
            if (CountAnywhere(itemId) > 0) return true;
            foreach (var slot in EquipSlots.All) if (Equipment.Get(slot) == itemId) return true;
            return false;
        }

        public bool CanClaimSkillcape(SkillId skill) =>
            Skills.Level(skill) >= XpTable.MaxLevel && !OwnsItem(GameContent.SkillcapeId(skill));

        /// <summary>Reaching 99 in a skill earns its mastery cloak.</summary>
        public bool ClaimSkillcape(SkillId skill)
        {
            if (!CanClaimSkillcape(skill)) return false;
            var id = GameContent.SkillcapeId(skill);
            if (Backpack.Add(id, 1) == 0) Bank.Add(id, 1);
            Say("You claim the " + SkillInfo.Name(skill) + " mastery cloak. Congratulations!");
            Touch();
            return true;
        }
    }
}
