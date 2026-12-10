import { SkillId, SkillInfo, isEmpty, toolName } from "../../core/basics";
import { ContainerInfo, WorkerInfo } from "../../core/storage";
import { Bank } from "../../core/containers";
import type { App, Tab } from "../app";
import { button, clear, el, fmt, setText } from "../dom";
import { bankClick, bankMenu, fillSlot, wireSlot } from "../items";

/** Ore cart, timber rack and fish creel: bank them and craft upgrades. */
export class StorageTab implements Tab {
  readonly id = "storage";
  readonly label = "Storage";
  readonly root = el("section");
  private readonly cards = new Map<SkillId, HTMLElement>();

  constructor(private readonly app: App) {
    this.root.appendChild(el("div", "panel", el("div", "panel-title", "Storage boxes"),
      el("div", "muted", "Each gathering skill has a storage box, and everything you gather goes into it. "
        + "When a box is full, gathering pauses until you bank it. Production can use what's inside. "
        + `Boxes have ${ContainerInfo.MaxTier} tiers; every upgrade is crafted from logs and ingots (they can't be bought).`)));
    const grid = el("div", "card-grid");
    for (const s of ContainerInfo.skills) {
      const card = el("div", "panel");
      this.cards.set(s, card);
      grid.appendChild(card);
    }
    this.root.appendChild(grid);
  }

  refresh(): void {
    const g = this.app.game;
    for (const [skill, card] of this.cards) {
      const c = g.getContainer(skill)!;
      clear(card);
      const cap = g.containerCapacity(c);
      card.appendChild(el("div", "panel-head", el("div", "panel-title", ContainerInfo.name(skill)),
        el("span", "region-levels", `Tier ${c.tier} of ${ContainerInfo.MaxTier}`)));
      card.appendChild(el("div", null, `${ContainerInfo.tierName(c.tier)} ${ContainerInfo.name(skill).toLowerCase()}: ${fmt(c.total)} / ${fmt(cap)}${g.containerFull(c) ? " (full)" : ""}`));
      const contents = c.items.map(s => `${fmt(s.count)} ${g.def(s.itemId)?.name ?? s.itemId}`).join(", ");
      card.appendChild(el("div", "muted", contents || "Empty."));
      const bank = button("Bank it", () => g.emptyContainer(skill), "btn-small");
      bank.disabled = c.total === 0;
      card.appendChild(el("div", "button-row", bank));
      const next = g.nextContainerTier(c);
      if (next) {
        card.appendChild(el("div", "section-title", `Upgrade to tier ${next.tier}: ${ContainerInfo.tierName(next.tier).toLowerCase()} (holds ${next.capacity})`));
        card.appendChild(el("div", "muted", `Materials: ${next.materials.map(m => `${m.count} ${g.def(m.itemId)?.name.toLowerCase() ?? m.itemId} (have ${fmt(g.countAnywhere(m.itemId))})`).join(", ")}. Needs Smithing ${next.smithingLevel} and Woodcutting ${next.woodcuttingLevel}.`));
        const problem = g.craftContainerProblem(c);
        const craft = button("Craft upgrade", () => g.craftContainer(skill), "btn-primary");
        craft.disabled = !!problem;
        if (problem) craft.title = problem;
        card.appendChild(el("div", "button-row", craft, problem ? el("span", "note bad", problem) : null));
      } else {
        card.appendChild(el("div", "note", "Fully upgraded."));
      }
    }
  }
}

/** Hired miners, woodcutters, fishers and trappers in every region. */
export class WorkersTab implements Tab {
  readonly id = "workers";
  readonly label = "Workers";
  readonly root = el("section");
  private readonly cards = new Map<string, HTMLElement>();
  private readonly keys = new Map<string, string>();
  private readonly summary = el("div", "muted");

  constructor(private readonly app: App) {
    const g = app.game;
    this.root.appendChild(el("div", "panel", el("div", "panel-title", "Workers"),
      el("div", "muted", "Workers gather into your bank for an hourly wage, online and offline, wherever you are. Each region has its own miner, woodcutter, fisher and trapper: "
        + "the further along the road, the faster they work and the more they cost. They can only gather what their region has, and only what you know how to do yourself. "
        + "They stop if you run out of gold or bank space."), this.summary));
    for (const r of g.content.regions.all) {
      const grid = el("div", "card-grid");
      for (const w of g.workers.filter(x => x.regionId === r.id)) {
        const card = el("div", "panel worker-card");
        this.cards.set(w.id, card);
        grid.appendChild(card);
      }
      this.root.appendChild(el("div", "panel region-workers",
        el("div", "panel-head", el("div", "panel-title", r.name),
          el("span", "region-levels", `Speed ${Math.round(WorkerInfo.speed(r.index) * 100)}% · ${fmt(WorkerInfo.wagePerHour(r.index))} gold/hr · tools up to tier ${WorkerInfo.toolTier(r.index)}`)),
        grid));
    }
  }

  badge(): string {
    const n = this.app.game.hiredWorkers.length;
    return n > 0 ? ` (${n})` : "";
  }

