import { ChallengeDef, describeReward } from "../../core/challenges";
import type { App, Tab } from "../app";
import { Bar, button, el, fmt, setText, toggle } from "../dom";

type Filter = "ready" | "open" | "done" | "all";

interface Card {
  def: ChallengeDef;
  root: HTMLElement;
  bar: Bar;
  claim: HTMLButtonElement;
}

/** Skill milestones, combat feats and adventure goals, each with a reward to claim. */
export class ChallengesTab implements Tab {
  readonly id = "challenges";
  readonly label = "Challenges";
  readonly root = el("section", "challenges-tab");
  private readonly cards: Card[] = [];
  private readonly sections = new Map<string, HTMLElement>();
  private readonly summary = el("div", "points-label");
  private readonly claimAll: HTMLButtonElement;
  private filter: Filter = "ready";
  private readonly filterButtons = new Map<Filter, HTMLButtonElement>();
  private category = "All";
  private readonly categoryButtons = new Map<string, HTMLButtonElement>();

  constructor(private readonly app: App) {
    const g = app.game;
    this.claimAll = button("Claim all", () => g.claimAllChallenges(), "btn-primary btn-small");
    const filters = el("div", "button-row wrap");
    for (const [f, label] of [["ready", "Ready to claim"], ["open", "In progress"], ["done", "Claimed"], ["all", "Everything"]] as [Filter, string][]) {
      const b = button(label, () => {
        this.filter = f;
        this.app.markDirty();
      }, "btn-small tab-btn");
      this.filterButtons.set(f, b);
      filters.appendChild(b);
    }
    const cats = el("div", "button-row wrap");
    for (const c of ["All", "Skills", "Combat", "Adventure"]) {
      const b = button(c, () => {
        this.category = c;
        this.app.markDirty();
      }, "btn-small tab-btn");
      this.categoryButtons.set(c, b);
      cats.appendChild(b);
    }
    this.root.appendChild(el("div", "panel",
      el("div", "panel-head", el("div", "panel-title", "Challenges"), this.summary, el("span", "grow"), this.claimAll),
      el("div", "muted", "Goals for every skill, monster and adventure. Finish one and claim its reward: gold, XP, items, and sometimes extra bank slots."),
      filters, cats));

    for (const cat of ["Skills", "Combat", "Adventure"]) {
      const grid = el("div", "card-grid");
      const section = el("div", "panel", el("div", "panel-subtitle", cat), grid);
      this.sections.set(cat, section);
      this.root.appendChild(section);
      for (const def of g.content.challenges.filter(x => x.category === cat)) {
        const card: Card = {
          def,
          root: el("div", "card challenge"),
          bar: new Bar("bar-thin"),
          claim: button("Claim", () => g.claimChallenge(def.id), "btn-primary btn-small"),
        };
        card.root.append(el("div", "card-main",
          el("div", "card-title", def.name),
          el("div", "muted", def.description),
          el("div", "reward", "Reward: " + describeReward(g.content, def.reward)),
          card.bar.root), el("div", "card-buttons", card.claim));
        this.cards.push(card);
        grid.appendChild(card.root);
      }
    }
  }

  badge(): string {
    const n = this.app.game.challengesReady;
    return n > 0 ? ` (${n}!)` : "";
  }

  refresh(): void {
    const g = this.app.game;
    const progress = g.challengeProgressAll();
    let ready = 0, claimed = 0;
    const shown = new Map<string, number>();
    for (const c of this.cards) {
      const p = progress.get(c.def.id) ?? 0;
      const done = p >= c.def.goal;
      const isClaimed = g.claimedChallenges.has(c.def.id);
      if (isClaimed) claimed++;
      else if (done) ready++;
      c.bar.set(Math.min(1, p / c.def.goal), `${fmt(p)} / ${fmt(c.def.goal)}`);
      c.claim.classList.toggle("hidden", isClaimed || !done);
      toggle(c.root, "ready", done && !isClaimed);
      toggle(c.root, "claimed", isClaimed);
      const state: Filter = isClaimed ? "done" : done ? "ready" : "open";
      const visible = (this.filter === "all" || this.filter === state) && (this.category === "All" || this.category === c.def.category);
      c.root.classList.toggle("hidden", !visible);
      if (visible) shown.set(c.def.category, (shown.get(c.def.category) ?? 0) + 1);
    }
    for (const [cat, section] of this.sections) section.classList.toggle("hidden", !shown.get(cat));
    setText(this.summary, `${claimed} of ${this.cards.length} claimed · ${ready} ready`);
    this.claimAll.disabled = ready === 0;
    for (const [f, b] of this.filterButtons) toggle(b, "selected", f === this.filter);
    for (const [c, b] of this.categoryButtons) toggle(b, "selected", c === this.category);
  }
}
