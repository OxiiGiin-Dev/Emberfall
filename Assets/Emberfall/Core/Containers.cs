using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// The 28-slot backpack. Stackable items share one slot; everything else takes a slot each,
    /// like RuneScape ores and logs.
    /// </summary>
    public sealed class Backpack
    {
        public const int DefaultSize = 28;

        readonly ItemDatabase _db;
        readonly ItemStack[] _slots;

        public Backpack(ItemDatabase db, int size = DefaultSize)
        {
            _db = db;
            _slots = new ItemStack[size];
        }

        public int Size => _slots.Length;

        public ItemStack Get(int index) => _slots[index];

        public void Set(int index, ItemStack stack)
        {
            _slots[index] = stack.IsEmpty ? ItemStack.Empty : stack;
        }

        public void Clear()
        {
            for (int i = 0; i < _slots.Length; i++) _slots[i] = ItemStack.Empty;
        }

        public int FreeSlots
        {
            get
            {
                int free = 0;
                for (int i = 0; i < _slots.Length; i++) if (_slots[i].IsEmpty) free++;
                return free;
            }
        }

        public int Count(string itemId)
        {
            int total = 0;
            for (int i = 0; i < _slots.Length; i++)
                if (!_slots[i].IsEmpty && _slots[i].itemId == itemId) total += _slots[i].count;
            return total;
        }

        int FindStack(string itemId)
        {
            for (int i = 0; i < _slots.Length; i++)
                if (!_slots[i].IsEmpty && _slots[i].itemId == itemId) return i;
            return -1;
        }

        int FindFree()
        {
            for (int i = 0; i < _slots.Length; i++)
                if (_slots[i].IsEmpty) return i;
            return -1;
        }

        /// <summary>How many of this item could be added right now.</summary>
        public int SpaceFor(string itemId)
        {
            var def = _db.Get(itemId);
            if (def == null) return 0;
            if (def.Stackable) return FindStack(itemId) >= 0 || FindFree() >= 0 ? int.MaxValue : 0;
            return FreeSlots;
        }

        /// <summary>Adds up to <paramref name="amount"/> and returns how many were added.</summary>
        public int Add(string itemId, int amount)
        {
            var def = _db.Get(itemId);
            if (def == null || amount <= 0) return 0;

            if (def.Stackable)
            {
                int index = FindStack(itemId);
                if (index < 0) index = FindFree();
                if (index < 0) return 0;
                var s = _slots[index];
                _slots[index] = new ItemStack(itemId, (s.IsEmpty ? 0 : s.count) + amount);
                return amount;
            }

            int added = 0;
            while (added < amount)
            {
                int free = FindFree();
                if (free < 0) break;
                _slots[free] = new ItemStack(itemId, 1);
                added++;
            }
            return added;
        }

        /// <summary>Removes up to <paramref name="amount"/> (from the last slots first) and returns how many were removed.</summary>
        public int Remove(string itemId, int amount)
        {
            int removed = 0;
            for (int i = _slots.Length - 1; i >= 0 && removed < amount; i--)
            {
                if (_slots[i].IsEmpty || _slots[i].itemId != itemId) continue;
                int take = Math.Min(_slots[i].count, amount - removed);
                removed += take;
                int left = _slots[i].count - take;
                _slots[i] = left > 0 ? new ItemStack(itemId, left) : ItemStack.Empty;
            }
            return removed;
        }

        public ItemStack TakeAt(int index)
        {
            var s = _slots[index];
            _slots[index] = ItemStack.Empty;
            return s;
        }

        public void Swap(int a, int b)
        {
            var t = _slots[a];
            _slots[a] = _slots[b];
            _slots[b] = t;
        }

        public ItemStack[] ToArray() => (ItemStack[])_slots.Clone();

        public void Load(ItemStack[] slots)
        {
            Clear();
            if (slots == null) return;
            int n = Math.Min(slots.Length, _slots.Length);
            for (int i = 0; i < n; i++)
                if (!slots[i].IsEmpty && _db.Contains(slots[i].itemId)) _slots[i] = slots[i];
        }
    }

    /// <summary>Bank storage. Every item stacks; each distinct item uses one tab slot.</summary>
    public sealed class Bank
    {
        public const int DefaultCapacity = 400;

        readonly ItemDatabase _db;
        readonly List<ItemStack> _slots = new List<ItemStack>();

        public Bank(ItemDatabase db, int capacity = DefaultCapacity)
        {
            _db = db;
            Capacity = capacity;
        }

        public int Capacity { get; }
        public int UsedSlots => _slots.Count;
        public ItemStack Get(int index) => _slots[index];

        public int IndexOf(string itemId)
        {
            for (int i = 0; i < _slots.Count; i++)
                if (_slots[i].itemId == itemId) return i;
            return -1;
        }

        public int Count(string itemId)
        {
            int i = IndexOf(itemId);
            return i < 0 ? 0 : _slots[i].count;
        }

        public bool CanAdd(string itemId) => IndexOf(itemId) >= 0 || _slots.Count < Capacity;

        public bool Add(string itemId, int amount)
        {
            if (amount <= 0 || !_db.Contains(itemId)) return false;
            int i = IndexOf(itemId);
            if (i >= 0)
            {
                _slots[i] = new ItemStack(itemId, _slots[i].count + amount);
                return true;
            }
            if (_slots.Count >= Capacity) return false;
            _slots.Add(new ItemStack(itemId, amount));
            return true;
        }

        public int Remove(string itemId, int amount)
        {
            int i = IndexOf(itemId);
            if (i < 0 || amount <= 0) return 0;
            int take = Math.Min(amount, _slots[i].count);
            int left = _slots[i].count - take;
            if (left > 0) _slots[i] = new ItemStack(itemId, left);
            else _slots.RemoveAt(i);
            return take;
        }

        /// <summary>Moves the stack at <paramref name="from"/> to position <paramref name="to"/>.</summary>
        public void Move(int from, int to)
        {
            if (from < 0 || from >= _slots.Count) return;
            if (to < 0 || to >= _slots.Count) to = _slots.Count - 1;
            if (from == to) return;
            var s = _slots[from];
            _slots.RemoveAt(from);
            _slots.Insert(to, s);
        }

        public void Clear() => _slots.Clear();

        public List<ItemStack> ToList() => new List<ItemStack>(_slots);

        public void Load(List<ItemStack> slots)
        {
            _slots.Clear();
            if (slots == null) return;
            foreach (var s in slots)
                if (!s.IsEmpty && _db.Contains(s.itemId) && IndexOf(s.itemId) < 0 && _slots.Count < Capacity)
                    _slots.Add(s);
        }
    }

    /// <summary>Worn equipment, one item per <see cref="EquipSlot"/>.</summary>
    public sealed class Equipment
    {
        readonly ItemDatabase _db;
        readonly string[] _items = new string[EquipSlots.ArraySize];

        public Equipment(ItemDatabase db)
        {
            _db = db;
        }

        public string Get(EquipSlot slot) => _items[(int)slot];
        public ItemDef GetDef(EquipSlot slot) => _db.Get(_items[(int)slot]);
        public bool IsEmpty(EquipSlot slot) => string.IsNullOrEmpty(_items[(int)slot]);

        public void Set(EquipSlot slot, string itemId)
        {
            if (slot == EquipSlot.None) return;
            _items[(int)slot] = string.IsNullOrEmpty(itemId) ? null : itemId;
        }

        public void Clear()
        {
            for (int i = 0; i < _items.Length; i++) _items[i] = null;
        }

        public IEnumerable<ItemDef> Worn()
        {
            foreach (var slot in EquipSlots.All)
            {
                var def = GetDef(slot);
                if (def != null) yield return def;
            }
        }

        public string[] ToArray() => (string[])_items.Clone();

        public void Load(string[] items)
        {
            Clear();
            if (items == null) return;
            int n = Math.Min(items.Length, _items.Length);
            for (int i = 1; i < n; i++)
            {
                var def = _db.Get(items[i]);
                if (def != null && (int)def.Slot == i) _items[i] = items[i];
            }
        }
    }
}
