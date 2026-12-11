import { AbilityInfo, ActivityDef, AllSkills, MaxLevel, SkillCategory, SkillId, SkillInfo, XpTable } from "../../core/basics";
import { EmberfallGame, formatDuration } from "../../core/game";
import type { App, Tab } from "../app";
import { Bar, button, clear, el, fmt, pct, setText, toggle } from "../dom";
import { AltarPanel, BlessingPanel } from "../prayer";

interface SkillRow {
  root: HTMLButtonElement;
  level: HTMLElement;
  bar: Bar;
}

interface ActivityRow {
  def: ActivityDef;
  root: HTMLElement;
  stats: HTMLElement;
  note: HTMLElement;
  start: HTMLButtonElement;
  mastery: HTMLElement;
  masteryBar: Bar;
}

/** Skill list on the left, the chosen skill's activities on the right. */
export class SkillsTab implements Tab {
  readonly id = "skills";
  readonly label = "Skills";
  readonly root = el("section", "split");
  private readonly rows = new Map<SkillId, SkillRow>();
  private selected = SkillId.Mining;
  private showAll = false;
  private builtFor: SkillId | null = null;
  private builtLevel = 0;
  private activityRows: ActivityRow[] = [];

  private readonly title = el("div", "panel-title");
  private readonly desc = el("div", "muted");
  private readonly summary = el("div", "skill-summary");
  private readonly xpBar = new Bar("bar-xp");
  private readonly list = el("div", "activity-list");
  private readonly capeBox = el("div", "cape-box");
  private readonly showAllBox = el("input");
  private readonly groupRow = el("div", "recipe-tabs");
  private readonly groupBySkill = new Map<SkillId, string>();
  private readonly limitBox = el("div", "limit-box");
  private limitKey = "";
  private readonly blessings: BlessingPanel;
  private readonly altar: AltarPanel;
  private readonly extraBox = el("div", "extra-box");

  constructor(private readonly app: App) {
    const g = app.game;
    this.blessings = new BlessingPanel(g);
    this.altar = new AltarPanel(g);
    const side = el("div", "panel skill-list", el("div", "panel-title", "Skills"));
    let category: SkillCategory | null = null;
    for (const s of AllSkills) {
      const cat = SkillInfo.category(s);
      if (cat !== category) {
        category = cat;
        side.appendChild(el("div", "list-heading", ["Gathering", "Production", "Combat", "Support"][cat]));
      }
      const row: SkillRow = { root: el("button", "skill-row"), level: el("span", "skill-level"), bar: new Bar("bar-thin") };
      row.root.type = "button";
      row.root.append(el("span", "skill-name", SkillInfo.name(s)), row.level, row.bar.root);
      row.root.addEventListener("click", () => {
        this.selected = s;
        this.app.markDirty();
      });
      this.rows.set(s, row);
      side.appendChild(row.root);
    }
    side.appendChild(el("div", "total-level", ""));

    this.showAllBox.type = "checkbox";
    this.showAllBox.addEventListener("change", () => {
      this.showAll = this.showAllBox.checked;
      this.builtFor = null;
      this.app.markDirty();
    });

    this.root.append(side, el("div", "panel grow",
      el("div", "panel-head", this.title, el("label", "muted", this.showAllBox, " Show all")),
      this.desc, this.xpBar.root, this.summary, this.limitBox, this.capeBox, this.extraBox, this.groupRow, this.list));
  }

  /** Opens a skill's page (used by "Imbue at the altar"). */
  selectSkill(s: SkillId): void {
    this.selected = s;
    this.app.markDirty();
  }

  frame(): void {
    if (this.selected === SkillId.Prayer) this.blessings.frame();
  }

