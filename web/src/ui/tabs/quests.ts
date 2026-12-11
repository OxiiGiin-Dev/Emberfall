import { SkillInfo } from "../../core/basics";
import { QuestDef, QuestObjectiveKind, QuestStatus, TrainingStances } from "../../core/combat";
import type { App, Tab } from "../app";
import { button, clear, el, fmt, setText, toggle } from "../dom";

interface QuestRow {
  def: QuestDef;
  root: HTMLButtonElement;
  status: HTMLElement;
}

function statusText(s: QuestStatus, ready: boolean): string {
  switch (s) {
    case QuestStatus.Locked: return "Locked";
    case QuestStatus.Available: return "Available";
    case QuestStatus.Active: return ready ? "Ready to hand in!" : "In progress";
    default: return "Complete";
  }
}

/** Quest list by area on the left, the selected quest on the right. */
export class QuestsTab implements Tab {
  readonly id = "quests";
  readonly label = "Quests";
  readonly root = el("section", "split");
  private readonly rows: QuestRow[] = [];
  private selected: string;
  private readonly points = el("div", "points-label");
  private readonly title = el("div", "panel-title");
  private readonly meta = el("div", "muted");
  private readonly desc = el("p", "quest-text");
  private readonly objectives = el("div", "quest-text");
  private readonly rewards = el("div", "quest-text");
  private readonly accept: HTMLButtonElement;
  private readonly handIn: HTMLButtonElement;

  constructor(private readonly app: App) {
    const g = app.game;
    const list = el("div", "panel quest-list", this.points);
    const ordered = g.content.regions.all.flatMap(r => g.content.quests.all.filter(q => q.area === r.name));
    let area = "";
    for (const q of ordered) {
      if (q.area !== area) list.appendChild(el("div", "list-heading", q.area));
      area = q.area;
      const row: QuestRow = { def: q, root: el("button", "quest-row"), status: el("div", "muted") };
      row.root.type = "button";
      row.root.append(el("div", "card-title", q.name), row.status);
      row.root.addEventListener("click", () => {
        this.selected = q.id;
        this.app.markDirty();
      });
      this.rows.push(row);
      list.appendChild(row.root);
    }
    this.selected = g.content.quests.all[0]?.id ?? "";
    this.accept = button("Accept quest", () => g.acceptQuest(this.selected), "btn-primary");
    this.handIn = button("Hand in", () => g.handInQuest(this.selected), "btn-primary");
    this.root.append(list, el("div", "panel grow",
      this.title, this.meta, this.desc,
      el("div", "section-title", "Objectives"), this.objectives,
      el("div", "section-title", "Rewards"), this.rewards,
      el("div", "button-row", this.accept, this.handIn)));
  }

  badge(): string {
    const ready = this.app.game.activeQuestsReady;
    return ready > 0 ? ` (${ready}!)` : "";
  }

  refresh(): void {
    const g = this.app.game;
    setText(this.points, `Quest points: ${g.questPoints} / ${g.questPointsTotal}`);
    for (const row of this.rows) {
      const state = g.questState(row.def.id);
      const ready = state === QuestStatus.Active && g.canHandIn(row.def.id);
      setText(row.status, statusText(state, ready));
      toggle(row.root, "active", row.def.id === this.selected);
      toggle(row.root, "locked", state === QuestStatus.Locked);
      toggle(row.root, "done", state === QuestStatus.Complete);
      toggle(row.root, "ready", ready);
    }

    const q = g.content.quests.get(this.selected);
    if (!q) return;
    const status = g.questState(q.id);
    setText(this.title, q.name);
    setText(this.meta, `${q.area}  ·  given by ${q.giver}  ·  ${q.questPoints} quest point${q.questPoints > 1 ? "s" : ""}  ·  ${statusText(status, g.canHandIn(q.id))}`);
    let desc = q.description;
    if (status === QuestStatus.Locked) desc += `\n\nRequires: ${q.requires.map(r => g.content.quests.get(r)?.name ?? r).join(", ")}.`;
    setText(this.desc, desc);

    clear(this.objectives);
    q.objectives.forEach((o, i) => {
      const have = g.objectiveProgress(q, i);
      let text = "";
      let hint = "";
      switch (o.kind) {
        case QuestObjectiveKind.Kill:
          text = `Defeat ${g.content.monsters.get(o.target)?.name ?? o.target}${o.amount > 1 ? " x" + o.amount : ""}`;
          if (status === QuestStatus.Active) text += `  (${have}/${o.amount})`;
          if (g.content.monsters.get(o.target)) hint = "Where: " + g.whereToFight(g.content.monsters.get(o.target)!);
          break;
        case QuestObjectiveKind.Deliver:
          text = `Bring ${o.amount} x ${g.def(o.target)?.name ?? o.target}  (have ${fmt(g.countAnywhere(o.target))})`;
          { const src = g.sourcesOf(o.target); if (src.length) hint = "How: " + src.join("; "); }
          break;
        case QuestObjectiveKind.ReachLevel:
          text = `Reach ${SkillInfo.name(o.skill)} level ${o.amount}  (${g.skills.level(o.skill)})`;
          break;
      }
      this.objectives.appendChild(el("div", "objective" + (have >= o.amount ? " done" : ""), (have >= o.amount ? "✓ " : "• ") + text));
      if (hint && have < o.amount) this.objectives.appendChild(el("div", "muted objective-hint", hint));
    });
    if (status === QuestStatus.Available && q.objectives.some(o => o.kind === QuestObjectiveKind.Kill))
      this.objectives.appendChild(el("div", "muted", "Kills count from when you accept the quest."));

    const rewards: string[] = [];
    if (q.rewardGold > 0) rewards.push(`${fmt(q.rewardGold)} gold`);
    if (q.rewardCombatXp > 0) rewards.push(`${fmt(q.rewardCombatXp)} combat XP, split by your training stance (${TrainingStances.describe(g.style, g.stance(g.style))}, 25% Vitality)`);
    for (const r of q.rewardXp) rewards.push(`${fmt(r.xp)} ${SkillInfo.name(r.skill)} XP`);
    for (const item of q.rewardItems) rewards.push(`${item.count} x ${g.def(item.itemId)?.name ?? item.itemId}`);
    if (q.rewardFeats > 0) rewards.push(q.rewardFeats > 1 ? `${q.rewardFeats} bonus feats` : "A bonus feat");
    if (q.unlocks) rewards.push("Unlocks " + q.unlocks);
    clear(this.rewards);
    for (const r of rewards) this.rewards.appendChild(el("div", null, "• " + r));

    this.accept.classList.toggle("hidden", status !== QuestStatus.Available);
    this.handIn.classList.toggle("hidden", status !== QuestStatus.Active);
    this.handIn.disabled = !g.canHandIn(q.id);
  }
}
