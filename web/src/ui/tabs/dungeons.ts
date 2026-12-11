import { describeMechanic } from "../../core/bosses";
import { Dungeons } from "../../core/dungeons";
import type { App, Tab } from "../app";
import { button, el, fmt } from "../dom";

/** Dungeons: runs of rooms ending in a boss, with a chest at the bottom. */
export class DungeonsTab implements Tab {
  readonly id = "dungeons";
  readonly label = "Dungeons";
  readonly root = el("section", "dungeons-tab");
  private key = "";

  constructor(private readonly app: App) {}

  refresh(): void {
    const g = this.app.game;
    const run = g.dungeonRun;
    const key = [JSON.stringify(run), g.combatTarget?.id, g.combatLevel, g.autoDungeon, g.isTraveling, g.region.id, [...g.dungeonClears].join()].join("|");
    if (key === this.key) return;
    this.key = key;
    const auto = el("input");
    auto.type = "checkbox";
    auto.checked = g.autoDungeon;
    auto.addEventListener("change", () => g.setAutoDungeon(auto.checked));
    const head = el("div", "panel",
      el("div", "panel-title", "Dungeons"),
      el("div", "muted", "Fight every room in order, then the boss, with no rest in between: you only heal from regeneration, food, potions and abilities. Clear it and the chest is yours. Die or leave and the run is over (you keep any loot already dropped)."),
      el("label", "muted", auto, " Go straight back in after a clear"));
    const grid = el("div", "card-grid");
    for (const d of Dungeons) {
      const boss = g.content.monsters.get(d.rooms[d.rooms.length - 1])!;
      const region = g.content.regions.get(d.regionId)!;
      const problem = g.dungeonProblem(d);
      const here = run?.id === d.id;
      const enter = button(here ? "In progress" : g.region.id === d.regionId ? "Enter" : `Travel & enter (${Math.round(g.travelSecondsTo(region))}s)`,
        () => g.enterDungeon(d.id), "btn-primary");
      enter.disabled = here || !!problem;
      const rooms = el("ol", "wiki-list", ...d.rooms.map((id, i) => {
        const m = g.content.monsters.get(id)!;
        return el("li", here && run!.room === i ? "good" : here && run!.room > i ? "muted" : null, `${m.name} (level ${m.level})${i === d.rooms.length - 1 ? " - boss" : ""}`);
      }));
      grid.append(el("div", "panel" + (here ? " active" : ""),
        el("div", "panel-head", el("div", "panel-title", d.name), el("span", "muted", `${region.name} · combat ${d.combatLevel} · cleared ${fmt(g.dungeonClears.get(d.id) ?? 0)}x`)),
        el("div", "muted", d.description),
        rooms,
        ...boss.mechanics.map(x => el("div", "note bad", `${boss.name}: ${describeMechanic(x)}`)),
        el("div", "io", `Chest: ${fmt(d.gold[0])}-${fmt(d.gold[1])} gold and ${d.rolls} rolls on its loot (${d.loot.map(e => g.def(e.itemId)?.name).join(", ")}); ${Math.round(d.uniqueChance * 100)}% chance of ${g.def(d.unique)?.name}.`),
        problem ? el("div", "note bad", problem) : null,
        el("div", "button-row", enter, here ? button("Leave", () => g.stopCombat("You retreat from the dungeon."), "btn-danger") : null)));
    }
    this.root.replaceChildren(head, grid);
  }

  badge(): string {
    const run = this.app.game.dungeonRun;
    if (!run) return "";
    const d = Dungeons.find(x => x.id === run.id)!;
    return ` (${run.room + 1}/${d.rooms.length})`;
  }
}
