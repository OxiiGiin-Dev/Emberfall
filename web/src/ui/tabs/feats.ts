import { FeatCategories, FeatDef, FeatInfo } from "../../core/feats";
import type { App, Tab } from "../app";
import { button, el, fmt, setText, toggle } from "../dom";

interface FeatCard {
  def: FeatDef;
  root: HTMLElement;
  reqs: HTMLElement;
  status: HTMLElement;
  take: HTMLButtonElement;
  retrain: HTMLButtonElement;
}

type Filter = "all" | "available" | "taken";

/** Every feat by category, with prerequisites, what it does and a button to take it. */
export class FeatsTab implements Tab {
  readonly id = "feats";
  readonly label = "Feats";
  readonly root = el("section", "feats-tab");
  private readonly cards: FeatCard[] = [];
  private readonly sections: { root: HTMLElement; cards: FeatCard[] }[] = [];
  private readonly picks = el("div", "points-label");
  private readonly next = el("div", "muted");
  private readonly taken = el("div", "feat-taken");
  private filter: Filter = "all";
  private readonly filterButtons = new Map<Filter, HTMLButtonElement>();

  constructor(private readonly app: App) {
    const g = app.game;
    const filters = el("div", "button-row");
    for (const [f, label] of [["all", "All feats"], ["available", "Can take now"], ["taken", "Taken"]] as [Filter, string][]) {
      const b = button(label, () => {
        this.filter = f;
        this.app.markDirty();
      }, "btn-small");
      this.filterButtons.set(f, b);
      filters.appendChild(b);
    }
    this.root.appendChild(el("div", "panel",
      el("div", "panel-head", el("div", "panel-title", "Feats"), this.picks),
      el("div", "muted", "You choose a feat when you create your character, another every 5 character levels, and one for each boss quest you finish. "
        + "Feats with an ability are used automatically in combat; you can switch any of them to manual on the Combat tab."),
      this.next, this.taken, filters));

    for (const cat of FeatCategories.all) {
      const grid = el("div", "card-grid");
      const section = el("div", "panel", el("div", "panel-subtitle", FeatCategories.name(cat)), grid);
      const cards: FeatCard[] = [];
      for (const def of g.content.feats.all.filter(f => f.category === cat)) {
        const card: FeatCard = {
          def,
          root: el("div", "feat-card"),
          reqs: el("div", "feat-reqs"),
          status: el("div", "note"),
          take: button("Take feat", () => g.takeFeat(def.id), "btn-primary btn-small"),
          retrain: button("Retrain", () => this.retrain(def), "btn-small"),
        };
        card.root.append(
          el("div", "card-title", def.name, def.activeSkillId ? el("span", "ability-tag", "Ability") : null),
          el("div", "muted feat-flavour", def.flavour),
          el("ul", "feat-effects", ...FeatInfo.effects(def).map(line => el("li", null, line))),
          card.reqs, card.status,
          el("div", "button-row", card.take, card.retrain));
        cards.push(card);
        this.cards.push(card);
        grid.appendChild(card.root);
      }
      this.sections.push({ root: section, cards });
      this.root.appendChild(section);
    }
  }

  private retrain(def: FeatDef): void {
    const g = this.app.game;
    // Two clicks: the first asks, the second confirms.
    const card = this.cards.find(c => c.def === def)!;
    if (card.retrain.dataset.confirm !== "1") {
      card.retrain.dataset.confirm = "1";
      setText(card.retrain, `Confirm: ${fmt(g.featRetrainCost)} gold`);
      return;
    }
    card.retrain.dataset.confirm = "";
    g.retrainFeat(def.id);
  }

  badge(): string {
    const n = this.app.game.featPicksLeft;
    return n > 0 ? ` (${n})` : "";
  }

  refresh(): void {
    const g = this.app.game;
    const left = g.featPicksLeft;
    setText(this.picks, left > 0 ? `${left} feat${left > 1 ? "s" : ""} to choose` : "No feats to choose right now");
    toggle(this.picks, "muted", left === 0);
    const next = g.nextFeatLevel;
    setText(this.next, (next > 0 ? `Next feat at character level ${next} (you're level ${g.character.level}). ` : "")
      + `Retraining a feat costs ${fmt(g.featRetrainCost)} gold.`);
    const names = g.feats.taken.map(id => g.content.feats.get(id)!.name);
    setText(this.taken, names.length > 0 ? `Your feats: ${names.join(", ")}.` : "You haven't taken any feats yet.");
    for (const [f, b] of this.filterButtons) toggle(b, "selected", f === this.filter);

    for (const c of this.cards) {
      const has = g.feats.hasFeat(c.def.id);
      const problem = g.featProblem(c.def.id);
      const reqs = g.featRequirements(c.def);
      c.reqs.replaceChildren(...(reqs.length === 0
        ? [el("span", "req met", "No prerequisites")]
        : [el("span", "muted", "Needs: "), ...reqs.map(r => el("span", "req " + (r.met ? "met" : "unmet"), r.text))]));
      const unmet = reqs.some(r => !r.met);
      toggle(c.root, "taken", has);
      toggle(c.root, "unmet", !has && unmet);
      toggle(c.root, "ready", !has && !problem);
      setText(c.status, has ? "Taken." : "");
      c.take.classList.toggle("hidden", has);
      c.take.disabled = !!problem;
      c.take.title = problem ?? "";
      c.retrain.classList.toggle("hidden", !has);
      if (c.retrain.dataset.confirm !== "1") setText(c.retrain, "Retrain");
      const visible = this.filter === "all" || (this.filter === "taken" ? has : !problem);
      c.root.classList.toggle("hidden", !visible);
    }
    for (const s of this.sections) s.root.classList.toggle("hidden", !s.cards.some(c => !c.root.classList.contains("hidden")));
  }
}
