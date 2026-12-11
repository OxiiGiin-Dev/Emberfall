import {
  AllEquipSlots, EmptyStack, EquipSlot, EquipSlotCount, ItemDatabase, ItemDef, ItemStack, ItemType, ToolType,
  AllToolTypes, isEmpty, stack,
} from "./basics";

/** Translates item ids from older saves. Set by the content module. */
export type IdMigrator = (id: string) => string;
const identity: IdMigrator = id => id;

/**
 * Bank storage: a number of slots, each holding one stack of up to StackLimit. More of an item than fits in its
 * stacks spills into a new slot. Buy more slots with gold.
 */
export class Bank {
  static readonly DefaultCapacity = 100;
  static readonly MaxCapacity = 1000;
  static readonly StackLimit = 1000;
  private readonly slots: ItemStack[] = [];

  constructor(private readonly db: ItemDatabase, public capacity = Bank.DefaultCapacity, private readonly migrate: IdMigrator = identity) {}

  get usedSlots(): number {
    return this.slots.length;
  }

  get freeSlots(): number {
    return Math.max(0, this.capacity - this.slots.length);
  }

  get(index: number): ItemStack {
    return this.slots[index];
  }

  /** The first slot holding an item, or -1. */
  indexOf(itemId: string): number {
    return this.slots.findIndex(s => s.itemId === itemId);
  }

  count(itemId: string): number {
    let n = 0;
    for (const s of this.slots) if (s.itemId === itemId) n += s.count;
    return n;
  }

  /** How many more of an item fit: room in its stacks plus free slots. */
  spaceFor(itemId: string): number {
    let room = this.freeSlots * Bank.StackLimit;
    for (const s of this.slots) if (s.itemId === itemId) room += Math.max(0, Bank.StackLimit - s.count);
    return room;
  }

  canAdd(itemId: string, amount = 1): boolean {
    return this.spaceFor(itemId) >= amount;
  }

  /** Adds all of it, or nothing if it doesn't fit. */
  add(itemId: string, amount: number): boolean {
    if (amount <= 0 || !this.db.contains(itemId) || this.spaceFor(itemId) < amount) return false;
    this.addUpTo(itemId, amount);
    return true;
  }

  /** Adds as much as fits and returns how many went in. */
  addUpTo(itemId: string, amount: number): number {
    if (amount <= 0 || !this.db.contains(itemId)) return 0;
    let left = amount;
    for (let i = 0; i < this.slots.length && left > 0; i++) {
      const s = this.slots[i];
      if (s.itemId !== itemId || s.count >= Bank.StackLimit) continue;
      const put = Math.min(left, Bank.StackLimit - s.count);
      this.slots[i] = stack(itemId, s.count + put);
      left -= put;
    }
    while (left > 0 && this.slots.length < this.capacity) {
      const put = Math.min(left, Bank.StackLimit);
      this.slots.push(stack(itemId, put));
      left -= put;
    }
    return amount - left;
  }

  /** Removes from the item's last stacks first. Returns how many were removed. */
  remove(itemId: string, amount: number): number {
    if (amount <= 0) return 0;
    let left = amount;
    for (let i = this.slots.length - 1; i >= 0 && left > 0; i--) {
      const s = this.slots[i];
      if (s.itemId !== itemId) continue;
      const take = Math.min(left, s.count);
      left -= take;
      if (s.count - take > 0) this.slots[i] = stack(itemId, s.count - take);
      else this.slots.splice(i, 1);
    }
    return amount - left;
  }

  /** Moves the stack at from to position to. */
  move(from: number, to: number): void {
    if (from < 0 || from >= this.slots.length) return;
    if (to < 0 || to >= this.slots.length) to = this.slots.length - 1;
    if (from === to) return;
    const [s] = this.slots.splice(from, 1);
    this.slots.splice(to, 0, s);
  }

  clear(): void {
    this.slots.length = 0;
  }

  /** Sorts by type and merges partial stacks of the same item. */
  sort(): void {
    const totals = new Map<string, number>();
    for (const s of this.slots) totals.set(s.itemId, (totals.get(s.itemId) ?? 0) + s.count);
    const merged = [...totals].map(([itemId, count]) => stack(itemId, count)).sort((x, y) => compareItems(this.db, x, y));
    this.slots.length = 0;
    for (const s of merged) {
      let left = s.count;
      while (left > 0) {
        const put = Math.min(left, Bank.StackLimit);
        this.slots.push(stack(s.itemId, put));
        left -= put;
      }
    }
  }

  toList(): ItemStack[] {
    return this.slots.map(s => ({ ...s }));
  }

  /**
   * Loads saved stacks. Older saves allowed bigger stacks and more slots: anything that doesn't fit gets the
   * slots it needs (the bank grows to hold it), so nothing is lost.
   */
  load(slots: ItemStack[] | undefined, capacity = Bank.DefaultCapacity): void {
    this.clear();
    this.capacity = Math.max(Bank.DefaultCapacity, Math.min(Bank.MaxCapacity, capacity));
    if (!slots) return;
    for (const s of slots) {
      if (isEmpty(s)) continue;
      const def = this.db.get(this.migrate(s.itemId));
      if (!def) continue;
      let left = s.count - this.addUpTo(def.id, s.count);
      while (left > 0 && this.capacity < Bank.MaxCapacity) {
        this.capacity = Math.min(Bank.MaxCapacity, this.capacity + 10);
        left -= this.addUpTo(def.id, left);
      }
    }
  }
}

