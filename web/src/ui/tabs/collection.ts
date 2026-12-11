import { SkillInfo } from "../../core/basics";
import { isUniqueText } from "../../core/dnd";
import { Dungeons } from "../../core/dungeons";
import type { EmberfallGame } from "../../core/game";
import { Pets, describePetSource } from "../../core/pets";
import type { App, Tab } from "../app";
import { el, fmt } from "../dom";

/** Collection log: every boss and its uniques, dungeon chests, elites and pets. */
export class CollectionTab implements Tab {
  readonly id = "collection";
  readonly label = "Collection";
  readonly root = el("section", "collection-tab");
  private key = "";

  constructor(private readonly app: App) {}

  refresh(): void {
    const g = this.app.game;
    const key = [[...g.collected].join(), [...g.pets].join(), [...g.dungeonClears].join(),
      g.content.monsters.all.filter(m => m.isBoss || m.eliteOf).map(m => g.killCount(m.id)).join()].join("|");
    if (key === this.key) return;
    this.key = key;
    this.root.replaceChildren(this.summary(g), this.bosses(g), this.dungeons(g), this.elites(g), this.pets(g));
  }

  private uniquesOf(g: EmberfallGame, monsterId: string): string[] {
    const m = g.content.monsters.get(monsterId);
    return m ? m.drops.map(d => d.itemId).filter(id => { const d = g.def(id); return !!d && isUniqueText(d.description); }) : [];
  }

  private allUniques(g: EmberfallGame): string[] {
    const set = new Set<string>();
    for (const m of g.content.monsters.all) if (m.isBoss) for (const id of this.uniquesOf(g, m.id)) set.add(id);
    for (const d of Dungeons) set.add(d.unique);
    return [...set];
  }

  private summary(g: EmberfallGame): HTMLElement {
    const uniques = this.allUniques(g);
    const bosses = g.content.monsters.all.filter(m => m.isBoss);
    const elites = g.content.monsters.all.filter(m => m.eliteOf);
    return el("div", "panel", el("div", "panel-title", "Collection log"),
      el("div", "button-row wrap",
        el("span", "points-label", `Uniques ${uniques.filter(id => g.collected.has(id)).length}/${uniques.length}`),
        el("span", "points-label", `Bosses ${bosses.filter(b => g.killCount(b.id) > 0).length}/${bosses.length}`),
        el("span", "points-label", `Elites ${elites.filter(e => g.killCount(e.id) > 0).length}/${elites.length}`),
        el("span", "points-label", `Pets ${g.pets.size}/${Pets.length}`)),
      el("div", "muted", "Everything rare you've found or beaten. Uniques count once you've identified them."));
  }

  private bosses(g: EmberfallGame): HTMLElement {
    const grid = el("div", "card-grid");
    for (const m of g.content.monsters.all.filter(x => x.isBoss && !x.dungeon).sort((a, b) => a.level - b.level)) {
      const kills = g.killCount(m.id);
      const items = this.uniquesOf(g, m.id).map(id => el("div", g.collected.has(id) ? "good" : "muted", `${g.collected.has(id) ? "✓" : "·"} ${g.def(id)!.name}`));
      grid.append(el("div", "card" + (kills > 0 ? " active" : " locked"),
        el("div", "card-main", el("div", "card-title", m.name), el("div", "io", kills > 0 ? `Defeated ${fmt(kills)} times` : `Not yet defeated (level ${m.level})`), ...items)));
    }
    return el("div", "panel", el("div", "panel-title", "Bosses"), grid);
  }

  private dungeons(g: EmberfallGame): HTMLElement {
    const grid = el("div", "card-grid");
    for (const d of Dungeons) {
      const clears = g.dungeonClears.get(d.id) ?? 0;
      grid.append(el("div", "card" + (clears > 0 ? " active" : " locked"),
        el("div", "card-main", el("div", "card-title", d.name), el("div", "io", clears > 0 ? `Cleared ${fmt(clears)} times` : "Not yet cleared"),
          el("div", g.collected.has(d.unique) ? "good" : "muted", `${g.collected.has(d.unique) ? "✓" : "·"} ${g.def(d.unique)?.name ?? d.unique}`))));
    }
    return el("div", "panel", el("div", "panel-title", "Dungeons"), grid);
  }

  private elites(g: EmberfallGame): HTMLElement {
    const list = g.content.monsters.all.filter(m => m.eliteOf).sort((a, b) => a.level - b.level)
      .map(m => el("span", g.killCount(m.id) > 0 ? "good" : "muted", `${g.killCount(m.id) > 0 ? "✓" : "·"} ${m.name}`));
    return el("div", "panel", el("div", "panel-title", "Elites"), el("div", "button-row wrap", ...list));
  }

  private pets(g: EmberfallGame): HTMLElement {
    const grid = el("div", "card-grid");
    for (const p of Pets) {
      const have = g.pets.has(p.id);
      grid.append(el("div", "card" + (have ? " active" : " locked"),
        el("div", "card-main", el("div", "card-title", have ? p.name : "???"),
          el("div", "muted", have ? p.description : `Found from: ${describePetSource(p.source, (kind, id) => kind === "skill" ? SkillInfo.name(Number(id)) : kind === "monster" ? g.content.monsters.get(id)?.name ?? id : Dungeons.find(d => d.id === id)?.name ?? id)}`))));
    }
    return el("div", "panel", el("div", "panel-title", "Pets"), grid);
  }
}
