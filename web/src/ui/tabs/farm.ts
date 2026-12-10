import { SkillId } from "../../core/basics";
import { PatchTypes } from "../../core/expansion";
import { formatDuration } from "../../core/game";
import type { App, Tab } from "../app";
import { Bar, button, el, fmt, setText, toggle } from "../dom";

interface PatchView {
  index: number;
  root: HTMLElement;
  status: HTMLElement;
  bar: Bar;
  select: HTMLSelectElement;
  plant: HTMLButtonElement;
  harvest: HTMLButtonElement;
  clear: HTMLButtonElement;
  auto: HTMLInputElement;
  optionsKey: string;
  lock: HTMLElement;
}

/** Farm patches (allotments, herbs, trees) and the seed merchant. */
export class FarmTab implements Tab {
  readonly id = "farm";
  readonly label = "Farm";
  readonly root = el("section", "farm-tab");
  private readonly views: PatchView[] = [];
  private readonly info = el("div", "muted");
  private readonly merchant = el("div", "card-grid");
  private readonly merchantRows: { id: string; owned: HTMLElement; buy1: HTMLButtonElement; buy10: HTMLButtonElement }[] = [];

  constructor(private readonly app: App) {
    const g = app.game;
    this.root.appendChild(el("div", "panel", el("div", "panel-title", "Farm"),
      el("div", "muted", "Plant seeds, cuttings and saplings from your bank. They grow in real time, even while you're away; when they're ready, harvest them into the bank. "
        + "You start with two vegetable patches; herb patches, fruit bushes, tree patches and fruit trees open as your Farming level rises. "
        + "Some crops come up diseased and give nothing, less often as you level. With auto on, a ready patch harvests itself and replants if you have another seed."),
      this.info));

    const grid = el("div", "card-grid");
    g.patches.forEach((p, index) => {
      const v: PatchView = {
        index,
        root: el("div", "panel patch"),
        status: el("div", "patch-status"),
        bar: new Bar("bar-activity"),
        select: el("select", "select"),
        plant: button("Plant", () => this.plant(v), "btn-primary btn-small"),
        harvest: button("Harvest", () => g.harvest(index), "btn-primary btn-small"),
        clear: button("Pull up", () => g.clearPatch(index), "btn-small btn-danger"),
        auto: el("input"),
        optionsKey: "",
        lock: el("div", "note bad"),
      };
      v.auto.type = "checkbox";
      v.auto.addEventListener("change", () => g.setPatchAuto(index, v.auto.checked));
      v.root.append(
        el("div", "panel-head", el("div", "panel-title", `${PatchTypes.name(p.type)} ${this.numberOf(index)}`)),
        v.lock, v.status, v.bar.root, v.select,
        el("div", "button-row", v.plant, v.harvest, v.clear, el("label", "muted", v.auto, " Auto")));
      this.views.push(v);
      grid.appendChild(v.root);
    });
    this.root.appendChild(grid);

    for (const sd of g.content.seeds.filter(x => x.price > 0)) {
      const owned = el("div", "muted");
      const buy1 = button(`Buy 1 (${fmt(sd.price)}g)`, () => g.buySeeds(sd.id, 1), "btn-small");
      const buy10 = button(`Buy 10 (${fmt(sd.price * 10)}g)`, () => g.buySeeds(sd.id, 10), "btn-small");
      this.merchantRows.push({ id: sd.id, owned, buy1, buy10 });
      this.merchant.appendChild(el("div", "card", el("div", "card-main",
        el("div", "card-title", sd.name), el("div", "muted", `${PatchTypes.name(sd.type)} · Farming ${sd.level} · grows in ${formatDuration(sd.growSeconds)}`), owned),
        el("div", "card-buttons", buy1, buy10)));
    }
    this.root.appendChild(el("div", "panel", el("div", "panel-title", "Seed merchant"),
      el("div", "muted", "The rarer seeds and saplings aren't sold: they come from monsters, bosses and Thieving."), this.merchant));
  }

  private numberOf(index: number): number {
    const p = this.app.game.patches[index];
    return this.app.game.patches.slice(0, index + 1).filter(x => x.type === p.type).length;
  }

  private plant(v: PatchView): void {
    if (v.select.value) this.app.game.plant(v.index, v.select.value);
  }

  badge(): string {
    const n = this.app.game.patches.filter(p => this.app.game.isPatchReady(p) && !p.auto).length;
    return n > 0 ? ` (${n}!)` : "";
  }

  refresh(): void {
    const g = this.app.game;
    const lvl = g.skills.level(SkillId.Farming);
    setText(this.info, `Farming level ${lvl}. Growth speed ${Math.round(g.farmingSpeed * 100)}% (Luck and Agility help).`);
    for (const v of this.views) {
      const p = g.patches[v.index];
      const seeds = g.seedsFor(p.type).filter(sd => g.bank.count(sd.id) > 0);
      const key = seeds.map(sd => sd.id + ":" + g.bank.count(sd.id)).join(",") + "|" + lvl;
      if (key !== v.optionsKey) {
        v.optionsKey = key;
        const keep = v.select.value;
        v.select.replaceChildren(...(seeds.length === 0
          ? [new Option(`No ${PatchTypes.seedWord(p.type)} for this patch in your bank`, "")]
          : seeds.map(sd => new Option(`${sd.name} x${fmt(g.bank.count(sd.id))} (Farming ${sd.level}${lvl < sd.level ? ", too low" : ""})`, sd.id))));
        if (seeds.some(sd => sd.id === keep)) v.select.value = keep;
      }
      const growing = !!p.seedId;
      const ready = g.isPatchReady(p);
      const locked = !g.isPatchUnlocked(p);
      setText(v.lock, locked ? `Opens at Farming ${p.unlockLevel}.` : "");
      toggle(v.root, "locked", locked);
      for (const e of [v.status, v.bar.root, v.select, v.plant.parentElement!]) e.classList.toggle("hidden", locked);
      v.select.classList.toggle("hidden", growing);
      v.plant.classList.toggle("hidden", growing);
      v.plant.disabled = !v.select.value || !!g.plantProblem(v.index, v.select.value);
      v.harvest.classList.toggle("hidden", !ready);
      v.clear.classList.toggle("hidden", !growing || ready);
      v.auto.checked = p.auto;
      toggle(v.root, "ready", ready);
      toggle(v.root, "active", growing && !ready);
    }
    for (const r of this.merchantRows) {
      const sd = g.seedDef(r.id)!;
      setText(r.owned, `You have ${fmt(g.bank.count(r.id))}`);
      r.buy1.disabled = g.gold < sd.price;
      r.buy10.disabled = g.gold < sd.price * 10;
    }
    this.frame();
  }

  frame(): void {
    const g = this.app.game;
    for (const v of this.views) {
      const p = g.patches[v.index];
      const seed = g.seedDef(p.seedId);
      if (!seed) {
        setText(v.status, "Empty.");
        v.bar.set(0, "");
        continue;
      }
      const product = g.def(seed.product)?.name ?? seed.product;
      if (g.isPatchReady(p)) {
        setText(v.status, `${product}: ready to harvest! (${Math.round(g.diseaseChance(seed) * 100)}% disease chance)`);
        v.bar.set(1, "Ready");
      } else {
        setText(v.status, `Growing ${product}.`);
        v.bar.set(1 - p.growLeft / seed.growSeconds, formatDuration(g.patchSecondsLeft(p)) + " left");
      }
    }
  }
}
