import { AllEquipSlots, slotLabel } from "../../core/basics";
import { PassiveStats } from "../../core/feats";
import { CompanionSupply, companionWage } from "../../core/market";
import { FactionRewards } from "../../core/endgame";
import { Companions, FactionRanks, Factions, InspireUses, MaxInspiration, RepGoldPerRank, RepXpPerRank, factionRank, partySize } from "../../core/dnd";
import type { EmberfallGame } from "../../core/game";
import type { App, Tab } from "../app";
import { Bar, button, el, fmt } from "../dom";

/** The Tavern: hired companions, faction reputation, inspiration and attuned magic items. */
export class TavernTab implements Tab {
  readonly id = "tavern";
  readonly label = "Tavern";
  readonly root = el("section", "tavern-tab");
  private key = "";

  constructor(private readonly app: App) {}

  badge(): string {
    const g = this.app.game;
    return g.inspiration > 0 ? ` (${g.inspiration} insp.)` : "";
  }

  refresh(): void {
    const g = this.app.game;
    const key = [Math.floor(g.gold / 100), g.combatLevel, g.character.level, g.inspiration, [...g.inspireOn].join(),
      g.companions.map(c => `${c.id}:${c.level}:${JSON.stringify(c.pack)}:${g.companionProblem(c)}`).join(), g.autoSupply, g.autoRevive, g.pendingRevive, g.companions.map(c => c.down).join(), g.companionsUnpaid, [...g.reputation].map(([k, v]) => `${k}:${Math.floor(v)}`).join(),
      g.attunedWorn.join(), g.equipment.version, g.lastEncounter, g.region.id, FactionRewards.map(r => g.factionRewardProblem(r) ?? "").join(), g.isTraveling, g.prayerPoints >= 40].join("|");
    if (key === this.key) return;
    this.key = key;
    this.root.replaceChildren(this.partyPanel(g), this.inspirationPanel(g), this.attunementPanel(g), this.factionsPanel(g));
  }

  private partyPanel(g: EmberfallGame): HTMLElement {
    const grid = el("div", "card-grid");
    for (const d of Companions) {
      const c = g.companions.find(x => x.id === d.id);
      const problem = c ? null : g.hireCompanionProblem(d.id);
      const b = c ? button("Dismiss", () => g.dismissCompanion(d.id), "btn-small") : button(`Hire (${fmt(d.cost)} gold)`, () => g.hireCompanion(d.id), "btn-small");
      if (!c) b.disabled = !!problem;
      const supply = CompanionSupply[d.id];
      const pack = c ? Object.entries(c.pack).map(([id, n]) => `${fmt(n)} ${g.def(id)?.name.toLowerCase() ?? id}`).join(", ") : "";
      const status = c ? g.companionProblem(c) : null;
      grid.append(el("div", "card" + (c ? " active" : ""),
        el("div", "card-main",
          el("div", "card-title", `${d.name} (${d.role})`),
          el("div", "muted", d.description),
          c ? el("div", "io", `Level ${c.level} · ${c.hp}/${g.companionMaxHp(c)} HP · ${fmt(Math.round(g.companionWagePerHour(c)))} gold/hour`)
            : el("div", "io", `Starts at level 1 and levels up from your kills (up to your combat level). Wages from ${fmt(companionWage(1))} gold/hour.`),
          el("div", "io", `Needs food${supply ? ` and ${supply.name}` : ""}.${c ? ` Pack: ${pack || "empty"}.` : ""}`),
          status ? el("div", "note bad", status) : null,
          c ? el("div", "button-row", button("Supply from bank", () => g.resupply(c), "btn-small"), button("Take pack back", () => g.takeBackSupplies(c.id), "btn-small"),
            c.down ? button(g.pendingRevive === c.id ? "Reviving next turn" : "Revive (your next turn)", () => g.reviveCompanion(c.id), "btn-small") : null) : null,
          problem && !c && !problem.startsWith("Needs") ? el("div", "note", problem) : null),
        el("div", "card-buttons", b)));
    }
    const auto = el("input");
    auto.type = "checkbox";
    auto.checked = g.autoSupply;
    auto.addEventListener("change", () => g.setAutoSupply(auto.checked));
    const revive = el("input");
    revive.type = "checkbox";
    revive.checked = g.autoRevive;
    revive.addEventListener("change", () => g.setAutoRevive(revive.checked));
    return el("div", "panel",
      el("div", "panel-head", el("div", "panel-title", "Your party"), el("span", "muted", `${g.companions.length}/${g.partySize} companions · ${fmt(Math.round(g.companionWagesPerHour))} gold/hour`)),
      el("div", "muted", "Companions draw wages every hour, fighting or not; if you can't pay, they won't fight. They carry a pack: food to heal themselves, and the archer's arrows (better arrows hit harder), the wizard's arcane sigils and the cleric's bandages. Bandages are sold at most markets."),
      el("label", "muted", auto, " Top their packs up from my bank automatically"),
      el("label", "muted", revive, " Spend my turn reviving a knocked-out companion automatically"),
      g.companionsUnpaid ? el("div", "note bad", "You can't pay your companions. They won't fight until you have gold.") : null,
      el("div", "muted", `Companions fight beside you everywhere, dungeons included. Monsters sometimes attack them instead of you; a knocked-out companion stays down until you spend one of your turns getting them up (a quarter of their HP), and everyone recovers when you stop fighting. Party size: 1, 2 from combat level 30, 3 from 60 (you can bring ${partySize(g.combatLevel)}).`),
      grid);
  }

