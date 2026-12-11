import { SkillId, SkillInfo } from "../../core/basics";
import type { EmberfallGame } from "../../core/game";
import { Familiars, familiarMaxHp, pouchId } from "../../core/summoning";
import type { App, Tab } from "../app";
import { Bar, button, el, fmt } from "../dom";

/** Summoning: your familiar, the pouches you have, and what each familiar does. */
export class SummoningTab implements Tab {
  readonly id = "summoning";
  readonly label = "Summoning";
  readonly root = el("section", "summoning-tab");
  private key = "";
  private readonly timeBar = new Bar("bar-xp");

  constructor(private readonly app: App) {}

  badge(): string {
    const f = this.app.game.familiar;
    return f ? ` (${Math.ceil(f.left / 60)}m)` : "";
  }

  refresh(): void {
    const g = this.app.game;
    const f = g.familiar;
    const key = [f?.id, f?.down, f ? Math.ceil(f.hp) : 0, g.autoResummon, g.autoRevive, g.pendingRevive, g.skills.level(SkillId.Summoning),
      Familiars.map(x => g.countAnywhere(pouchId(x.id))).join(), g.countAnywhere("spirit_shard"), g.inCombat].join("|");
    if (key === this.key) return;
    this.key = key;
    this.root.replaceChildren(this.current(g), this.list(g));
  }

  frame(): void {
    const f = this.app.game.familiar;
    const d = this.app.game.familiarDef(f?.id);
    if (f && d) this.timeBar.set(f.left / (d.minutes * 60), `${Math.floor(f.left / 60)}:${String(Math.floor(f.left % 60)).padStart(2, "0")} left`);
  }

  private current(g: EmberfallGame): HTMLElement {
    const f = g.familiar;
    const d = g.familiarDef(f?.id);
    const toggle = (label: string, on: boolean, set: (v: boolean) => void) => {
      const box = el("input");
      box.type = "checkbox";
      box.checked = on;
      box.addEventListener("change", () => set(box.checked));
      return el("label", "muted", box, " " + label);
    };
    return el("div", "panel",
      el("div", "panel-head", el("div", "panel-title", f && d ? `Your familiar: ${d.name}` : "No familiar"),
        el("span", "muted", `Summoning ${g.skills.level(SkillId.Summoning)} · ${fmt(g.countAnywhere("spirit_shard"))} spirit shards`)),
      f && d ? el("div", "",
        this.timeBar.root,
        el("div", "io", d.role === "skill" ? `Helps with ${d.skills!.map(s => SkillInfo.name(s)).join(", ")}.` : `${d.role[0].toUpperCase() + d.role.slice(1)} · ${f.down ? "knocked out" : `${f.hp}/${familiarMaxHp(d)} HP`}`),
        el("div", "muted", d.description),
        el("div", "button-row",
          f.down ? button(g.pendingRevive ? "Reviving next turn" : "Revive (your next turn)", () => g.reviveFamiliar(), "btn-small") : null,
          button("Dismiss", () => g.dismissFamiliar(), "btn-small")))
        : el("div", "muted", "Summon a familiar from a pouch below. Infuse pouches on the Skills tab (Summoning): a charm from monsters, spirit shards from a market and an ingredient."),
      toggle("When its time runs out, summon another of the same from my pouches", g.autoResummon, v => g.setAutoResummon(v)),
      toggle("Spend my turn reviving a knocked-out familiar automatically", g.autoRevive, v => g.setAutoRevive(v)),
      el("div", "button-row", button("Infuse pouches (Skills tab)", () => this.app.show("skills"), "btn-small")));
  }

  private list(g: EmberfallGame): HTMLElement {
    const grid = el("div", "card-grid");
    const lvl = g.skills.level(SkillId.Summoning);
    for (const d of Familiars) {
      const have = g.countAnywhere(pouchId(d.id));
      const b = button(`Summon (${fmt(have)} pouches)`, () => g.summon(d.id), "btn-small");
      b.disabled = !!g.summonProblem(d.id) || g.familiar?.id === d.id;
      grid.append(el("div", "card" + (g.familiar?.id === d.id ? " active" : lvl < d.level ? " locked" : ""),
        el("div", "card-main",
          el("div", "card-title", `${d.name} (Summoning ${d.level})`),
          el("div", "muted", d.description),
          el("div", "io", `${d.role === "skill" ? "Skilling" : "Combat: " + d.role} · ${d.minutes} minutes · pouch: ${g.def(d.charm)?.name}, ${d.shards} spirit shards, ${g.def(d.secondary)?.name}`)),
        el("div", "card-buttons", b)));
    }
    return el("div", "panel", el("div", "panel-title", "Familiars"), grid);
  }
}
