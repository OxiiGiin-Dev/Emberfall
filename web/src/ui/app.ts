// The app shell: top bar, tab navigation, the side column (equipment, toolbelt, storage boxes) and the message log.
import { AllToolTypes, EquipSlot, SkillId, ToolType, XpTable, isEmpty, slotLabel } from "../core/basics";
import { ContainerInfo } from "../core/storage";
import { CombatStyles } from "../core/combat";
import type { EmberfallGame } from "../core/game";
import { TutorialSteps } from "../core/tutorial";
import { Bar, button, clear, el, fmt, setText, toggle, tooltip } from "./dom";
import {
  UiContext, equipmentMenu, fillSlot, itemTooltip, slotElement, toolbeltMenu, wireSlot,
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

  // side column
  private readonly dollSlots = new Map<EquipSlot, HTMLDivElement>();
  private readonly beltSlots = new Map<ToolType, HTMLDivElement>();
  private readonly boxViews: { skill: SkillId; title: HTMLElement; bar: Bar; items: HTMLElement; key: string; bank: HTMLButtonElement }[] = [];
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

    this.nav = el("nav", "nav");
    this.main = el("main", "main", this.tutorialBar);
    this.main.addEventListener("click", e => this.onTitleClick(e));
    this.root = el("div", "app",
      this.buildTopBar(),
      el("div", "body", this.nav, this.main, this.buildSide()),
      this.log);

    game.onMessage.on(text => this.addLog(text, "msg"));
  }

  private navGroup = "";

  /** Adds a tab; a new group name starts a heading in the nav. */
  addTab(tab: Tab, group = ""): void {
    if (group && group !== this.navGroup) {
      this.navGroup = group;
      this.nav.appendChild(el("div", "nav-group", group));
    }
    this.tabs.push(tab);
    const b = button(tab.label, () => this.show(tab.id), "nav-btn");
    this.navButtons.set(tab.id, b);
    this.nav.appendChild(b);
    tab.root.classList.add("tab", "hidden");
    this.main.appendChild(tab.root);
  }

  openAltar(): void {
    const skills = this.tabs.find(t => t.id === "skills") as (Tab & { selectSkill?(s: SkillId): void }) | undefined;
    skills?.selectSkill?.(SkillId.Sigilcraft);
    this.show("skills");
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

  private readonly tutorialBar = el("div", "panel tutorial-bar hidden");
  private tutorialKey = "";

  private refreshTutorial(): void {
    const g = this.game;
    const step = g.tutorialStep;
    const key = step ? step.id : "";
    if (key === this.tutorialKey) return;
    this.tutorialKey = key;
    toggle(this.tutorialBar, "hidden", !step);
    if (!step) return;
    const index = TutorialSteps.indexOf(step);
    const reward = [step.gold ? `${step.gold} gold` : "", ...step.items.map(i => `${i.count} ${g.def(i.itemId)?.name.toLowerCase() ?? i.itemId}`)].filter(x => x).join(", ");
    this.tutorialBar.replaceChildren(
      el("div", "panel-head",
        el("div", "panel-title", `Getting started ${index + 1}/${TutorialSteps.length}: ${step.title}`),
        el("span", "muted grow", reward ? `Reward: ${reward}` : ""),
        button("Show me", () => this.show(step.tab), "btn-small"),
        button("Skip the tutorial", () => g.dismissTutorial(), "btn-small")),
      el("div", "muted", step.hint));
  }

  private refresh(): void {
    const g = this.game;
    this.refreshTutorial();
    setText(this.nameLabel, `${g.character.name} - Level ${g.character.level}`);
    setText(this.goldLabel, fmt(g.gold) + " gold");
    for (const tab of this.tabs) {
      const b = this.navButtons.get(tab.id)!;
      setText(b, tab.label + (tab.badge ? tab.badge() : ""));
    }
    this.refreshSide();
    this.current?.refresh();
    if (this.current) this.applyCollapsed(this.current);
  }

  /** Panels you've folded away (by tab and title), remembered between visits. */
  private readonly collapsed: Set<string> = (() => {
    try { return new Set<string>(JSON.parse(localStorage.getItem("emberfall_collapsed") ?? "[]")); } catch { return new Set<string>(); }
  })();

  private panelKey(tab: Tab, panel: Element): string {
    const title = panel.querySelector(":scope > .panel-title, :scope > .panel-head > .panel-title");
    return title ? `${tab.id}:${(title.textContent ?? "").replace(/[0-9,]+/g, "#").slice(0, 40)}` : "";
  }

  private applyCollapsed(tab: Tab): void {
    for (const p of tab.root.querySelectorAll(".panel")) {
      const key = this.panelKey(tab, p);
      if (key) p.classList.toggle("collapsed", this.collapsed.has(key));
    }
  }

  /** Tap a panel's title to fold it away or open it again. */
  private onTitleClick(e: Event): void {
    const title = (e.target as HTMLElement).closest(".panel-title");
    const panel = title?.closest(".panel");
    if (!title || !panel || !this.current) return;
    const key = this.panelKey(this.current, panel);
    if (!key) return;
    if (this.collapsed.has(key)) this.collapsed.delete(key);
    else this.collapsed.add(key);
    try { localStorage.setItem("emberfall_collapsed", JSON.stringify([...this.collapsed])); } catch { /* storage unavailable */ }
    panel.classList.toggle("collapsed", this.collapsed.has(key));
  }

  private frame(): void {
    const g = this.game;
    const c = g.character;
    const lvl = c.level;
    const start = xpFor(lvl), end = xpFor(lvl + 1);
    this.charBar.set(lvl >= 99 ? 1 : (c.xp - start) / (end - start), `${fmt(c.xp - start)} / ${fmt(end - start)} xp`);
    if (g.currentActivity && g.gatheringPaused) {
      setText(this.activityLabel, `${g.currentActivity.name}: ${g.pauseReason ?? "paused."}`);
      this.activityBar.set(1, "");
    } else if (g.currentActivity && g.stunSeconds > 0) {
      setText(this.activityLabel, `${g.currentActivity.name}: stunned! (${Math.ceil(g.stunSeconds)}s)`);
      this.activityBar.set(g.activityProgress, "");
    } else if (g.currentActivity) {
      const fail = g.failChance(g.currentActivity);
      setText(this.activityLabel, `${g.currentActivity.name}  (${(g.cycleSeconds(g.currentActivity)).toFixed(1)}s each${fail > 0 ? `, ${Math.round(fail * 100)}% fail` : ""})`);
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
        menu));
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
        if (!this.game.equipment.isEmpty(slot)) this.game.unequip(slot);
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

    const boxes = el("div", "boxes");
    for (const skill of ContainerInfo.skills) {
      const v = {
        skill, title: el("div", "box-title"), bar: new Bar("bar-box"), items: el("div", "box-items"), key: "",
        bank: button("Bank", () => this.game.emptyContainer(skill), "btn-small"),
      };
      this.boxViews.push(v);
      boxes.appendChild(el("div", "box", el("div", "box-head", v.title, v.bank), v.bar.root, v.items));
    }

    return el("aside", "side",
      el("section", "panel",
        el("div", "panel-title", "Worn equipment"), doll,
        el("div", "panel-subtitle", "Toolbelt"), belt, this.gearSummary),
      el("section", "panel",
        el("div", "panel-head", el("div", "panel-title", "Storage boxes"), button("Bank all", () => this.game.depositAll(), "btn-small")),
        boxes,
        el("div", "hint", "Gathering fills these. When one is full, gathering pauses until you bank it. Everything else goes straight to your bank.")));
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
    for (const v of this.boxViews) {
      const c = g.getContainer(v.skill)!;
      const cap = g.containerCapacity(c);
      setText(v.title, `${ContainerInfo.name(v.skill)} · tier ${c.tier}`);
      v.bar.set(cap > 0 ? c.total / cap : 0, `${fmt(c.total)} / ${fmt(cap)}`);
      toggle(v.bar.root, "full", g.containerFull(c));
      v.bank.disabled = c.total === 0;
      const key = c.items.map(st => st.itemId + ":" + st.count).join(",");
      if (key !== v.key) {
        v.key = key;
        clear(v.items);
        for (const st of c.items) {
          const def = g.def(st.itemId);
          const slot = slotElement(def, st);
          if (def) tooltip(slot, () => itemTooltip(g, def, st.count));
          v.items.appendChild(slot);
        }
      }
    }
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
