import { ItemAmount, SkillId, SkillInfo } from "../../core/basics";
import { describeMod } from "../../core/expansion";
import { formatDuration } from "../../core/game";
import type { EmberfallGame } from "../../core/game";
import { Altar, BuildCost, HouseBonus, HouseTiers, Rooms } from "../../core/house";
import type { App, Tab } from "../app";
import { Bar, button, el, fmt } from "../dom";

/** One line describing a house bonus. */
export function describeHouseBonus(b: HouseBonus): string {
  const pct = (v: number) => `+${Number((v * 100).toFixed(1))}%`;
  switch (b.kind) {
    case "stat": return describeMod({ stat: b.stat, value: b.value });
    case "skillSpeed": return `${pct(b.value)} ${SkillInfo.name(b.skill)} speed`;
    case "skillXp": return `${pct(b.value)} ${SkillInfo.name(b.skill)} XP`;
    case "travel": return `${Math.round(b.value * 100)}% shorter journeys`;
    case "potion": return `${pct(b.value)} potion duration`;
    case "prayerDrain": return `blessings use ${Math.round(b.value * 100)}% less prayer`;
    case "growth": return `${pct(b.value)} crop growth speed`;
    case "bank": return `+${b.value} bank slots`;
    case "altar": return `pray for full prayer and +${Math.round(Altar.boost(b.value) * 100)}% blessings for ${Altar.minutes(b.value)} min`;
    case "portal": return "use your altar from anywhere";
  }
}

/** Your house: buy and upgrade it, build rooms, and furnish them for permanent bonuses. */
export class HouseTab implements Tab {
  readonly id = "house";
  readonly label = "House";
  readonly root = el("section", "house-tab");
  private key = "";
  private readonly graceBar = new Bar("bar-prayer");
  private confirmDemolish = -1;

  constructor(private readonly app: App) {}

  refresh(): void {
    const g = this.app.game;
    const materials = new Set<string>();
    const note = (c: BuildCost) => c.materials.forEach(m => materials.add(m.itemId));
    HouseTiers.forEach(note);
    Rooms.forEach(r => { note(r); r.hotspots.forEach(h => h.tiers.forEach(note)); });
    const key = [g.houseTier, JSON.stringify(g.houseRooms), g.gold, g.skills.level(SkillId.Construction), g.altarTier, g.altarGraceLeft > 0,
      g.autoAltar, g.region.id, g.isTraveling, this.confirmDemolish, ...[...materials].map(id => g.bank.count(id))].join("|");
    if (key === this.key) return;
    this.key = key;
    this.root.replaceChildren(this.header(g), ...(g.hasHouse ? [this.altar(g), this.summary(g), ...this.rooms(g)] : []));
  }

  frame(): void {
    const g = this.app.game;
    if (g.altarGraceLeft > 0) this.graceBar.set(g.altarGraceLeft / (Altar.minutes(g.altarGraceTier) * 60),
      `Altar's grace: ${formatDuration(g.altarGraceLeft)}`);
    else this.graceBar.set(0, "No grace");
  }

  private cost(g: EmberfallGame, c: BuildCost): HTMLElement {
    const parts: (string | HTMLElement)[] = [];
    const item = (m: ItemAmount) => {
      const have = g.bank.count(m.itemId);
      const span = el("span", have >= m.count ? "good" : "bad", `${m.count} ${g.def(m.itemId)?.name.toLowerCase() ?? m.itemId} (${fmt(have)})`);
      if (have < m.count) span.title = "How to get it: " + g.sourcesOf(m.itemId).join("; ");
      return span;
    };
    parts.push(el("span", g.skills.level(SkillId.Construction) >= c.level ? "good" : "bad", `Construction ${c.level}`));
    if (c.gold > 0) parts.push(el("span", g.gold >= c.gold ? "good" : "bad", `${fmt(c.gold)} gold`));
    for (const m of c.materials) parts.push(item(m));
    if (c.xp > 0) parts.push(el("span", "muted", `${fmt(c.xp)} XP`));
    const box = el("div", "build-cost");
    parts.forEach((p, i) => box.append(...(i ? [" · ", p] : [p])));
    const missing = c.materials.filter(m => g.bank.count(m.itemId) < m.count);
    for (const m of missing.slice(0, 3)) {
      const src = g.sourcesOf(m.itemId);
      if (src.length) box.append(el("div", "muted objective-hint", `${g.def(m.itemId)?.name}: ${src.join("; ")}`));
    }
    return box;
  }

  private header(g: EmberfallGame): HTMLElement {
    const tier = g.houseTierDef;
    const next = g.nextHouseTier;
    const panel = el("div", "panel");
    panel.append(el("div", "panel-head", el("div", "panel-title", tier ? `Your house: ${tier.name}` : "No house yet"),
      tier ? el("span", "muted", `${g.houseRooms.length} of ${g.roomSlots} rooms built`) : null));
    panel.append(el("div", "muted", tier ? tier.description
      : "A rundown shack at the edge of Ashfield is for sale. Buy it, then build rooms and furnish them with Construction. Every piece of furniture gives a permanent bonus."));
    if (next) {
      const b = button(tier ? `Upgrade to a ${next.name.toLowerCase()} (${next.rooms} rooms)` : `Buy the rundown shack (${fmt(next.gold)} gold)`,
        () => g.upgradeHouse(), "btn-primary");
      b.disabled = !!g.houseProblem();
      panel.append(el("div", "button-row", b), this.cost(g, next));
    } else panel.append(el("div", "note", "Your keep is as grand as a house gets."));
    panel.append(el("div", "hint", "Make materials on the Skills tab: Construction saws planks and assembles frames, walls and fittings; Smithing forges nails; Crafting fires bricks and weaves cloth; Mining quarries limestone and marble."));
    return panel;
  }

