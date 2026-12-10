// Item slots, item tooltips and the right-click menus for the backpack, bank, worn equipment and toolbelt.
import {
  AbilityInfo, AllAbilities, ArmourWeight, CombatStyle, EquipSlot, ItemDef, ItemStack, ItemType, SkillInfo, ToolType,
  isEmpty, slotLabel, toolName,
} from "../core/basics";
import { Dice } from "../core/combat";
import type { EmberfallGame } from "../core/game";
import { DragPayload, MenuItem, el, fmt, makeDraggable, makeDropTarget, openMenu, shortCount, tooltip } from "./dom";

/** What the inventory needs to know about the rest of the UI. */
export interface UiContext {
  game: EmberfallGame;
  /** True while the Bank tab is open: clicking backpack items deposits them. */
  bankOpen(): boolean;
}

export function weightName(w: ArmourWeight): string {
  return ["", "light armour", "medium armour", "heavy armour"][w] ?? "";
}

/** Rich tooltip for an item. */
export function itemTooltip(game: EmberfallGame, def: ItemDef, count = 1): HTMLElement {
  const box = el("div", "item-tip");
  box.appendChild(el("div", "tip-title tier-" + Math.min(7, def.tier), def.name + (count > 1 ? `  x${fmt(count)}` : "")));
  const meta: string[] = [ItemType[def.type]];
  if (def.tier > 0) meta.push("tier " + def.tier);
  if (def.isEquippable) meta.push(slotLabel(def.slot) + " slot");
  if (def.twoHanded) meta.push("two-handed");
  if (def.weight !== ArmourWeight.None) meta.push(weightName(def.weight));
  box.appendChild(el("div", "tip-meta", meta.join("  ·  ")));

  const lines: string[] = [];
  if (def.diceCount > 0) lines.push(`Damage ${Dice.text(def.diceCount, def.diceSides)}, ${def.attackSeconds.toFixed(1)}s per attack`);
  if (def.attack > 0) lines.push(`${def.style === CombatStyle.Magic ? "Spell" : def.ranged ? "Archery" : "Melee"} power +${def.attack}`);
  if (def.defense > 0) lines.push(`Defense +${def.defense}`);
  for (const a of AllAbilities) {
    const b = def.bonus(a);
    if (b !== 0) lines.push(`${AbilityInfo.shortName(a)} ${AbilityInfo.formatModifier(b)}`);
  }
  if (def.tool !== ToolType.None) lines.push(`Tool: ${toolName(def.tool)}, tier ${def.toolTier} (can go on your toolbelt)`);
  if (def.heals > 0) lines.push(`Heals ${def.heals}`);
  if (def.weight === ArmourWeight.Heavy) lines.push("Heavy: no DEX bonus to AC, -1 to spell attacks and save DC.");
  else if (def.weight === ArmourWeight.Medium) lines.push("Medium: DEX bonus to AC capped at +2.");
  for (const l of lines) box.appendChild(el("div", "tip-line", l));

  const req: string[] = [];
  if (def.requiredCharacterLevel > 1) req.push(`character level ${def.requiredCharacterLevel}`);
  if (def.hasSkillRequirement) req.push(`${SkillInfo.name(def.requiredSkill)} ${def.requiredSkillLevel}`);
  if (def.requiredDefenseLevel > 1) req.push(`Defense ${def.requiredDefenseLevel}`);
  if (req.length) {
    const problem = def.isEquippable || def.tool !== ToolType.None ? game.requirementProblem(def) : null;
    box.appendChild(el("div", "tip-line " + (problem ? "bad" : "good"), "Requires " + req.join(" and ")));
  }
  if (def.description) box.appendChild(el("div", "tip-desc", def.description));
  box.appendChild(el("div", "tip-value", `Sells for ${fmt(game.sellPrice(def))} gold each`));
  return box;
}

/** A square item slot. */
export function slotElement(def: ItemDef | null, s: ItemStack | null, placeholder = ""): HTMLDivElement {
  const slot = el("div", "slot");
  fillSlot(slot, def, s, placeholder);
  return slot;
}

export function fillSlot(slot: HTMLElement, def: ItemDef | null, s: ItemStack | null, placeholder = ""): void {
  slot.className = "slot" + (def ? " filled tier-" + Math.min(7, def.tier) : " empty");
  slot.textContent = "";
  if (def) {
    slot.appendChild(el("span", "slot-icon", def.icon || def.name.substring(0, 2)));
    if (s && (def.stackable || s.count > 1)) slot.appendChild(el("span", "slot-count" + countClass(s.count), shortCount(s.count)));
  } else if (placeholder) {
    slot.appendChild(el("span", "slot-placeholder", placeholder));
  }
}

function countClass(n: number): string {
  if (n >= 10_000_000) return " count-green";
  if (n >= 100_000) return " count-white";
  return "";
}

// ---------------------------------------------------------------------------- actions

/** Default click on a backpack item: deposit with the bank open, otherwise wear it, or belt a tool. */
export function backpackClick(ctx: UiContext, index: number): void {
  const g = ctx.game;
  const s = g.backpack.get(index);
  if (isEmpty(s)) return;
  const def = g.def(s.itemId);
  if (!def) return;
  if (ctx.bankOpen()) g.deposit(index);
  else if (def.tool !== ToolType.None && !def.isEquippable) g.addToToolbelt(index);
  else if (def.isEquippable) g.equip(index);
  else g.examine(def.id);
}

