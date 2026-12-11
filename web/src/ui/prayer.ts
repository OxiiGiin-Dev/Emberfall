// Blessings (shown on the Combat tab and the Prayer skill page) and the Sigilcraft altar for imbuing jewellery.
import { SkillId } from "../core/basics";
import { describeMod } from "../core/expansion";
import type { EmberfallGame } from "../core/game";
import { ImbueEffects } from "../core/jewellery";
import { Bar, button, clear, el, fmt, setText, toggle } from "./dom";

/** Prayer bar, slots, auto-offer, and a button per blessing you've unlocked, split into combat and skilling. */
export class BlessingPanel {
  readonly root = el("div", "blessings");
  private readonly bar = new Bar("bar-prayer");
  private readonly info = el("div", "muted");
  private readonly autoOffer = el("input");
  private readonly combatRow = el("div", "button-row wrap");
  private readonly skillingRow = el("div", "button-row wrap");
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private key: string | null = null;

  constructor(private readonly game: EmberfallGame) {
    this.autoOffer.type = "checkbox";
    this.autoOffer.addEventListener("change", () => game.setAutoOffer(this.autoOffer.checked));
    this.root.append(
      el("div", "panel-head blessing-head", el("div", "section-title", "Blessings (Prayer)"), this.bar.root,
        el("label", "muted", this.autoOffer, " Offer bones from the bank when prayer runs low")),
      this.info,
      el("div", "list-heading", "In combat"), this.combatRow,
      el("div", "list-heading", "While skilling"), this.skillingRow);
  }

  refresh(): void {
    const g = this.game;
    const lvl = g.skills.level(SkillId.Prayer);
    const key = `${lvl}`;
    if (key !== this.key) {
      this.key = key;
      this.buttons.clear();
      for (const [row, context] of [[this.combatRow, "combat"], [this.skillingRow, "skilling"]] as const) {
        clear(row);
        const all = g.content.blessings.filter(b => b.context === context);
        for (const b of all.filter(x => x.level <= lvl)) {
          const btn = button(b.name, () => g.toggleBlessing(b.id), "btn-small");
          btn.title = `${b.mods.map(m => describeMod(m)).join(", ")}. Uses ${(b.drain * g.prayerDrainMultiplier).toFixed(3)} prayer a second while ${context === "combat" ? "you fight" : "you train a non-combat skill"}.`;
          this.buttons.set(b.id, btn);
          row.appendChild(btn);
        }
        const next = all.find(x => x.level > lvl);
        if (next) row.appendChild(el("span", "muted", `Next: ${next.name} at Prayer ${next.level}.`));
      }
    }
    for (const [id, b] of this.buttons) {
      const on = g.activeBlessings.has(id);
      toggle(b, "selected", on);
      b.disabled = !on && !!g.blessingProblem(id);
    }
    this.autoOffer.checked = g.autoOffer;
    const bones = g.offerableBones.reduce((t, id) => t + g.bank.count(id), 0);
    setText(this.info, `${g.activeBlessings.size} of ${g.blessingSlots} blessing slots used (one more every 20 Prayer levels). ` +
      `Blessings only use prayer while they're working, and less as your Prayer rises. You have ${fmt(bones)} bones to offer; ` +
      `prayer potions you keep up are drunk first. Prayer comes back slowly while you rest.`);
  }

  frame(): void {
    const g = this.game;
    const drain = g.prayerDrain;
    this.bar.set(g.prayerPoints / g.maxPrayer, `Prayer ${Math.floor(g.prayerPoints)} / ${g.maxPrayer}${drain > 0 ? ` (-${drain.toFixed(2)}/s)` : ""}`);
  }
}

/** Imbue rings, amulets and charms from the bank with a random effect, or re-roll one. */
export class AltarPanel {
  readonly root = el("div", "altar");
  private readonly list = el("div", "card-grid");
  private key = "";

  constructor(private readonly game: EmberfallGame) {
    this.root.append(
      el("div", "section-title", "The altar: imbue jewellery"),
      el("div", "muted", `Spend sigils and gold to give a ring, amulet or charm from your bank one random effect, out of ${ImbueEffects.length}: ` +
        "attack speed, critical damage, damage, damage reduction, dodge, maximum HP, healing on kills, gathering or production speed, " +
        "skill XP, double gathering yield, saved materials, drop chance, gold, or rare finds. Better gems and settings roll stronger effects. " +
        "Re-rolling an imbued piece always gives a different effect."),
      this.list);
  }

  refresh(): void {
    const g = this.game;
    const pieces: string[] = [];
    for (let i = 0; i < g.bank.usedSlots; i++) {
      const id = g.bank.get(i).itemId;
      if (g.imbueBase(id) && !pieces.includes(id)) pieces.push(id);
    }
    const key = [pieces.join(","), g.gold, g.skills.level(SkillId.Sigilcraft), ...pieces.map(id => g.imbueProblem(id) ?? "")].join("|");
    if (key === this.key) return;
    this.key = key;
    clear(this.list);
    if (pieces.length === 0) {
      this.list.appendChild(el("div", "muted", "No jewellery in your bank. Craft rings, amulets and charms with Crafting."));
      return;
    }
    for (const id of pieces) {
      const def = g.def(id)!;
      const cost = g.imbueCostFor(id)!;
      const problem = g.imbueProblem(id);
      const effect = def.imbueOf ? (def.description.split("Imbued: ")[1] ?? "").replace(/\.$/, "") : "Not imbued";
      const go = button(def.imbueOf ? "Re-roll" : "Imbue", () => g.imbue(id), "btn-primary");
      go.disabled = !!problem;
      this.list.appendChild(el("div", "card",
        el("div", "card-main",
          el("div", "card-title", def.name + (g.bank.count(id) > 1 ? ` x${fmt(g.bank.count(id))}` : "")),
          el("div", def.imbueOf ? "note" : "muted", effect),
          el("div", "muted", `Costs ${cost.sigils} ${g.def(cost.sigil)!.name.toLowerCase()}s and ${fmt(cost.gold)} gold. Sigilcraft ${cost.level}, ${fmt(cost.xp)} XP.`),
          problem ? el("div", "note bad", problem) : null),
        el("div", "card-buttons", go)));
    }
  }
}