  private altar(g: EmberfallGame): HTMLElement {
    if (g.altarTier <= 0) return el("span", "hidden");
    const auto = el("input");
    auto.type = "checkbox";
    auto.checked = g.autoAltar;
    auto.addEventListener("change", () => g.setAutoAltar(auto.checked));
    const pray = button("Pray at the altar", () => g.prayAtAltar(), "btn-primary");
    const problem = g.altarProblem();
    pray.disabled = !!problem;
    return el("div", "panel",
      el("div", "panel-head", el("div", "panel-title", "Altar"), this.graceBar.root),
      el("div", "muted", `Praying refills your prayer and makes your active blessings ${Math.round(Altar.boost(g.altarTier) * 100)}% stronger for ${Altar.minutes(g.altarTier)} minutes. You can pray again when the grace wears off.`),
      el("div", "button-row", pray, el("label", "muted", auto, " Pray again by itself when the grace ends (needs a blessing on, and to be home or have a portal focus)")),
      problem && g.altarGraceLeft <= 0 ? el("div", "note bad", problem) : null);
  }

  private summary(g: EmberfallGame): HTMLElement {
    const lines: string[] = [];
    for (const r of g.houseRooms) {
      const room = g.roomDef(r.room)!;
      for (const h of room.hotspots) {
        const t = r.builds[h.id] ?? 0;
        if (t > 0) lines.push(`${h.tiers[t - 1].name}: ${h.tiers[t - 1].bonuses.map(describeHouseBonus).join(", ")}`);
      }
    }
    return el("div", "panel", el("div", "panel-title", "What your house gives you"),
      lines.length ? el("ul", "wiki-list", ...lines.map(l => el("li", null, l))) : el("div", "muted", "Nothing yet. Build a room, then furnish it."));
  }

  private rooms(g: EmberfallGame): HTMLElement[] {
    const out: HTMLElement[] = [];
    g.houseRooms.forEach((r, index) => {
      const room = g.roomDef(r.room)!;
      const tear = this.confirmDemolish === index
        ? button("Really tear it down? Builds are lost", () => { this.confirmDemolish = -1; g.demolishRoom(index); }, "btn-small btn-danger")
        : button("Tear down", () => { this.confirmDemolish = index; this.key = ""; this.app.markDirty(); }, "btn-small btn-danger");
      const grid = el("div", "card-grid");
      for (const h of room.hotspots) {
        const t = r.builds[h.id] ?? 0;
        const current = t > 0 ? h.tiers[t - 1] : null;
        const next = h.tiers[t] ?? null;
        const card = el("div", "card hotspot" + (current ? " active" : ""));
        const main = el("div", "card-main",
          el("div", "card-title", `${h.name}${current ? `: ${current.name}` : ""}`),
          el("div", "muted", current ? `Tier ${t} of ${h.tiers.length}. ${current.bonuses.map(describeHouseBonus).join(", ")}.` : "Nothing built yet."));
        const buttons = el("div", "card-buttons");
        if (next) {
          main.append(el("div", "io", `Next: ${next.name} (${next.bonuses.map(describeHouseBonus).join(", ")})`), this.cost(g, next));
          const b = button(current ? "Upgrade" : "Build", () => g.build(index, h.id), "btn-primary");
          b.disabled = !!g.buildProblem(index, h.id);
          buttons.append(b);
        } else main.append(el("div", "note", "Fully built."));
        card.append(main, buttons);
        grid.append(card);
      }
      out.push(el("div", "panel room",
        el("div", "panel-head", el("div", "panel-title", room.name), el("span", "muted grow", room.description), tear), grid));
    });

    if (g.houseRooms.length < g.roomSlots) {
      const grid = el("div", "card-grid");
      for (const room of Rooms.filter(x => !g.houseRooms.some(r => r.room === x.id))) {
        const b = button("Build", () => g.buildRoom(room.id), "btn-primary");
        b.disabled = !!g.roomProblem(room.id);
        grid.append(el("div", "card" + (g.skills.level(SkillId.Construction) < room.level ? " locked" : ""),
          el("div", "card-main", el("div", "card-title", room.name), el("div", "muted", room.description),
            el("div", "io", "Furnish with: " + room.hotspots.map(h => h.name).join(", ")), this.cost(g, room)),
          el("div", "card-buttons", b)));
      }
      out.push(el("div", "panel", el("div", "panel-title", `Build a room (${g.roomSlots - g.houseRooms.length} space${g.roomSlots - g.houseRooms.length > 1 ? "s" : ""} free)`), grid));
    } else if (g.nextHouseTier) {
      out.push(el("div", "panel", el("div", "muted", "Every room space is used. Upgrade the house for more, or tear a room down.")));
    }
    return out;
  }
}
