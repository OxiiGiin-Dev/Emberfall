import { SkillInfo } from "../../core/basics";
import { Ancestries, Classes } from "../../core/classes";
import { Pets, describePetSource } from "../../core/pets";
import { Dungeons } from "../../core/dungeons";
import { describeHouseBonus } from "./house";
import { Ability, AbilityInfo, AllAbilities, ArmourWeight, CombatStyle } from "../../core/basics";
import { CharacterSheet } from "../../core/character";
import { CombatStyles } from "../../core/combat";
import { EmberfallGame, formatDuration } from "../../core/game";
import { PassiveStat } from "../../core/feats";
import type { App, Tab } from "../app";
import { button, clear, el, fmt, pct, setText } from "../dom";

interface AbilityRow {
  score: HTMLElement;
  bonus: HTMLElement;
  mod: HTMLElement;
  plus: HTMLButtonElement;
  minus: HTMLButtonElement;
}

/** The D&D character sheet: abilities, point-buy or level-up points, and derived stats. */
export class CharacterTab implements Tab {
  readonly id = "character";
  readonly label = "Character";
  readonly root = el("section");
  private readonly rows = new Map<Ability, AbilityRow>();
  private readonly pointsLabel = el("div", "points-label");
  private readonly modeLabel = el("div", "muted");
  private readonly confirmBtn: HTMLButtonElement;
  private readonly resetBtn: HTMLButtonElement;
  private readonly nameInput = el("input", "name-input");
  private readonly combatStats = el("div", "stat-list");
  private readonly idleStats = el("div", "stat-list");
  private confirmNewGame = false;
  private readonly newGameBtn: HTMLButtonElement;

  constructor(private readonly app: App) {
    const g = app.game;
    this.nameInput.maxLength = 20;
    this.nameInput.addEventListener("change", () => g.rename(this.nameInput.value));

    this.confirmBtn = button("Confirm", () => g.confirmAbilities(), "btn-primary");
    this.resetBtn = button("Reset", () => g.resetPendingAbilities());
    this.newGameBtn = button("Start a new game", () => this.onNewGame(), "btn-danger btn-small");

    const table = el("div", "ability-table",
      el("div", "ability-row ability-head", el("span", "ab-name", "Ability"), el("span", "ab-score", "Score"),
        el("span", "ab-bonus", "Bonus"), el("span", "ab-mod", "Mod"), el("span", "ab-buttons", ""), el("span", "ab-effects", "Effects per +1 modifier")));
    for (const a of AllAbilities) {
      const row: AbilityRow = {
        score: el("span", "ab-score"),
        bonus: el("span", "ab-bonus"),
        mod: el("span", "ab-mod"),
        plus: button("+", () => g.increaseAbility(a), "btn-small btn-square"),
        minus: button("-", () => g.decreaseAbility(a), "btn-small btn-square"),
      };
      this.rows.set(a, row);
      table.appendChild(el("div", "ability-row",
        el("span", "ab-name", el("b", null, AbilityInfo.shortName(a)), " ", el("span", "muted", AbilityInfo.name(a))),
        row.score, row.bonus, row.mod,
        el("span", "ab-buttons", row.minus, row.plus),
        el("span", "ab-effects", el("div", "effect-combat", AbilityInfo.combatEffect(a)), el("div", "effect-idle", AbilityInfo.idleEffect(a)))));
    }

    this.root.append(
      el("div", "panel",
        el("div", "panel-head", el("div", "panel-title", "Character"), el("label", "name-label", "Name ", this.nameInput)),
        this.modeLabel, this.pointsLabel, table,
        el("div", "button-row", this.minusAllHint(), this.resetBtn, this.confirmBtn)),
      this.buildPanel,
      el("div", "two-col",
        el("div", "panel", el("div", "panel-title", "Combat"), this.combatStats),
        el("div", "panel", el("div", "panel-title", "Skilling and idle"), this.idleStats)),
      this.petsPanel,
      el("div", "panel danger-zone", el("div", "muted", "Wipes this save and starts over from character creation."), this.newGameBtn));
  }

  private minusAllHint(): HTMLElement {
    return el("span", "muted grow", "Points are pending until you confirm, so you can undo mistakes.");
  }

  private onNewGame(): void {
    if (!this.confirmNewGame) {
      this.confirmNewGame = true;
      this.newGameBtn.textContent = "Click again to wipe your save";
      setTimeout(() => {
        this.confirmNewGame = false;
        this.newGameBtn.textContent = "Start a new game";
      }, 4000);
      return;
    }
    this.confirmNewGame = false;
    this.app.game.newGame();
  }