  refresh(): void {
    const g = this.app.game;
    for (const [s, row] of this.rows) {
      setText(row.level, String(g.skills.level(s)));
      row.bar.set(g.skills.progress(s));
      toggle(row.root, "active", s === this.selected);
      toggle(row.root, "training", g.currentActivity?.skill === s);
    }
    const total = this.root.querySelector(".total-level") as HTMLElement;
    setText(total, `Total level ${g.skills.totalLevel}`);

    const s = this.selected;
    const lvl = g.skills.level(s);
    const xp = g.skills.getXp(s);
    setText(this.title, `${SkillInfo.name(s)} - Level ${lvl}`);
    setText(this.desc, SkillInfo.description(s));
    if (lvl >= MaxLevel) this.xpBar.set(1, `${fmt(xp)} xp (max level)`);
    else this.xpBar.set(g.skills.progress(s), `${fmt(xp - XpTable.xpForLevel(lvl))} / ${fmt(XpTable.xpForLevel(lvl + 1) - XpTable.xpForLevel(lvl))} xp`);
    setText(this.summary, this.summaryText(g, s));

    const extra = s === SkillId.Prayer ? this.blessings.root : s === SkillId.Sigilcraft ? this.altar.root : null;
    if (this.extraBox.firstChild !== extra) this.extraBox.replaceChildren(...(extra ? [extra] : []));
    if (s === SkillId.Prayer) this.blessings.refresh();
    if (s === SkillId.Sigilcraft) this.altar.refresh();

    clear(this.capeBox);
    if (g.canClaimSkillcape(s)) this.capeBox.appendChild(button(`Claim the ${SkillInfo.name(s)} mastery cloak`, () => g.claimSkillcape(s), "btn-primary"));

    if (SkillInfo.category(s) === SkillCategory.Combat) {
      if (this.builtFor !== s) {
        clear(this.list);
        this.activityRows = [];
        this.builtFor = s;
        this.list.appendChild(el("div", "muted", "Combat skills train by fighting on the Combat tab. Pick a training stance there to choose which skills your XP goes to."));
      }
      return;
    }
    if (s === SkillId.Slayer) {
      if (this.builtFor !== s) {
        clear(this.list);
        this.activityRows = [];
        this.builtFor = s;
        this.list.append(el("div", "muted", "Slayer trains by killing monsters on a task from a slayer master: XP equal to each monster's HP, and points and slayer tokens for every finished task."),
          el("div", "button-row", button("Open the Slayer tab", () => this.app.show("slayer"), "btn-primary")));
      }
      return;
    }
    if (s === SkillId.Farming) {
      if (this.builtFor !== s) {
        clear(this.list);
        this.activityRows = [];
        this.builtFor = s;
        this.list.append(el("div", "muted", "Farming happens on the Farm tab: buy or find seeds, plant them in your patches, and harvest when they're grown. Crops keep growing while you do other things, and offline."),
          el("div", "button-row", button("Open the Farm tab", () => this.app.show("farm"), "btn-primary")));
      }
      return;
    }
    this.refreshLimit(g, s);
    if (this.builtFor !== s || this.builtLevel !== lvl) this.buildActivities(g, s);
    for (const row of this.activityRows) this.updateActivity(g, row);
  }

  /** Gathering limit, and the guilds for this skill. */
  private refreshLimit(g: EmberfallGame, s: SkillId): void {
    if (!g.hasGatherLimit(s)) {
      if (this.limitKey !== "") {
        this.limitKey = "";
        clear(this.limitBox);
      }
      return;
    }
    const left = Math.max(0, Math.floor(g.poolLeft(s) / 10) * 10);
    const limit = g.gatherLimit(s);
    const guild = g.guildFor(s);
    const guilds = g.content.guilds.filter(x => x.skill === s);
    const key = [s, left, limit, guild?.id, g.region.id, g.isTraveling, guilds.map(x => g.guildProblem(x) ?? "ok").join("|")].join(";");
    if (key === this.limitKey) return;
    this.limitKey = key;
    clear(this.limitBox);
    const where = guild ? `in the ${guild.name}` : "outside guilds";
    this.limitBox.append(el("div", null, `Gathering limit ${where}: ${formatDuration(left)} of ${formatDuration(limit)} of gathering left (refills fully every 20 minutes).`));
    const row = el("div", "button-row wrap");
    for (const x of guilds) {
      const region = g.content.regions.get(x.regionId)!;
      const problem = g.guildProblem(x);
      const here = g.guild === x;
      const b = button(here ? `Leave the ${x.name}` : `${x.expert ? "Expert area" : "Guild"}: ${x.name} (${region.name}, ${x.poolMultiplier}x)`,
        () => (here ? g.leaveGuild() : g.enterGuild(x.id)), here ? "btn-small btn-danger" : "btn-small");
      b.disabled = !here && !!problem;
      b.title = problem ?? `${x.description} ${x.poolMultiplier}x the gathering limit, +${Math.round(x.xpBonus * 100)}% XP, and every ${SkillInfo.name(s)} spot in one place.`;
      row.appendChild(b);
    }
    this.limitBox.appendChild(row);
  }

