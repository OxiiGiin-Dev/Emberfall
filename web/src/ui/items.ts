// Item slots, item tooltips and the right-click menus for the bank, worn equipment and toolbelt.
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
  /** Shows the Sigilcraft altar (Skills tab). */
  openAltar(): void;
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
  if (def.ammoSave > 0) lines.push(`${Math.round(def.ammoSave * 100)}% chance to save each ${def.ammoStyle === CombatStyle.Magic ? "sigil" : "arrow"}`);
  if (def.imbueOf) lines.push("Imbued: " + (def.description.split("Imbued: ")[1] ?? "").replace(/\.$/, ""));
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
  if (def.description) box.appendChild(el("div", "tip-desc", def.description.split(" Imbued: ")[0]));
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

/** Default click on a bank item: wear it, put a tool on the toolbelt, or examine it. */
export function bankClick(ctx: UiContext, index: number): void {
  const g = ctx.game;
  if (index < 0 || index >= g.bank.usedSlots) return;
  const def = g.def(g.bank.get(index).itemId);
  if (!def) return;
  if (def.tool !== ToolType.None && !def.isEquippable) g.addToToolbeltFromBank(index);
  else if (def.isEquippable) g.equipFromBank(index);
  else if (def.type === ItemType.Potion) g.drinkPotion(def.id);
  else if (def.id === "birds_nest") g.searchNests(1);
  else if (def.id.startsWith("unid_")) g.identify(def.id, false);
  else g.examine(def.id);
}

export function bankMenu(ctx: UiContext, index: number, x: number, y: number): void {
  const g = ctx.game;
  if (index < 0 || index >= g.bank.usedSlots) return;
  const s = g.bank.get(index);
  const def = g.def(s.itemId);
  if (!def) return;
  const items: MenuItem[] = [];
  if (def.isEquippable) items.push({ label: def.slot === EquipSlot.MainHand && def.style !== CombatStyle.None ? "Wield" : "Wear", action: () => g.equipFromBank(index) });
  if (def.tool !== ToolType.None) items.push({ label: "Add to toolbelt", action: () => g.addToToolbeltFromBank(index) });
  if (def.type === ItemType.Potion) items.push({ label: "Drink", action: () => g.drinkPotion(def.id) });
  if (def.id === "birds_nest") {
    items.push({ label: "Search", action: () => g.searchNests(1) });
    if (s.count > 1) items.push({ label: `Search all ${fmt(s.count)}`, action: () => g.searchNests(s.count) });
  }
  if (def.id.startsWith("unid_")) {
    items.push({ label: `Study (INT check, DC ${g.identifyDC(def.id)}, +${g.identifyBonus()})`, action: () => g.identify(def.id, false) });
    items.push({ label: `Pay a sage (${fmt(g.sageFee(def.id))} gold)`, action: () => g.identify(def.id, true) });
  }
  if (g.imbueBase(def.id)) items.push({ label: def.imbueOf ? "Re-roll at the altar" : "Imbue at the altar", action: () => ctx.openAltar() });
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
    { label: "Remove to bank", action: () => g.unequip(slot) },
  ];
  if (g.isMagicItem(def)) items.push(g.attuned.has(def.id)
    ? { label: "End attunement", action: () => g.unattune(def.id) }
    : { label: `Attune (${g.attunedWorn.length}/${g.attunementSlots})`, action: () => g.attune(def.id) });
  if (g.isCursedId(def.id)) items.push({ label: "Remove curse (40 prayer points)", action: () => g.removeCurse(slot) });
  if (def.tool !== ToolType.None) items.push({ label: "Move to toolbelt", action: () => g.addToToolbeltFromEquipment(slot) });
  items.push({ label: "Examine", action: () => g.examine(def.id) });
  openMenu(x, y, def.name, items);
}

export function toolbeltMenu(ctx: UiContext, type: ToolType, x: number, y: number): void {
  const g = ctx.game;
  const def = g.toolbelt.getDef(type);
  if (!def) return;
  openMenu(x, y, def.name, [
    { label: "Take to bank", action: () => g.takeFromToolbelt(type) },
    { label: "Examine", action: () => g.examine(def.id) },
  ]);
}

/** Handles a drop from one inventory area onto another. */
export function handleDrop(ctx: UiContext, from: DragPayload, to: DragPayload): void {
  const g = ctx.game;
  if (from.area === "bank") {
    if (to.area === "bank") g.moveBank(from.index, to.index);
    else if (to.area === "equipment") g.equipFromBank(from.index);
    else if (to.area === "toolbelt") g.addToToolbeltFromBank(from.index);
  } else if (from.area === "equipment") {
    if (to.area === "bank") g.unequip(from.index as EquipSlot);
    else if (to.area === "toolbelt") g.addToToolbeltFromEquipment(from.index as EquipSlot);
  } else if (from.area === "toolbelt") {
    if (to.area === "bank") g.takeFromToolbelt(from.index as ToolType);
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