  private readonly petsPanel = el("div", "panel pets");
  private petsKey = "";
  private readonly buildPanel = el("div", "panel");
  private buildKey = "";

  /** Class and ancestry: pick them (free the first time), see what each gives and when. */
  private refreshBuild(): void {
    const g = this.app.game;
    const key = [g.classId, g.ancestryId, g.character.level, Math.floor(g.gold / 1000)].join("|");
    if (key === this.buildKey && this.buildPanel.childElementCount) return;
    this.buildKey = key;
    const classGrid = el("div", "card-grid");
    for (const c of Classes) {
      const mine = g.classId === c.id;
      const b = button(mine ? "Your class" : g.classId ? `Retrain (${fmt(g.classChangeCost)} gold)` : "Choose", () => g.chooseClass(c.id), "btn-small");
      b.disabled = mine || g.gold < g.classChangeCost;
      classGrid.append(el("div", "card" + (mine ? " active" : ""),
        el("div", "card-main",
          el("div", "card-title", `${c.name} (${c.primary})`),
          el("div", "muted", c.description),
          ...c.features.map(f => el("div", mine && g.character.level >= f.level ? "good" : "muted", `${f.level}: ${f.name}. ${f.text}`))),
        el("div", "card-buttons", b)));
    }
    const ancestryGrid = el("div", "card-grid");
    for (const a of Ancestries) {
      const mine = g.ancestryId === a.id;
      const b = button(mine ? "Your ancestry" : g.ancestryId ? `Change (${fmt(g.ancestryChangeCost)} gold)` : "Choose", () => g.chooseAncestry(a.id), "btn-small");
      b.disabled = mine || g.gold < g.ancestryChangeCost;
      ancestryGrid.append(el("div", "card" + (mine ? " active" : ""),
        el("div", "card-main", el("div", "card-title", a.name), el("div", "muted", a.description),
          ...a.traits.map(t => el("div", mine ? "good" : "muted", `${t.name}: ${t.text}`))),
        el("div", "card-buttons", b)));
    }
    this.buildPanel.replaceChildren(
      el("div", "panel-head", el("div", "panel-title", "Class and ancestry"),
        el("span", "muted", `${g.ancestryDef?.name ?? "No ancestry"} ${g.classDef?.name.toLowerCase() ?? "adventurer"}, level ${g.character.level}`)),
      el("div", "muted", "Your class grants features as your character levels up (at 1, 5, 10, 20, 40 and 60); your ancestry gives its traits from the start. The first choice of each is free; changing later costs gold."),
      el("div", "section-title", "Class"), classGrid,
      el("div", "section-title", "Ancestry"), ancestryGrid);
  }

  private refreshPets(): void {
    const g = this.app.game;
    const key = [...g.pets].join();
    if (key === this.petsKey && this.petsPanel.childElementCount) return;
    this.petsKey = key;
    const named = (kind: string, id: string) => kind === "skill" ? SkillInfo.name(Number(id)) : kind === "monster" ? g.content.monsters.get(id)?.name ?? id
      : Dungeons.find(d => d.id === id)?.name ?? id;
    const grid = el("div", "card-grid");
    for (const p of Pets) {
      const owned = g.pets.has(p.id);
      grid.append(el("div", "card" + (owned ? " active" : " locked"),
        el("div", "card-main",
          el("div", "card-title", owned ? p.name : "???"),
          el("div", "muted", owned ? p.description : describePetSource(p.source, named)),
          el("div", owned ? "note" : "muted", p.bonuses.map(describeHouseBonus).join(", ")))));
    }
    this.petsPanel.replaceChildren(el("div", "panel-head", el("div", "panel-title", "Pets"), el("span", "muted", `${g.pets.size} of ${Pets.length} found. Every pet you own gives its bonus, always.`)), grid);
  }

