import { SkillInfo } from "../../core/basics";
import type { GuildDef, RegionDef } from "../../core/regions";
import type { App, Tab } from "../app";
import { Bar, button, el, setText, toggle } from "../dom";

interface RegionCard {
  region: RegionDef;
  root: HTMLElement;
  status: HTMLElement;
  go: HTMLButtonElement;
  guilds: { def: GuildDef; button: HTMLButtonElement; note: HTMLElement }[];
}

/** The six regions: where you are, what lives and grows in each, and travel between them. */
export class TravelTab implements Tab {
  readonly id = "travel";
  readonly label = "Travel";
  readonly root = el("section", "travel-tab");
  private readonly cards: RegionCard[] = [];
  private readonly where = el("div", "panel-title");
  private readonly road = new Bar("bar-activity");
  private readonly roadBox: HTMLElement;
  private readonly turnBack: HTMLButtonElement;

  constructor(private readonly app: App) {
    const g = app.game;
    this.turnBack = button("Turn back", () => g.cancelTravel(), "btn-danger btn-small");
    this.roadBox = el("div", "road", this.road.root, this.turnBack);
    this.root.appendChild(el("div", "panel", this.where,
      el("div", "muted", "Monsters and gathering spots belong to a region; you can only fight or gather where you are. "
        + "Smithing, cooking, fletching and crafting work anywhere, your bank comes with you, and workers gather wherever they like. "
        + "Clicking Fight or Start on something elsewhere travels there for you and starts it when you arrive."),
      this.roadBox));

    const grid = el("div", "region-grid");
    for (const r of g.content.regions.all) {
      const monsters = g.content.monsters.all.filter(m => m.area === r.name && !m.eliteOf).sort((x, y) => Number(x.isBoss) - Number(y.isBoss) || x.level - y.level);
      const spots = r.activities.map(id => g.content.activities.get(id)!).filter(Boolean)
        .sort((a, b) => a.skill - b.skill || a.level - b.level);
      const card: RegionCard = {
        region: r,
        root: el("div", "panel region-card"),
        status: el("div", "note"),
        go: button("Travel", () => g.travelTo(r.id), "btn-primary"),
        guilds: [],
      };
      const guildBox = el("div", "guild-list");
      for (const def of g.content.guilds.filter(x => x.regionId === r.id)) {
        const b = button("Enter", () => (g.guild === def ? g.leaveGuild() : g.enterGuild(def.id)), "btn-small");
        const note = el("span", "note");
        card.guilds.push({ def, button: b, note });
        guildBox.appendChild(el("div", "guild-row", el("div", "grow",
          el("div", "card-title", `${def.name}${def.expert ? " (expert area)" : ""}`),
          el("div", "muted", `${SkillInfo.name(def.skill)} ${def.level}${def.quest ? `, quest "${g.content.quests.get(def.quest)?.name ?? def.quest}"` : ""}. ${def.poolMultiplier}x gathering limit, +${Math.round(def.xpBonus * 100)}% XP. ${def.description}`), note), b));
      }
      card.root.append(
        el("div", "panel-head", el("div", "panel-title", r.name), el("span", "region-levels", `Monsters Lv ${r.levels}`)),
        el("div", "muted", r.minCharacterLevel > 1 ? `Needs character level ${r.minCharacterLevel}` : "Open to everyone"),
        el("p", "region-desc", r.description),
        el("div", "section-title", "Monsters"),
        el("div", "chip-list", ...monsters.map(m => el("span", "chip" + (m.isBoss ? " chip-boss" : ""), `${m.name} ${m.level}`))),
        el("div", "section-title", "Gathering, thieving and agility"),
        el("div", "chip-list", ...spots.map(a => el("span", "chip", `${a.name} (${SkillInfo.name(a.skill)} ${a.level})`))),
        el("div", "button-row", card.go, card.status));
      if (card.guilds.length) card.root.insertBefore(el("div", null, el("div", "section-title", "Guilds"), guildBox), card.root.lastChild);
      this.cards.push(card);
      grid.appendChild(card.root);
    }
    this.root.appendChild(grid);
  }

  refresh(): void {
    const g = this.app.game;
    setText(this.where, g.isTraveling ? `On the road to ${g.travelTarget!.name}` : `You are in ${g.region.name}${g.guild ? `, at the ${g.guild.name}` : ""}`);
    this.roadBox.classList.toggle("hidden", !g.isTraveling);
    for (const c of this.cards) {
      const here = c.region === g.region && !g.isTraveling;
      const heading = g.travelTarget === c.region;
      const problem = g.regionProblem(c.region);
      toggle(c.root, "active", here || heading);
      toggle(c.root, "locked", !!problem);
      c.go.classList.toggle("hidden", here || heading);
      c.go.disabled = !!problem;
      setText(c.go, `Travel (${g.travelSecondsTo(c.region)}s)`);
      setText(c.status, here ? "You are here." : heading ? "On your way." : problem ?? "");
      toggle(c.status, "bad", !!problem && !here);
      for (const gv of c.guilds) {
        const inside = g.guild === gv.def;
        const gp = g.guildProblem(gv.def);
        setText(gv.button, inside ? "Leave" : here ? "Enter" : "Go and enter");
        gv.button.disabled = !inside && !!gp;
        setText(gv.note, inside ? "You're training here." : gp ?? "");
        toggle(gv.note, "bad", !inside && !!gp);
      }
    }
  }

  frame(): void {
    const g = this.app.game;
    if (g.isTraveling) this.road.set(g.travelProgress, `${Math.ceil(g.travelLeft)}s to ${g.travelTarget!.name}`);
  }
}