  private buildActivities(g: EmberfallGame, s: SkillId): void {
    clear(this.list);
    clear(this.groupRow);
    this.activityRows = [];
    this.builtFor = s;
    const lvl = g.skills.level(s);
    this.builtLevel = lvl;
    let all = g.content.activities.forSkill(s);
    const groups = [...new Set(all.map(a => a.group).filter(x => x))];
    if (groups.length > 1) {
      let current = this.groupBySkill.get(s);
      if (!current || !groups.includes(current)) {
        const training = g.currentActivity?.skill === s ? g.currentActivity.group : "";
        const best = [...all].reverse().find(a => a.level <= lvl);
        current = training || best?.group || groups[0];
        this.groupBySkill.set(s, current);
      }
      for (const name of groups) {
        const unlocked = all.filter(a => a.group === name && a.level <= lvl).length;
        const b = button(name + (unlocked ? "" : " (locked)"), () => {
          this.groupBySkill.set(s, name);
          this.builtFor = null;
          this.app.markDirty();
        }, "btn-small tab-btn");
        toggle(b, "selected", name === current);
        this.groupRow.appendChild(b);
      }
      all = all.filter(a => a.group === current);
    }
    // Show what you can do, plus the next few unlocks (or everything with "Show all").
    const locked = all.filter(a => a.level > lvl);
    const visible = this.showAll ? all : all.filter(a => a.level <= lvl).concat(locked.slice(0, 3));
    for (const a of visible) {
      const row: ActivityRow = {
        def: a,
        root: el("div", "card activity"),
        stats: el("div", "muted"),
        note: el("div", "note"),
        start: button("Start", () => g.goAndStartActivity(a.id), "btn-primary"),
        mastery: el("div", "mastery-line"),
        masteryBar: new Bar("bar-thin bar-mastery"),
      };
      const io = el("div", "io");
      const name = (id: string) => g.def(id)?.name ?? id;
      if (a.inputs.length) io.appendChild(el("span", null, "Uses " + a.inputs.map(i => `${i.count} ${name(i.itemId)}`).join(", ") + "  ->  "));
      const gives = a.outputs.map(o => `${o.count} ${name(o.itemId)}`);
      if (a.gold) gives.unshift(`${a.gold[0]}-${a.gold[1]} gold`);
      io.appendChild(el("span", null, gives.length ? "Gives " + gives.join(", ") : "XP only"));
      if (a.extras.length) io.appendChild(el("div", "muted", "Sometimes: " + a.extras.map(x => `${name(x.itemId)} (${Math.round(x.chance * 100)}%)`).join(", ")));
      row.root.append(el("div", "card-main", el("div", "card-title", a.name), row.stats, io, row.mastery, row.masteryBar.root, row.note), el("div", "card-buttons", row.start));
      this.activityRows.push(row);
      this.list.appendChild(row.root);
    }
    if (!this.showAll && locked.length > 3) this.list.appendChild(el("div", "muted", `${locked.length - 3} more unlocks later. Tick "Show all" to see them.`));
  }

  private updateActivity(g: EmberfallGame, row: ActivityRow): void {
    const a = row.def;
    const secs = g.cycleSeconds(a);
    const fail = g.failChance(a);
    const perHour = (3600 / secs) * (1 - fail);
    const tool = a.tool ? `needs ${g.content.toolTierName(a.tool, a.toolTier)} or better - ` : "";
    const failText = a.failBase > 0 ? ` - ${fail > 0 ? Math.round(fail * 100) + "% fail" : "never fails"}` : "";
    setText(row.stats, `Level ${a.level} - ${tool}${fmt(a.xp)} xp, ${secs.toFixed(1)}s${failText} - ~${fmt(perHour)}/hr, ${fmt(perHour * a.xp * g.xpMultiplier)} xp/hr`);
    const ml = g.masteryLevel(a);
    const bonus = (g.masteryBonusChance(a) * 100).toFixed(1);
    setText(row.mastery, `Mastery ${ml}${ml >= 99 ? " (mastered)" : ""}: +${(g.masterySpeed(a) * 100).toFixed(1)}% speed, ${bonus}% ${a.isGathering ? "double haul" : "materials kept"}` +
      `${a.failBase > 0 ? `, ${Math.round((ml / 150) * 100)}% fewer fails` : ""}${g.masteryXpBonus(a) > 0 ? `, +${Math.round(g.masteryXpBonus(a) * 100)}% XP` : ""}`);
    row.masteryBar.set(g.masteryProgress(a));
    const problem = g.runProblem(a);
    const current = g.currentActivity === a;
    const session = current && g.sessionAttempts > 0 ? ` ${fmt(g.sessionFails)} of ${fmt(g.sessionAttempts)} attempts failed.` : "";
    setText(row.note, current ? "Training now." + session : problem ?? "");
    toggle(row.note, "bad", !current && !!problem);
    toggle(row.root, "active", current);
    toggle(row.root, "locked", !g.levelMet(a));
    const away = !g.availableHere(a) || g.isTraveling;
    const reachable = !away || (!!g.nearestRegionFor(a) && g.regionsFor(a).length > 0) || g.regionsFor(a).length === 0;
    row.start.disabled = current || !g.character.creationComplete || !g.levelMet(a) || !reachable;
    setText(row.start, current ? "Training" : away && g.regionsFor(a).length > 0 ? "Travel & start" : "Start");
  }

