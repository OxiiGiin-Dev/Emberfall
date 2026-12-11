import { EquipSlot, SkillId, slotLabel } from "../../core/basics";
import type { EmberfallGame } from "../../core/game";
import { BossTaskKills, MaxSlayerBlocks, SlayerMasters, SlayerRewards, SlayerTrinkets, familyOf, slayerLock } from "../../core/slayer";
import type { App, Tab } from "../app";
import { Bar, button, el, fmt } from "../dom";

/** Slayer: your task, the masters, and the rewards shop. */
export class SlayerTab implements Tab {
  readonly id = "slayer";
  readonly label = "Slayer";
  readonly root = el("section", "slayer-tab");
  private key = "";
  private readonly bar = new Bar("bar-xp");

  constructor(private readonly app: App) {}

  badge(): string {
    const g = this.app.game;
    return g.slayerTask ? ` (${g.slayerTask.left})` : "";
  }

  refresh(): void {
    const g = this.app.game;
    const t = g.slayerTask;
    const key = [JSON.stringify(t), g.slayerPoints, g.slayerTokens, g.slayerStreak, g.skills.level(SkillId.Slayer), g.combatLevel, g.autoSlayer,
      [...g.slayerBlocks].join(), [...g.slayerUnlocks].join(), g.inCombat, g.combatTarget?.id, g.isTraveling, g.region.id,
      SlayerTrinkets.map(x => g.countAnywhere(x.id)).join(), g.ownsSlayerPiece("slayer_helm"), g.bank.count("slayers_mask")].join("|");
    if (key === this.key) return;
    this.key = key;
    this.root.replaceChildren(this.taskPanel(g), this.mastersPanel(g), this.storePanel(g), this.rewardsPanel(g));
  }

  frame(): void {
    const t = this.app.game.slayerTask;
    if (t) this.bar.set((t.total - t.left) / t.total, `${fmt(t.total - t.left)} / ${fmt(t.total)} slain`);
  }

  private taskPanel(g: EmberfallGame): HTMLElement {
    const t = g.slayerTask;
    const auto = el("input");
    auto.type = "checkbox";
    auto.checked = g.autoSlayer;
    auto.addEventListener("change", () => g.setAutoSlayer(auto.checked));
    const panel = el("div", "panel",
      el("div", "panel-head", el("div", "panel-title", "Slayer task"),
        el("span", "points-label", `${fmt(g.slayerPoints)} points · ${fmt(g.slayerTokens)} tokens`), el("span", "muted", `Streak ${g.slayerStreak} · ${fmt(g.slayerTasksDone)} tasks done`)));
    if (!t) {
      panel.append(el("div", "muted", "No task. Pick a slayer master below. Every kill on task gives Slayer XP equal to the monster's HP; each finished task pays points (big bonuses every 10th task in a row) and slayer tokens for the store, more from tougher masters and creatures."));
    } else {
      const m = g.content.monsters.get(t.monsterId)!;
      const master = g.slayerMaster(t.masterId)!;
      const fighting = g.inCombat && g.combatTarget && g.isOnTask(g.combatTarget);
      const fight = button(fighting ? "Fighting" : "Fight your task", () => g.fightSlayerTask(), "btn-primary");
      fight.disabled = !!fighting;
      const region = g.monsterRegion(m);
      panel.append(
        el("div", "card-title", `${master.name}: slay ${fmt(t.total)} ${m.name.toLowerCase()} (level ${m.level}${region ? `, ${region.name}` : ""})`),
        this.bar.root,
        (() => {
          const kind = familyOf(m);
          const problem = g.slayerFightProblem(m);
          return el("div", problem ? "note bad" : "muted", problem ?? (kind
            ? `${kind}: any ${kind.toLowerCase()} boss you kill counts for ${BossTaskKills} toward this task.` : ""));
        })(),
        el("div", "muted", (() => {
          return `Finishing pays ${master.points} points (more on streaks) and ${fmt(g.slayerTaskTokens(t))} slayer tokens for the store.`;
        })()),
        el("div", "button-row", fight, el("label", "muted", auto, " When a task is done, take the next from the same master and go fight it")));
    }
    panel.append(el("div", "hint", "Elites of your task monster count too, and so do bosses of the same kind (an undead boss on an undead task). Slayer rewards, the Slayer's mask and the Elite hunter unlock only work against your task."));
    return panel;
  }

  private mastersPanel(g: EmberfallGame): HTMLElement {
    const grid = el("div", "card-grid");
    for (const master of SlayerMasters) {
      const problem = g.slayerMasterProblem(master);
      const b = button("Get a task", () => g.takeSlayerTask(master.id), "btn-primary");
      b.disabled = !!problem;
      const options = g.slayerOptions(master);
      grid.append(el("div", "card" + (g.combatLevel < master.combatLevel || g.skills.level(SkillId.Slayer) < master.slayerLevel ? " locked" : ""),
        el("div", "card-main",
          el("div", "card-title", master.name),
          el("div", "muted", master.description),
          el("div", "io", `Needs combat ${master.combatLevel}${master.slayerLevel > 1 ? `, Slayer ${master.slayerLevel}` : ""}. Monsters level ${master.minLevel}-${master.maxLevel}, ${master.amount[0]}-${master.amount[1]} kills, ${master.points} points a task.`),
          el("div", "muted", options.length ? `Could assign: ${options.map(m => m.name).join(", ")}` : "Nothing they can assign you yet (Slayer level, region or quest)."),
          problem && !g.slayerTask ? el("div", "note bad", problem) : null),
        el("div", "card-buttons", b)));
    }
    return el("div", "panel", el("div", "panel-title", "Slayer masters"), grid);
  }

