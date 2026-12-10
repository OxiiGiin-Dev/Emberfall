import {
  AllEquipSlots, EmptyStack, EquipSlot, EquipSlotCount, ItemDatabase, ItemDef, ItemStack, ItemType, ToolType,
  AllToolTypes, isEmpty, stack,
} from "./basics";

/** Translates item ids from older saves. Set by the content module. */
export type IdMigrator = (id: string) => string;
const identity: IdMigrator = id => id;

/** Bank storage. Every item stacks; each distinct item uses one tab slot. */
export class Bank {
  static readonly DefaultCapacity = 400;
  private readonly slots: ItemStack[] = [];

  constructor(private readonly db: ItemDatabase, readonly capacity = Bank.DefaultCapacity, private readonly migrate: IdMigrator = identity) {}

  get usedSlots(): number {
    return this.slots.length;
  }

  get(index: number): ItemStack {
    return this.slots[index];
  }

  indexOf(itemId: string): number {
    return this.slots.findIndex(s => s.itemId === itemId);
  }

  count(itemId: string): number {
    const i = this.indexOf(itemId);
    return i < 0 ? 0 : this.slots[i].count;
  }

  canAdd(itemId: string): boolean {
    return this.indexOf(itemId) >= 0 || this.slots.length < this.capacity;
  }

  add(itemId: string, amount: number): boolean {
    if (amount <= 0 || !this.db.contains(itemId)) return false;
    const i = this.indexOf(itemId);
    if (i >= 0) {
      this.slots[i] = stack(itemId, this.slots[i].count + amount);
      return true;
    }
    if (this.slots.length >= this.capacity) return false;
    this.slots.push(stack(itemId, amount));
    return true;
  }

  remove(itemId: string, amount: number): number {
    const i = this.indexOf(itemId);
    if (i < 0 || amount <= 0) return 0;
    const take = Math.min(amount, this.slots[i].count);
    const left = this.slots[i].count - take;
    if (left > 0) this.slots[i] = stack(itemId, left);
    else this.slots.splice(i, 1);
    return take;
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

  sort(): void {
    this.slots.sort((x, y) => compareItems(this.db, x, y));
  }

  toList(): ItemStack[] {
    return this.slots.map(s => ({ ...s }));
  }

  load(slots: ItemStack[] | undefined): void {
    this.clear();
    if (!slots) return;
    for (const s of slots) {
      if (isEmpty(s)) continue;
      const def = this.db.get(this.migrate(s.itemId));
      if (!def) continue;
      const existing = this.indexOf(def.id);
      if (existing >= 0) this.slots[existing] = stack(def.id, this.slots[existing].count + s.count);
      else if (this.slots.length < this.capacity) this.slots.push(stack(def.id, s.count));
    }
  }
}

/** Worn equipment: one stack per EquipSlot (a stack only matters for ammo). */
export class Equipment {
  private readonly items = new Array<ItemStack>(EquipSlotCount).fill(EmptyStack);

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
    this.items[slot] = isEmpty(s) ? EmptyStack : s;
  }

  take(slot: EquipSlot): ItemStack {
    const s = this.items[slot];
    this.items[slot] = EmptyStack;
    return s;
  }

  clear(): void {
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
