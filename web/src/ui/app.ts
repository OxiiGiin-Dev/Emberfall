// The app shell: top bar, tab navigation, the side column (equipment, toolbelt, backpack) and the message log.
import { AllToolTypes, EquipSlot, ToolType, XpTable, isEmpty, slotLabel } from "../core/basics";
import { CombatStyles } from "../core/combat";
import type { EmberfallGame } from "../core/game";
import { Bar, button, clear, el, fmt, setText, toggle } from "./dom";
import {
  UiContext, backpackClick, backpackMenu, equipmentMenu, fillSlot, toolbeltMenu, wireSlot,
} from "./items";

/** One page in the main area. */
export interface Tab {
  readonly id: string;
  readonly label: string;
  readonly root: HTMLElement;
  /** Rebuild or update after a game state change (only called while visible). */
  refresh(): void;
  /** Per-animation-frame updates (bars, timers). Only called while visible. */
  frame?(): void;
  /** Extra text for the nav button, e.g. "(3)". */
  badge?(): string;
  /** Called when the tab becomes visible. */
  shown?(): void;
}

/** Paper-doll layout: three columns, four rows. */
const DollLayout: (EquipSlot | null)[] = [
  EquipSlot.Cape, EquipSlot.Head, EquipSlot.Neck,
  EquipSlot.MainHand, EquipSlot.Body, EquipSlot.OffHand,
  EquipSlot.Ammo, EquipSlot.Legs, EquipSlot.Ring,
  EquipSlot.Hands, EquipSlot.Feet, EquipSlot.Pocket,
];

const MaxLogLines = 60;

export class App implements UiContext {
  readonly root: HTMLElement;
  private readonly tabs: Tab[] = [];
  private readonly navButtons = new Map<string, HTMLButtonElement>();
  private readonly main: HTMLElement;
  private readonly nav: HTMLElement;
  current: Tab | null = null;
  private seenRevision = -1;
  private dirty = true;

  // top bar
  private readonly nameLabel = el("div", "char-name");
  private readonly charBar = new Bar("bar-xp");
  private readonly activityLabel = el("div", "activity-label");
  private readonly activityBar = new Bar("bar-activity");
  private readonly goldLabel = el("div", "gold");
  private readonly stopButton: HTMLButtonElement;
  private readonly bankLinkBox: HTMLInputElement;

  // side column
  private readonly dollSlots = new Map<EquipSlot, HTMLDivElement>();
  private readonly beltSlots = new Map<ToolType, HTMLDivElement>();
  private readonly packSlots: HTMLDivElement[] = [];
  private readonly packTitle = el("div", "panel-title");
  private readonly gearSummary = el("div", "gear-summary");

  private readonly log = el("div", "log");

  constructor(readonly game: EmberfallGame, private readonly menuActions: { save(): void; exportSave(): void; importSave(): void; newGame(): void }) {
    this.stopButton = button("Stop", () => {
      this.game.stopActivity("You stop.");
      this.game.stopCombat("You retreat.");
      if (this.game.isTraveling) {
        this.game.cancelTravel();
        this.game.touch();
      }
    }, "btn-danger btn-small");
    this.bankLinkBox = el("input");
    this.bankLinkBox.type = "checkbox";
    this.bankLinkBox.addEventListener("change", () => {
      this.game.bankLink = this.bankLinkBox.checked;
      this.game.touch();
    });

    this.nav = el("nav", "nav");
    this.main = el("main", "main");
    this.root = el("div", "app",
      this.buildTopBar(),
      el("div", "body", this.nav, this.main, this.buildSide()),
      this.log);

    game.onMessage.on(text => this.addLog(text, "msg"));
  }

  bankOpen(): boolean {
    return this.current?.id === "bank";
  }

  addTab(tab: Tab): void {
    this.tabs.push(tab);
    const b = button(tab.label, () => this.show(tab.id), "nav-btn");
    this.navButtons.set(tab.id, b);
    this.nav.appendChild(b);
    tab.root.classList.add("tab", "hidden");
    this.main.appendChild(tab.root);
  }