  /** Trinkets bought with gold: some creatures can't be fought without one. */
  private storePanel(g: EmberfallGame): HTMLElement {
    const grid = el("div", "card-grid");
    for (const t of SlayerTrinkets) {
      const have = g.countAnywhere(t.id);
      const problem = g.slayerTrinketProblem(t);
      const owned = !t.consumed && (have > 0 || g.wearingTrinket(t));
      const b = button(owned ? "Owned" : `Buy${t.pack > 1 ? " " + t.pack : ""} (${fmt(t.price)} tokens)`, () => g.buySlayerTrinket(t.id), "btn-small");
      b.disabled = !!problem;
      const foes = t.monsters.map(id => g.content.monsters.get(id)).filter(m => m).map(m => {
        const lock = slayerLock(m!);
        return m!.name + (lock ? ` (Slayer ${lock})` : "");
      });
      grid.append(el("div", "card" + (owned ? " active" : g.skills.level(SkillId.Slayer) < t.slayerLevel ? " locked" : ""),
        el("div", "card-main", el("div", "card-title", t.name), el("div", "muted", t.description),
          el("div", "io", `Needed for: ${foes.join(", ")}`),
          el("div", "io", t.consumed ? `Slayer ${t.slayerLevel} · one used per kill · you have ${fmt(have)}`
            : `${t.slot === EquipSlot.MainHand ? "Wielded" : "Worn"} in your ${slotLabel(t.slot).toLowerCase()} slot · Slayer ${t.slayerLevel}${g.def(t.id)?.defense ? ` · +${g.def(t.id)!.defense} defence` : ""}`)),
        el("div", "card-buttons", b)));
    }
    {
      const owned = g.ownsSlayerPiece("slayer_helm");
      const problem = g.slayerHelmProblem();
      const b = button(owned ? "Owned" : "Assemble", () => g.assembleSlayerHelm(), "btn-small");
      b.disabled = owned || !!problem;
      grid.append(el("div", "card" + (owned ? " active" : g.slayerUnlocks.has("slayer_helm") ? "" : " locked"),
        el("div", "card-main", el("div", "card-title", "Slayer helm"),
          el("div", "muted", "The Slayer's mask, wax earmuffs and ash respirator joined into one head piece that counts as all three."),
          el("div", "io", "Worn in your head slot · Slayer 55 · +12 defence · needs the Slayer helm unlock (rewards)"),
          problem && !owned ? el("div", "note", problem) : null),
        el("div", "card-buttons", b)));
    }
    return el("div", "panel", el("div", "panel-head", el("div", "panel-title", "Slayer store"), el("span", "points-label", `${fmt(g.slayerTokens)} tokens`)), grid,
      el("div", "hint", "Some creatures can only be fought by a trained slayer, and some can only be fought while you wear or wield the right gear (put on for you when the fight starts if it's in your bank), on a task or not. Salt and holy water just need to be in your bank. Trinkets aren't needed in dungeons. Tokens come from finishing tasks: more from tougher masters, bigger tasks and higher-level creatures."));
  }

  private rewardsPanel(g: EmberfallGame): HTMLElement {
    const grid = el("div", "card-grid");
    for (const r of SlayerRewards) {
      const owned = !r.repeatable && g.slayerUnlocks.has(r.id);
      const b = button(owned ? "Owned" : `Buy (${fmt(r.cost)})`, () => g.buySlayerReward(r.id), "btn-small");
      b.disabled = owned || !!g.slayerRewardProblem(r.id);
      grid.append(el("div", "card" + (owned ? " active" : ""),
        el("div", "card-main", el("div", "card-title", r.name), el("div", "muted", r.description),
          el("div", "io", `${fmt(r.cost)} points${r.slayerLevel > 1 ? `, Slayer ${r.slayerLevel}` : ""}`)),
        el("div", "card-buttons", b)));
    }
    const blocks = [...g.slayerBlocks].map(id => g.content.monsters.get(id)!).filter(m => m);
    return el("div", "panel", el("div", "panel-title", "Rewards"), grid,
      el("div", "section-title", `Blocked monsters (${blocks.length}/${MaxSlayerBlocks})`),
      blocks.length ? el("div", "button-row wrap", ...blocks.map(m => button(`${m.name} (unblock)`, () => g.unblockMonster(m.id), "btn-small"))) : el("div", "muted", "None."),
      el("div", "hint", `Masters only assign monsters up to 20 levels above your Slayer level (${g.skills.level(SkillId.Slayer)}), and bosses from Slayer 50.`));
  }
}