  private inspirationPanel(g: EmberfallGame): HTMLElement {
    const toggles = InspireUses.map(u => {
      const box = el("input");
      box.type = "checkbox";
      box.checked = g.inspireOn.has(u.id);
      box.addEventListener("change", () => g.setInspireUse(u.id, box.checked));
      return el("label", "muted", box, " " + u.name);
    });
    return el("div", "panel",
      el("div", "panel-head", el("div", "panel-title", "Inspiration"), el("span", "points-label", `${g.inspiration} / ${MaxInspiration}`)),
      el("div", "muted", `You earn inspiration (up to ${MaxInspiration}) from finished quests, claimed challenges, dungeon clears and helping folk on the road. It's spent by itself to reroll a failed roll; choose which:`),
      el("div", "button-row wrap", ...toggles),
      g.lastEncounter ? el("div", "hint", "Last road encounter: " + g.lastEncounter) : null);
  }

  private attunementPanel(g: EmberfallGame): HTMLElement {
    const rows: HTMLElement[] = [];
    for (const slot of AllEquipSlots) {
      const def = g.equipment.getDef(slot);
      if (!def || !g.isMagicItem(def)) continue;
      const on = g.attuned.has(def.id);
      const cursed = g.isCursedId(def.id);
      rows.push(el("div", "card" + (on ? " active" : ""),
        el("div", "card-main", el("div", "card-title", def.name), el("div", "muted", `${slotLabel(slot)}${on ? " · attuned" : " · magic asleep"}${cursed ? " · cursed: won't come off" : ""}`)),
        el("div", "card-buttons",
          on ? button("End", () => g.unattune(def.id), "btn-small") : button("Attune", () => g.attune(def.id), "btn-small"),
          cursed ? (() => { const b = button("Remove curse (40 prayer)", () => g.removeCurse(slot), "btn-small"); b.disabled = g.prayerPoints < 40; return b; })() : null)));
    }
    return el("div", "panel",
      el("div", "panel-head", el("div", "panel-title", "Attunement"), el("span", "muted", `${g.attunedWorn.length}/${g.attunementSlots} attuned`)),
      el("div", "muted", "Magic items (boss and dungeon uniques, imbued jewellery) only give their ability bonuses and effects while you're attuned. You can attune to 3 at once (4 from character level 50). New magic gear attunes by itself if a slot is free."),
      rows.length ? el("div", "card-grid", ...rows) : el("div", "muted", "You aren't wearing any magic items."),
      el("div", "hint", "Uniques drop unidentified: study them (Intelligence check, from the bank) or pay a sage. Some turn out cursed: stronger, but -3 Luck and stuck on you until the curse is lifted."));
  }

  private factionsPanel(g: EmberfallGame): HTMLElement {
    const grid = el("div", "card-grid");
    for (const f of Factions) {
      const rep = g.reputation.get(f.id) ?? 0;
      const rank = factionRank(rep);
      const next = FactionRanks[rank + 1];
      const bar = new Bar("bar-xp");
      const from = FactionRanks[rank].at;
      bar.set(next ? (rep - from) / (next.at - from) : 1, next ? `${fmt(Math.floor(rep))} / ${fmt(next.at)}` : `${fmt(Math.floor(rep))} (max)`);
      const region = g.content.regions.get(f.regionId);
      grid.append(el("div", "card" + (g.region.id === f.regionId ? " active" : ""),
        el("div", "card-main",
          el("div", "card-title", `${f.name}: ${FactionRanks[rank].name}`),
          el("div", "muted", `${f.description} (${region?.name})`),
          bar.root,
          el("div", "io", rank > 0 ? `In ${region?.name}: +${Math.round(rank * RepGoldPerRank * 100)}% gold, +${(rank * RepXpPerRank * 100).toFixed(1)}% XP` : "No bonus yet."),
          ...FactionRewards.filter(r => r.factionId === f.id).map(r => {
            const def = g.def(r.itemId)!;
            const problem = g.factionRewardProblem(r);
            const b = button(`${def.name} (${FactionRanks[r.rank].name}, ${fmt(r.price)} gold)`, () => g.buyFactionReward(r.itemId), "btn-small");
            b.disabled = !!problem;
            b.title = `${def.description} ${(def.mods ?? []).map(m => PassiveStats.describe(m.stat, m.value)).join(", ")}${problem ? ` (${problem})` : ""}`;
            return el("div", "quartermaster", b, el("span", "muted", (def.mods ?? []).map(m => PassiveStats.describe(m.stat, m.value)).join(", ")));
          }))));
    }
    return el("div", "panel", el("div", "panel-title", "Reputation"),
      el("div", "muted", "Each region has a faction, and its quartermaster (in that region) sells gear to friends of the faction. Win their favour by killing monsters, working, questing, finishing slayer tasks and clearing dungeons there, and by helping on the road. Every rank gives more gold and XP while you're in their region."),
      grid);
  }
}