  refresh(): void {
    const g = this.app.game;
    const hired = g.hiredWorkers;
    const wages = hired.filter(w => !w.paused).reduce((t, w) => t + g.workerWagePerHour(w), 0);
    setText(this.summary, hired.length ? `${hired.length} hired, costing ${fmt(wages)} gold an hour.` : "Nobody hired yet.");
    for (const w of g.workers) {
      const card = this.cards.get(w.id)!;
      const options = g.workerActivities(w);
      const key = [w.hired, w.paused, w.activityId, g.hireProblem(w), options.map(a => a.id + (g.workerProblem(w, a) ? "x" : "")).join(","), Math.floor(g.gold / 100)].join("|");
      if (this.keys.get(w.id) === key) continue;
      this.keys.set(w.id, key);
      clear(card);
      card.appendChild(el("div", "panel-title", `${WorkerInfo.title(w.skill)} (${SkillInfo.name(w.skill)})`));
      if (!w.hired) {
        const problem = g.hireProblem(w);
        const hire = button(`Hire (${fmt(g.workerWagePerHour(w))} gold/hr)`, () => g.hireWorker(w.regionId, w.skill), "btn-primary");
        hire.disabled = !!problem;
        card.append(el("div", "muted", `Can gather: ${options.map(a => a.name.toLowerCase()).join(", ") || "nothing yet"}.`),
          el("div", "button-row", hire));
        if (problem) card.append(el("div", "note bad", problem));
        continue;
      }
      const a = g.content.activities.get(w.activityId);
      const perHour = a ? 3600 / g.workerCycleSeconds(w, a) : 0;
      card.append(el("div", w.paused ? "note bad" : "note", w.paused ? "Stopped. Make room in the bank or earn gold, then resume." : a ? `${a.name}: about ${fmt(perHour)} an hour.` : "Idle."));
      const select = el("select", "select");
      for (const opt of options) {
        const o = new Option(opt.name + (g.workerProblem(w, opt) ? ` (${SkillInfo.name(opt.skill)} ${opt.level})` : ""), opt.id);
        o.disabled = !!g.workerProblem(w, opt);
        select.add(o);
      }
      if (w.activityId) select.value = w.activityId;
      select.addEventListener("change", () => g.assignWorker(w.regionId, w.skill, select.value));
      card.append(select, el("div", "button-row",
        w.paused ? button("Resume", () => g.resumeWorker(w.regionId, w.skill), "btn-primary btn-small") : null,
        button("Dismiss", () => g.dismissWorker(w.regionId, w.skill), "btn-danger btn-small")));
    }
  }
}

/** The bank: every item stacks. Click to wear, right-click for more, drag to reorder. */
export class BankTab implements Tab {
  readonly id = "bank";
  readonly label = "Bank";
  readonly root = el("section");
  private readonly grid = el("div", "bank-grid");
  private readonly title = el("div", "panel-title");
  private readonly search = el("input", "search");
  private slots: HTMLDivElement[] = [];
  private filter = "";
  private readonly buySpace: HTMLButtonElement;

  constructor(private readonly app: App) {
    const g = app.game;
    this.buySpace = button("Buy 10 slots", () => g.buyBankSpace(), "btn-primary btn-small");
    this.search.placeholder = "Search the bank";
    this.search.addEventListener("input", () => {
      this.filter = this.search.value.trim().toLowerCase();
      this.app.markDirty();
    });
    this.root.appendChild(el("div", "panel",
      el("div", "panel-head", this.title, this.search, el("span", "grow"),
        button("Bank all boxes", () => g.depositAll(), "btn-small"), button("Sort", () => g.sortBank(), "btn-small"), this.buySpace),
      el("div", "muted", `Everything you own lives here. Each slot holds one stack of up to ${Bank.StackLimit.toLocaleString("en-US")}; more spills into another slot. Sorting merges partial stacks. `
        + "Click gear to wear it, a tool to put it on your toolbelt, or a potion to drink it. Right-click to sell or examine. Drag to reorder, or onto your equipment. Food is eaten from here in combat."),
      this.grid));
  }

  refresh(): void {
    const g = this.app.game;
    const n = g.bank.usedSlots;
    setText(this.title, `Bank ${n} / ${g.bank.capacity}`);
    const full = g.bank.capacity >= Bank.MaxCapacity;
    setText(this.buySpace, full ? "Bank at its largest" : `Buy 10 slots (${fmt(g.bankSpaceCost)} gold)`);
    this.buySpace.disabled = full || g.gold < g.bankSpaceCost;
    while (this.slots.length < n) {
      const index = this.slots.length;
      const s = el("div", "slot");
      wireSlot(this.app, s, () => ({ area: "bank", index }), () => (index < g.bank.usedSlots ? g.bank.get(index) : null));
      s.addEventListener("click", () => bankClick(this.app, index));
      s.addEventListener("contextmenu", e => {
        e.preventDefault();
        bankMenu(this.app, index, e.clientX, e.clientY);
      });
      this.slots.push(s);
      this.grid.appendChild(s);
    }
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (i >= n) {
        slot.classList.add("hidden");
        continue;
      }
      const st = g.bank.get(i);
      const def = isEmpty(st) ? null : g.def(st.itemId);
      fillSlot(slot, def, st);
      const match = !this.filter || (def?.name.toLowerCase().includes(this.filter) ?? false);
      slot.classList.toggle("hidden", !match);
    }
  }
}