  private summaryText(g: EmberfallGame, s: SkillId): string {
    const lvl = g.skills.level(s);
    if (SkillInfo.category(s) === SkillCategory.Combat) {
      if (s === SkillId.Vitality) return `Gets 25% of the XP from every fight, whatever your stance. Maximum HP ${g.maxHitpoints}.`;
      const prof = EmberfallGame.proficiency(lvl);
      const dmg = Math.floor(lvl / 10);
      let text: string;
      switch (s) {
        case SkillId.Attack:
          text = `Proficiency +${prof} to melee attack rolls (2 + 1 per 10 levels). Melee weapon tiers unlock at 1, 10, 20, 35, 50 and 65.`;
          break;
        case SkillId.Strength:
          text = `+${dmg} melee damage on every hit (1 per 10 levels). Strength doesn't affect accuracy; Attack does.`;
          break;
        case SkillId.Defense:
          text = `Proficiency +${prof} to saving throws against monster abilities. Armour tiers unlock at 1, 10, 20, 35, 50 and 65.`;
          break;
        case SkillId.Archery:
          text = `Proficiency +${prof} to archery attack rolls and +${dmg} archery damage. Bow tiers unlock at 1, 10, 20, 35, 50 and 65.`;
          break;
        default:
          text = `Proficiency +${prof} to spell attack rolls and spell save DC, and +${dmg} spell damage. Staff tiers unlock at 1, 10, 20, 35, 50 and 65.`;
      }
      if (s === SkillId.Magic) {
        const next = g.content.spells.all.find(sp => sp.level > lvl);
        if (next) text += ` Next spell: ${next.name} at level ${next.level}.`;
      }
      return text;
    }
    const gov = SkillInfo.governingAbility(s);
    let text = `Governed by ${AbilityInfo.shortName(gov)} (${AbilityInfo.formatModifier(g.mod(gov))}). Speed ${pct(g.skillSpeed(s) - 1)}.`;
    if (s === SkillId.Agility) text += ` Your Agility adds ${pct(g.agilitySpeedBonus)} speed to every skill.`;
    if (s === SkillId.Prayer) text += ` Bones you offer automatically to keep blessings up give Prayer XP too.`;
    if (s === SkillId.Firemaking && g.bonfireLeft > 0) text += ` Warm from your fire: +3% XP for ${formatDuration(g.bonfireLeft)}.`;
    if (s === SkillId.Construction) text += " Use what you make on the House tab.";
    if (s === SkillId.Sigilcraft) text += " Spells use one sigil per cast; sigil mantles save some. Imbue jewellery at the altar below.";
    const next = g.content.activities.forSkill(s).find(a => a.level > lvl);
    if (next) {
      const remaining = XpTable.xpForLevel(next.level) - g.skills.getXp(s);
      text += ` Next unlock: ${next.name} at level ${next.level}.`;
      if (g.currentActivity?.skill === s) {
        const xpPerSec = (g.currentActivity.xp * g.xpMultiplier) / g.cycleSeconds(g.currentActivity);
        if (xpPerSec > 0) text += ` About ${formatDuration(remaining / xpPerSec)} at this rate.`;
      }
    }
    return text;
  }
}