export function backpackMenu(ctx: UiContext, index: number, x: number, y: number): void {
  const g = ctx.game;
  const s = g.backpack.get(index);
  const def = isEmpty(s) ? null : g.def(s.itemId);
  if (!def) return;
  const items: MenuItem[] = [];
  if (def.isEquippable) items.push({ label: def.slot === EquipSlot.MainHand && def.style !== CombatStyle.None ? "Wield" : "Wear", action: () => g.equip(index) });
  if (def.tool !== ToolType.None) items.push({ label: "Add to toolbelt", action: () => g.addToToolbelt(index) });
  items.push({ label: "Deposit" + (g.backpack.count(def.id) > 1 ? " all " + fmt(g.backpack.count(def.id)) : ""), action: () => g.deposit(index) });
  items.push({ label: `Sell all (${fmt(g.sellPrice(def) * g.backpack.count(def.id))} gold)`, action: () => g.sellFromBackpack(index) });
  items.push({ label: "Examine", action: () => g.examine(def.id) });
  items.push({ label: "Drop", action: () => g.drop(index) });
  openMenu(x, y, def.name, items);
}

export function bankMenu(ctx: UiContext, index: number, x: number, y: number): void {
  const g = ctx.game;
  if (index < 0 || index >= g.bank.usedSlots) return;
  const s = g.bank.get(index);
  const def = g.def(s.itemId);
  if (!def) return;
  const items: MenuItem[] = [
    { label: "Withdraw 1", action: () => g.withdraw(index, 1) },
    { label: "Withdraw 10", action: () => g.withdraw(index, 10) },
    { label: "Withdraw all", action: () => g.withdraw(index, s.count) },
  ];
  if (def.isEquippable) items.push({ label: "Wear from bank", action: () => g.equipFromBank(index) });
  if (def.tool !== ToolType.None) items.push({ label: "Add to toolbelt", action: () => g.addToToolbeltFromBank(index) });
  items.push({ label: `Sell 1 (${fmt(g.sellPrice(def))} gold)`, action: () => g.sell(index, 1) });
  if (s.count > 1) items.push({ label: `Sell all ${fmt(s.count)} (${fmt(g.sellPrice(def) * s.count)} gold)`, action: () => g.sell(index, s.count) });
  items.push({ label: "Examine", action: () => g.examine(def.id) });
  openMenu(x, y, def.name, items);
}

export function equipmentMenu(ctx: UiContext, slot: EquipSlot, x: number, y: number): void {
  const g = ctx.game;
  const def = g.equipment.getDef(slot);
  if (!def) return;
  const items: MenuItem[] = [
    { label: "Remove to backpack", action: () => g.unequip(slot, false) },
    { label: "Remove to bank", action: () => g.unequip(slot, true) },
  ];
  if (def.tool !== ToolType.None) items.push({ label: "Move to toolbelt", action: () => g.addToToolbeltFromEquipment(slot) });
  items.push({ label: "Examine", action: () => g.examine(def.id) });
  openMenu(x, y, def.name, items);
}

export function toolbeltMenu(ctx: UiContext, type: ToolType, x: number, y: number): void {
  const g = ctx.game;
  const def = g.toolbelt.getDef(type);
  if (!def) return;
  openMenu(x, y, def.name, [
    { label: "Take to backpack", action: () => g.takeFromToolbelt(type, false) },
    { label: "Take to bank", action: () => g.takeFromToolbelt(type, true) },
    { label: "Examine", action: () => g.examine(def.id) },
  ]);
}

/** Handles a drop from one inventory area onto another. */
export function handleDrop(ctx: UiContext, from: DragPayload, to: DragPayload): void {
  const g = ctx.game;
  if (from.area === "backpack") {
    if (to.area === "backpack") g.swapBackpack(from.index, to.index);
    else if (to.area === "bank") g.deposit(from.index);
    else if (to.area === "equipment") g.equip(from.index);
    else if (to.area === "toolbelt") g.addToToolbelt(from.index);
  } else if (from.area === "bank") {
    if (to.area === "bank") g.moveBank(from.index, to.index);
    else if (to.area === "backpack") g.withdraw(from.index, g.bank.get(from.index)?.count ?? 0);
    else if (to.area === "equipment") g.equipFromBank(from.index);
    else if (to.area === "toolbelt") g.addToToolbeltFromBank(from.index);
  } else if (from.area === "equipment") {
    if (to.area === "backpack") g.unequip(from.index as EquipSlot, false);
    else if (to.area === "bank") g.unequip(from.index as EquipSlot, true);
    else if (to.area === "toolbelt") g.addToToolbeltFromEquipment(from.index as EquipSlot);
  } else if (from.area === "toolbelt") {
    if (to.area === "backpack") g.takeFromToolbelt(from.index as ToolType, false);
    else if (to.area === "bank") g.takeFromToolbelt(from.index as ToolType, true);
  }
}

/** Wires a slot for tooltips, drag and drop. */
export function wireSlot(ctx: UiContext, slot: HTMLElement, payload: () => DragPayload, stackOf: () => ItemStack | null): void {
  tooltip(slot, () => {
    const s = stackOf();
    if (!s || isEmpty(s)) return null;
    const def = ctx.game.def(s.itemId);
    return def ? itemTooltip(ctx.game, def, s.count) : null;
  });
  makeDraggable(slot, () => {
    const s = stackOf();
    return s && !isEmpty(s) ? payload() : null;
  });
  makeDropTarget(slot, from => handleDrop(ctx, from, payload()));
}
