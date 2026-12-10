import { SkillId, SkillInfo, isEmpty, toolName } from "../../core/basics";
import { ContainerInfo, WorkerInfo } from "../../core/storage";
import type { App, Tab } from "../app";
import { button, clear, el, fmt, setText } from "../dom";
import { bankMenu, fillSlot, wireSlot } from "../items";

/** Ore cart, timber rack and fish creel: craft, buy, upgrade and empty them. */
export class StorageTab implements Tab {
  readonly id = "storage";
  readonly label = "Storage";
  readonly root = el("section");
  private readonly cards = new Map<SkillId, HTMLElement>();

  constructor(private readonly app: App) {
    this.root.appendChild(el("div", "panel", el("div", "panel-title", "Storage containers"),
      el("div", "muted", "While you gather a skill, its container fills first, so your backpack lasts longer. Production can use what's inside, and Deposit All on the Bank tab empties them.")));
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
      card.appendChild(el("div", "panel-title", ContainerInfo.name(skill)));
      card.appendChild(el("div", "muted", `Holds ${SkillInfo.name(skill)} output.`));
      if (c.owned) {
        const cap = g.containerCapacity(c);
        card.appendChild(el("div", null, `${ContainerInfo.tierName(c.tier)}: ${fmt(c.total)} / ${fmt(cap)}`));
        const contents = c.items.map(s => `${fmt(s.count)} ${g.def(s.itemId)?.name ?? s.itemId}`).join(", ");
        card.appendChild(el("div", "muted", contents || "Empty."));
        card.appendChild(el("div", "button-row", button("Empty to bank", () => g.emptyContainer(skill), "btn-small")));
      } else {
        card.appendChild(el("div", "muted", "You don't have one yet."));
      }
      const next = g.nextContainerTier(c);
      if (next) {
        card.appendChild(el("div", "section-title", `${c.owned ? "Upgrade to" : "Get a"} ${ContainerInfo.tierName(next.tier).toLowerCase()} ${ContainerInfo.name(skill).toLowerCase()} (holds ${next.capacity})`));
        card.appendChild(el("div", "muted", `Craft: ${next.materials.map(m => `${m.count} ${g.def(m.itemId)?.name ?? m.itemId} (have ${fmt(g.countAnywhere(m.itemId))})`).join(", ")}. Needs Smithing ${next.smithingLevel} and Woodcutting ${next.woodcuttingLevel}.`));
        const problem = g.craftContainerProblem(c);
        const craft = button("Craft", () => g.craftContainer(skill), "btn-primary");
        craft.disabled = !!problem;
        if (problem) craft.title = problem;
        const buy = button(`Buy for ${fmt(next.goldCost)} gold`, () => g.buyContainer(skill));
        buy.disabled = g.gold < next.goldCost;
        card.appendChild(el("div", "button-row", craft, buy));
      } else {
        card.appendChild(el("div", "muted", "Fully upgraded."));
      }
    }
  }
}

/** Hired miner, woodcutter and fisher. */
export class WorkersTab implements Tab {
  readonly id = "workers";
  readonly label = "Workers";
  readonly root = el("section");
  private readonly cards = new Map<SkillId, HTMLElement>();
  private readonly keys = new Map<SkillId, string>();

  constructor(private readonly app: App) {
    this.root.appendChild(el("div", "panel", el("div", "panel-title", "Workers"),
      el("div", "muted", "Workers gather into your bank at about a third of your speed for an hourly gold wage, online and offline. Give them a better tool from your backpack or bank to unlock better resources. They stop if you run out of gold or bank space.")));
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
      const w = g.getWorker(skill)!;
      // Only rebuild when something visible changed, so an open job menu isn't destroyed while workers tick.
      const key = [w.hired, w.paused, w.activityId, w.toolTier, Math.round(g.workerWagePerHour(w)), g.workerToolUpgrade(w)?.id,
        g.skills.level(skill), g.character.creationComplete, g.gold >= g.workerWagePerHour(w)].join("|");
      if (this.keys.get(skill) === key) continue;
      this.keys.set(skill, key);
      clear(card);
      card.appendChild(el("div", "panel-title", WorkerInfo.title(skill)));
      card.appendChild(el("div", "muted", `Tool tier ${w.toolTier} ${toolName(WorkerInfo.toolFor(skill))} · ${fmt(g.workerWagePerHour(w))} gold/hour`));
      if (!w.hired) {
        card.appendChild(el("div", "button-row", button("Hire", () => g.hireWorker(skill), "btn-primary")));
      } else {
        const a = g.content.activities.get(w.activityId);
        card.appendChild(el("div", null, w.paused ? "Stopped." : a ? `Working: ${a.name} (${g.workerCycleSeconds(w, a).toFixed(1)}s each)` : "Idle: pick a job."));
        const select = el("select", "select");
        select.appendChild(new Option("Choose a job...", ""));
        for (const act of g.content.activities.forSkill(skill)) {
          if (!act.isGathering) continue;
          const problem = g.workerProblem(w, act);
          const opt = new Option(act.name + (problem ? ` (${problem})` : ""), act.id);
          opt.disabled = !!problem;
          select.appendChild(opt);
        }
        select.value = w.activityId ?? "";
        select.addEventListener("change", () => g.assignWorker(skill, select.value));
        card.appendChild(select);
        const row = el("div", "button-row");
        if (w.paused) row.appendChild(button("Resume", () => g.resumeWorker(skill), "btn-primary"));
        const tool = g.workerToolUpgrade(w);
        const up = button(tool ? `Give ${tool.name}` : "Give a better tool", () => g.upgradeWorker(skill));
        up.disabled = !tool;
        row.append(up, button("Dismiss", () => g.dismissWorker(skill), "btn-danger btn-small"));
        card.appendChild(row);
      }
    }
  }
}

/** The bank: every item stacks. Click to withdraw, right-click for more, drag to reorder. */
export class BankTab implements Tab {
  readonly id = "bank";
  readonly label = "Bank";
  readonly root = el("section");
  private readonly grid = el("div", "bank-grid");
  private readonly title = el("div", "panel-title");
  private readonly search = el("input", "search");
  private slots: HTMLDivElement[] = [];
  private filter = "";

  constructor(private readonly app: App) {
    const g = app.game;
    this.search.placeholder = "Search the bank";
    this.search.addEventListener("input", () => {
      this.filter = this.search.value.trim().toLowerCase();
      this.app.markDirty();
    });
    this.root.appendChild(el("div", "panel",
      el("div", "panel-head", this.title, this.search, el("span", "grow"),
        button("Deposit all", () => g.depositAll(), "btn-small"), button("Sort", () => g.sortBank(), "btn-small")),
      el("div", "muted", "Click an item to withdraw it. Right-click to withdraw some, wear it or sell it. With the bank open, clicking backpack items deposits them."),
      this.grid));
  }

  refresh(): void {
    const g = this.app.game;
    const n = g.bank.usedSlots;
    setText(this.title, `Bank ${n} / ${g.bank.capacity}`);
    while (this.slots.length < n) {
      const index = this.slots.length;
      const s = el("div", "slot");
      wireSlot(this.app, s, () => ({ area: "bank", index }), () => (index < g.bank.usedSlots ? g.bank.get(index) : null));
      s.addEventListener("click", () => {
        if (index < g.bank.usedSlots) g.withdraw(index, g.bank.get(index).count);
      });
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
