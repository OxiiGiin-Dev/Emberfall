import { DemandBonus, DemandNames, MarkUp, Markets, demandOf } from "../../core/market";
import type { EmberfallGame } from "../../core/game";
import type { App, Tab } from "../app";
import { button, el, fmt } from "../dom";

/** The market where you are: buy its stock, sell from your bank (it pays extra for what the region wants). */
export class MarketTab implements Tab {
  readonly id = "market";
  readonly label = "Market";
  readonly root = el("section", "market-tab");
  private key = "";

  constructor(private readonly app: App) {}

  refresh(): void {
    const g = this.app.game;
    const m = g.market;
    const bankKey: string[] = [];
    for (let i = 0; i < g.bank.usedSlots; i++) { const s = g.bank.get(i); bankKey.push(`${s.itemId}:${s.count}`); }
    const key = [m?.regionId, Math.floor(g.gold), m ? m.stock.map(x => g.marketStockLeft(m.regionId, x.itemId)).join() : "", bankKey.join(), g.isTraveling].join("|");
    if (key === this.key) return;
    this.key = key;
    this.root.replaceChildren(...(m ? [this.buyPanel(g), this.sellPanel(g)] : [el("div", "panel", el("div", "panel-title", "Market"),
      el("div", "muted", g.isTraveling ? "You're on the road. Markets are in every region's town." : "There's no market here."))]), this.allPanel(g));
  }

  private buyPanel(g: EmberfallGame): HTMLElement {
    const m = g.market!;
    const grid = el("div", "card-grid");
    for (const x of m.stock) {
      const def = g.def(x.itemId);
      if (!def) continue;
      const price = g.marketBuyPrice(m.regionId, x.itemId);
      const left = g.marketStockLeft(m.regionId, x.itemId);
      const buy = (n: number) => {
        const b = button(n === 1 ? "Buy 1" : `Buy ${n}`, () => g.buyFromMarket(x.itemId, n), "btn-small");
        b.disabled = left < 1 || g.gold < price || !g.bank.canAdd(x.itemId);
        return b;
      };
      grid.append(el("div", "card" + (left < 1 ? " locked" : ""),
        el("div", "card-main", el("div", "card-title", def.name),
          el("div", "io", `${fmt(price)} gold each · ${fmt(left)} / ${fmt(x.max)} in stock · you have ${fmt(g.countAnywhere(x.itemId))}`)),
        el("div", "card-buttons", buy(1), x.max >= 50 ? buy(10) : null, x.max >= 300 ? buy(100) : null)));
    }
    const discount = g.marketDiscount(m.regionId);
    return el("div", "panel",
      el("div", "panel-head", el("div", "panel-title", m.name), el("span", "muted", `${fmt(Math.floor(g.gold))} gold`)),
      el("div", "muted", `${m.description} Pays +${Math.round(DemandBonus * 100)}% for ${DemandNames[m.demand]}.`),
      el("div", "hint", `Prices are ${MarkUp}x an item's value${discount > 0 ? `, ${Math.round(discount * 100)}% off for your standing here and your Charisma` : " (the local faction's favour and Charisma bring them down)"}. Stock comes back over an hour.`),
      grid);
  }

  private sellPanel(g: EmberfallGame): HTMLElement {
    const m = g.market!;
    const rows: { id: string; name: string; count: number; price: number; wanted: boolean }[] = [];
    for (let i = 0; i < g.bank.usedSlots; i++) {
      const s = g.bank.get(i);
      const def = g.def(s.itemId);
      if (!def || g.isCursedId(def.id)) continue;
      rows.push({ id: def.id, name: def.name, count: s.count, price: g.marketSellPrice(m.regionId, def), wanted: demandOf(def) === m.demand });
    }
    rows.sort((a, b) => Number(b.wanted) - Number(a.wanted) || b.price * b.count - a.price * a.count);
    const list = el("div", "market-sell");
    for (const r of rows) {
      list.append(el("div", "market-row" + (r.wanted ? " wanted" : ""),
        el("span", "market-name", `${r.name} x${fmt(r.count)}`),
        el("span", "muted", `${fmt(r.price)} each${r.wanted ? " (wanted here)" : ""}`),
        el("span", "button-row",
          button("Sell 1", () => g.sellAtMarket(r.id, 1), "btn-small"),
          r.count > 1 ? button(`Sell all (${fmt(r.price * r.count)})`, () => g.sellAtMarket(r.id, r.count), "btn-small") : null)));
    }
    return el("div", "panel", el("div", "panel-title", "Sell from your bank"),
      el("div", "muted", "Anything sells here. What this region wants is at the top and fetches more than selling from the bank."),
      rows.length ? list : el("div", "muted", "Your bank is empty."));
  }

  private allPanel(g: EmberfallGame): HTMLElement {
    const rows = Markets.map(m => el("div", "market-row" + (g.market?.regionId === m.regionId ? " wanted" : ""),
      el("span", "market-name", `${m.name} (${g.content.regions.get(m.regionId)?.name})`),
      el("span", "muted", `Wants ${DemandNames[m.demand]}. Sells ${m.stock.map(x => g.def(x.itemId)?.name ?? x.itemId).join(", ")}.`)));
    return el("div", "panel", el("div", "panel-title", "Markets of Emberfall"), ...rows);
  }
}