/** Worn equipment: one stack per EquipSlot (a stack only matters for ammo). */
export class Equipment {
  private readonly items = new Array<ItemStack>(EquipSlotCount).fill(EmptyStack);
  /** Goes up whenever a different item is worn or taken off (not when an arrow stack shrinks). */
  version = 0;

  constructor(private readonly db: ItemDatabase, private readonly migrate: IdMigrator = identity) {}

  get(slot: EquipSlot): string | null {
    return isEmpty(this.items[slot]) ? null : this.items[slot].itemId;
  }

  getStack(slot: EquipSlot): ItemStack {
    return this.items[slot];
  }

  getDef(slot: EquipSlot): ItemDef | null {
    return this.db.get(this.get(slot));
  }

  isEmpty(slot: EquipSlot): boolean {
    return isEmpty(this.items[slot]);
  }

  set(slot: EquipSlot, s: ItemStack): void {
    if (slot === EquipSlot.None) return;
    const next = isEmpty(s) ? EmptyStack : s;
    if (next.itemId !== this.items[slot].itemId) this.version++;
    this.items[slot] = next;
  }

  take(slot: EquipSlot): ItemStack {
    const s = this.items[slot];
    if (!isEmpty(s)) this.version++;
    this.items[slot] = EmptyStack;
    return s;
  }

  clear(): void {
    this.version++;
    this.items.fill(EmptyStack);
  }

  worn(): ItemDef[] {
    const result: ItemDef[] = [];
    for (const slot of AllEquipSlots) {
      const def = this.getDef(slot);
      if (def) result.push(def);
    }
    return result;
  }

  toArray(): ItemStack[] {
    return this.items.map(s => (isEmpty(s) ? { itemId: "", count: 0 } : { ...s }));
  }

  load(items: ItemStack[] | undefined): void {
    this.clear();
    if (!items) return;
    const n = Math.min(items.length, this.items.length);
    for (let i = 1; i < n; i++) {
      if (isEmpty(items[i])) continue;
      const def = this.db.get(this.migrate(items[i].itemId));
      if (def && def.slot === i) this.items[i] = stack(def.id, def.stackable ? Math.max(1, items[i].count) : 1);
    }
  }

  /** Saves from before stacks were worn stored item ids only. */
  loadLegacy(items: string[] | undefined): void {
    this.clear();
    if (!items) return;
    const n = Math.min(items.length, this.items.length);
    for (let i = 1; i < n; i++) {
      if (!items[i]) continue;
      const def = this.db.get(this.migrate(items[i]));
      if (def && def.slot === i) this.items[i] = stack(def.id, 1);
    }
  }
}

/** RuneScape 3-style toolbelt: one tool per type. */
export class Toolbelt {
  static readonly Types = AllToolTypes;
  private readonly tools: (string | null)[] = [null, null, null, null];

  constructor(private readonly db: ItemDatabase, private readonly migrate: IdMigrator = identity) {}

  get(type: ToolType): string | null {
    return this.tools[type];
  }

  getDef(type: ToolType): ItemDef | null {
    return this.db.get(this.tools[type]);
  }

  set(type: ToolType, itemId: string | null): void {
    if (type === ToolType.None) return;
    this.tools[type] = itemId || null;
  }

  clear(): void {
    this.tools.fill(null);
  }

  toolDefs(): ItemDef[] {
    const result: ItemDef[] = [];
    for (const type of AllToolTypes) {
      const def = this.getDef(type);
      if (def) result.push(def);
    }
    return result;
  }

  toArray(): (string | null)[] {
    return [...this.tools];
  }

  load(tools: (string | null)[] | undefined): void {
    this.clear();
    if (!tools) return;
    const n = Math.min(tools.length, this.tools.length);
    for (let i = 1; i < n; i++) {
      if (!tools[i]) continue;
      const def = this.db.get(this.migrate(tools[i]!));
      if (def && def.tool === i) this.tools[i] = def.id;
    }
  }
}

/** Bank sort order: tools, weapons, armour, ammo, food, materials, resources. */
function typeRank(d: ItemDef | null): number {
  if (!d) return 99;
  switch (d.type) {
    case ItemType.Tool: return 0;
    case ItemType.Weapon: return d.slot === EquipSlot.Ammo ? 3 : 1;
    case ItemType.Armour: return 2;
    case ItemType.Food: return 4;
    case ItemType.Material: return 5;
    default: return 6;
  }
}

export function compareItems(db: ItemDatabase, a: ItemStack, b: ItemStack): number {
  const ae = isEmpty(a), be = isEmpty(b);
  if (ae !== be) return ae ? 1 : -1;
  if (ae) return 0;
  const da = db.get(a.itemId), dbb = db.get(b.itemId);
  let c = typeRank(da) - typeRank(dbb);
  if (c !== 0) return c;
  c = (dbb ? dbb.tier : 0) - (da ? da.tier : 0);
  if (c !== 0) return c;
  const na = da ? da.name : a.itemId, nb = dbb ? dbb.name : b.itemId;
  return na < nb ? -1 : na > nb ? 1 : 0;
}