  refresh(): void {
    this.refreshPets();
    this.refreshBuild();
    const g = this.app.game;
    const c = g.character;
    if (document.activeElement !== this.nameInput) this.nameInput.value = c.name;

    if (!c.creationComplete) {
      setText(this.modeLabel, `Character creation: D&D point-buy. Every score starts at ${CharacterSheet.CreationBaseScore}, the most is ${CharacterSheet.CreationMaxScore}, and higher scores cost more points.`);
      setText(this.pointsLabel, `${c.creationPointsRemaining} of ${CharacterSheet.CreationPointBudget} points left`);
      this.confirmBtn.textContent = "Confirm character";
    } else {
      setText(this.modeLabel, `Each character level gives ${CharacterSheet.PointsPerLevel} ability point. Scores go up to ${CharacterSheet.MaxScore}. Character XP is ${pct(CharacterSheet.CharacterXpShare)} of all skill XP.`);
      setText(this.pointsLabel, `${c.availablePoints} ability point${c.availablePoints === 1 ? "" : "s"} to spend`);
      this.confirmBtn.textContent = "Confirm";
    }
    this.confirmBtn.disabled = c.creationComplete && !c.hasPendingChanges;
    this.resetBtn.disabled = c.creationComplete ? c.pendingTotal === 0 : c.creationPointsSpent === 0;

    for (const [a, row] of this.rows) {
      const score = c.displayScore(a);
      const bonus = g.equipmentBonus(a) + g.passiveInt(a as number as PassiveStat);
      setText(row.score, String(score) + (c.pendingPoints(a) > 0 ? ` (+${c.pendingPoints(a)})` : ""));
      setText(row.bonus, bonus ? AbilityInfo.formatModifier(bonus) : "");
      setText(row.mod, AbilityInfo.formatModifier(AbilityInfo.modifier(score + bonus)));
      row.plus.disabled = !c.canIncrease(a);
      row.minus.disabled = !c.canDecrease(a);
    }

    this.fillStats(this.combatStats, this.combatLines(g));
    this.fillStats(this.idleStats, this.idleLines(g));
  }

  private fillStats(box: HTMLElement, lines: [string, string][]): void {
    clear(box);
    for (const [k, v] of lines) box.appendChild(el("div", "stat-row", el("span", "stat-key", k), el("span", "stat-val", v)));
  }

  private combatLines(g: EmberfallGame): [string, string][] {
    const attack = (style: CombatStyle) => {
      const hit = g.toHit(style), dmg = g.damageBonus(style);
      return `${hit >= 0 ? "+" : ""}${hit} to hit, ${dmg >= 0 ? "+" : ""}${dmg} damage`;
    };
    const armour = (): string => {
      switch (g.heaviestArmour) {
        case ArmourWeight.Heavy: return g.heavyArmourPieces > 0 ? `Heavy: no DEX to AC, -${g.heavyArmourPieces} spells` : "Heavy (Graceful Plate)";
        case ArmourWeight.Medium: return "Medium: DEX to AC max +2";
        case ArmourWeight.Light: return "Light: full DEX to AC";
        default: return "None";
      }
    };
    const s = (a: Ability) => { const v = g.saveBonus(a); return (v >= 0 ? "+" : "") + v; };
    return [
      ["Combat level", `${g.combatLevel}  (${CombatStyles.name(g.style)})`],
      ["Hit points", `${g.maxHitpoints}  (regen ${g.hpRegenPerSecond.toFixed(1)}/s in combat)`],
      ["Armor Class", String(g.armorClass)],
      ["Armour", armour()],
      ["Saving throws", `STR ${s(Ability.Strength)}, DEX ${s(Ability.Dexterity)}, CON ${s(Ability.Constitution)}, WIS ${s(Ability.Wisdom)}`],
      ["Melee", attack(CombatStyle.Melee)],
      ["Archery", attack(CombatStyle.Ranged)],
      ["Spells", `${attack(CombatStyle.Magic)}, save DC ${g.spellSaveDC}`],
      ["Mana", `${g.maxMana}  (+${g.manaRegen.toFixed(2)}/s)`],
      ["Critical hits", `${21 - g.critRange}-20, x${g.critDamage.toFixed(1)} damage`],
      ["Attack speed", pct(g.attackSpeed - 1) + `  (${g.playerAttackSeconds.toFixed(2)}s per attack)`],
      ["Dodge", pct(g.evasion)],
      ["Damage reduction", pct(g.damageReduction)],
    ];
  }

  private idleLines(g: EmberfallGame): [string, string][] {
    return [
      ["Skill XP", pct(g.xpMultiplier - 1, 0)],
      ["Double gathering yield", pct(g.bonusYieldChance, 1)],
      ["Save materials", pct(g.conservationChance, 1)],
      ["Rare finds", `1 in ${Math.round(1 / g.rareFindChance)}`],
      ["Gems while mining", `1 in ${Math.round(1 / g.gemChance)}`],
      ["Sell prices", pct(g.sellMultiplier - 1)],
      ["Worker speed", pct(g.workerSpeedMultiplier - 1)],
      ["Worker wages", pct(g.wageMultiplier - 1)],
      ["Offline progress cap", formatDuration(g.offlineCapSeconds)],
      ["Total skill level", String(g.skills.totalLevel)],
      ["Quest points", `${g.questPoints} / ${g.questPointsTotal}`],
    ];
  }
}