  show(id: string): void {
    const tab = this.tabs.find(t => t.id === id);
    if (!tab) return;
    if (this.current) this.current.root.classList.add("hidden");
    this.current = tab;
    tab.root.classList.remove("hidden");
    for (const [tid, b] of this.navButtons) toggle(b, "active", tid === id);
    tab.shown?.();
    this.dirty = true;
    try { localStorage.setItem("emberfall_tab", id); } catch { /* storage unavailable */ }
  }

  addLog(text: string, cls = "msg"): void {
    const line = el("div", "log-line " + cls, el("span", "log-time", new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })), text);
    this.log.insertBefore(line, this.log.firstChild);
    while (this.log.childElementCount > MaxLogLines) this.log.lastElementChild?.remove();
  }

  /** Called every animation frame by the main loop. */
  update(): void {
    if (this.game.revision !== this.seenRevision || this.dirty) {
      this.seenRevision = this.game.revision;
      this.dirty = false;
      this.refresh();
    }
    this.frame();
  }

  markDirty(): void {
    this.dirty = true;
  }

  private refresh(): void {
    const g = this.game;
    setText(this.nameLabel, `${g.character.name} - Level ${g.character.level}`);
    setText(this.goldLabel, fmt(g.gold) + " gold");
    this.bankLinkBox.checked = g.bankLink;
    for (const tab of this.tabs) {
      const b = this.navButtons.get(tab.id)!;
      setText(b, tab.label + (tab.badge ? tab.badge() : ""));
    }
    this.refreshSide();
    this.current?.refresh();
  }

  private frame(): void {
    const g = this.game;
    const c = g.character;
    const lvl = c.level;
    const start = xpFor(lvl), end = xpFor(lvl + 1);
    this.charBar.set(lvl >= 99 ? 1 : (c.xp - start) / (end - start), `${fmt(c.xp - start)} / ${fmt(end - start)} xp`);
    if (g.currentActivity) {
      setText(this.activityLabel, `${g.currentActivity.name}  (${(g.cycleSeconds(g.currentActivity)).toFixed(1)}s each)`);
      this.activityBar.set(g.activityProgress, "");
    } else if (g.inCombat) {
      setText(this.activityLabel, `Fighting ${g.combatTarget!.name} (you: ${g.playerHp}/${g.maxHitpoints} HP, it: ${Math.max(0, g.monsterHp)}/${g.combatTarget!.hitpoints})`);
      this.activityBar.set(g.monsterAlive ? g.monsterHp / g.combatTarget!.hitpoints : 0, "");
    } else if (g.isTraveling) {
      setText(this.activityLabel, `Travelling to ${g.travelTarget!.name} (${Math.ceil(g.travelLeft)}s)`);
      this.activityBar.set(g.travelProgress, "");
    } else {
      setText(this.activityLabel, `Idle in ${g.region.name}. Pick a skill or a monster.`);
      this.activityBar.set(0, "");
    }
    this.stopButton.disabled = !g.currentActivity && !g.inCombat && !g.isTraveling;
    this.current?.frame?.();
  }

  // ------------------------------------------------------------------ layout

  private buildTopBar(): HTMLElement {
    const menu = el("div", "menu-buttons",
      button("Save", () => this.menuActions.save(), "btn-small"),
      button("Export", () => this.menuActions.exportSave(), "btn-small"),
      button("Import", () => this.menuActions.importSave(), "btn-small"));
    return el("header", "topbar",
      el("div", "brand", "EMBERFALL"),
      el("div", "char-box", this.nameLabel, this.charBar.root),
      el("div", "activity-box", this.activityLabel, this.activityBar.root),
      el("div", "top-right", this.goldLabel, this.stopButton,
        el("label", "bank-link", this.bankLinkBox, " Bank link"), menu));
  }

  private buildSide(): HTMLElement {
    const doll = el("div", "doll");
    for (const slot of DollLayout) {
      if (slot === null) {
        doll.appendChild(el("div", "slot-gap"));
        continue;
      }
      const s = el("div", "slot");
      this.dollSlots.set(slot, s);
      wireSlot(this, s, () => ({ area: "equipment", index: slot }), () => this.game.equipment.getStack(slot));
      s.addEventListener("click", () => {
        if (!this.game.equipment.isEmpty(slot)) this.game.unequip(slot, this.bankOpen());
      });
      s.addEventListener("contextmenu", e => {
        e.preventDefault();
        equipmentMenu(this, slot, e.clientX, e.clientY);
      });
      doll.appendChild(s);
    }

    const belt = el("div", "belt");
    for (const type of AllToolTypes) {
      const s = el("div", "slot");
      this.beltSlots.set(type, s);
      wireSlot(this, s, () => ({ area: "toolbelt", index: type }), () => {
        const id = this.game.toolbelt.get(type);
        return id ? { itemId: id, count: 1 } : null;
      });
      s.addEventListener("contextmenu", e => {
        e.preventDefault();
        toolbeltMenu(this, type, e.clientX, e.clientY);
      });
      belt.appendChild(s);
    }

    const pack = el("div", "pack");
    for (let i = 0; i < this.game.backpack.size; i++) {
      const s = el("div", "slot");
      const index = i;
      this.packSlots.push(s);
      wireSlot(this, s, () => ({ area: "backpack", index }), () => this.game.backpack.get(index));
      s.addEventListener("click", () => backpackClick(this, index));
      s.addEventListener("contextmenu", e => {
        e.preventDefault();
        backpackMenu(this, index, e.clientX, e.clientY);
      });
      pack.appendChild(s);
    }

    return el("aside", "side",
      el("section", "panel",
        el("div", "panel-title", "Worn equipment"), doll,
        el("div", "panel-subtitle", "Toolbelt"), belt, this.gearSummary),
      el("section", "panel",
        el("div", "panel-head", this.packTitle, button("Sort", () => this.game.sortBackpack(), "btn-small")),
        pack,
        el("div", "hint", "Click to wear or use. Right-click for more. Drag between backpack, bank, equipment and toolbelt.")));
  }

  private refreshSide(): void {
    const g = this.game;
    for (const [slot, s] of this.dollSlots) {
      const st = g.equipment.getStack(slot);
      fillSlot(s, isEmpty(st) ? null : g.def(st.itemId), st, slotLabel(slot));
    }
    for (const [type, s] of this.beltSlots) {
      const id = g.toolbelt.get(type);
      fillSlot(s, g.def(id), id ? { itemId: id, count: 1 } : null, ["", "Pick", "Hatch", "Fish"][type]);
    }
    for (let i = 0; i < this.packSlots.length; i++) {
      const st = g.backpack.get(i);
      fillSlot(this.packSlots[i], isEmpty(st) ? null : g.def(st.itemId), st);
    }
    const used = g.backpack.size - g.backpack.freeSlots;
    setText(this.packTitle, `Backpack ${used}/${g.backpack.size}` + (this.bankOpen() ? "  (click to deposit)" : ""));
    const w = g.weapon;
    setText(this.gearSummary, `${CombatStyles.name(g.style)}: ${signedNum(g.toHit(g.style))} to hit, ${signedNum(g.damageBonus(g.style))} dmg`
      + `  ·  AC ${g.armorClass}  ·  HP ${g.maxHitpoints}` + (w ? "" : "  (unarmed)"));
  }

  restoreTab(): void {
    let id = "character";
    try { id = localStorage.getItem("emberfall_tab") || id; } catch { /* storage unavailable */ }
    this.show(this.tabs.some(t => t.id === id) ? id : this.tabs[0].id);
  }

  clearLog(): void {
    clear(this.log);
  }
}

function signedNum(n: number): string {
  return (n >= 0 ? "+" : "") + n;
}

function xpFor(level: number): number {
  return XpTable.xpForLevel(level);
}
