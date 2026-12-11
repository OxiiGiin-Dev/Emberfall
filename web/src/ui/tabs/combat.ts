import { CombatStyle, SkillId } from "../../core/basics";
import { DamageTypeNames } from "../../core/dnd";
import { Roles } from "../../core/bestiary";
import { affinityChips, matchupText } from "../affinity";
import { familyOf } from "../../core/slayer";
import { CombatStyles, MonsterDef, TrainingStances } from "../../core/combat";
import { ActiveSkills } from "../../core/feats";
import { describeMechanic } from "../../core/bosses";
import { formatDuration } from "../../core/game";
import type { RegionDef } from "../../core/regions";
import type { App, Tab } from "../app";
import { Bar, button, clear, el, fmt, setText, toggle } from "../dom";
import { BlessingPanel } from "../prayer";
import { SpellExtras } from "../../core/spellbook";
import { Maneuvers, Reactions, weaponPropsText } from "../../core/weapons";

const SectionKey = "emberfall_combat_sections";

/** A collapsible part of the fight panel. Remembers if you opened or closed it; otherwise follows a default. */
class Section {
  readonly root = document.createElement("details");
  private readonly summary = document.createElement("summary");
  constructor(readonly id: string, title: string, ...children: (HTMLElement | null)[]) {
    this.root.className = "fight-section";
    this.summary.textContent = title;
    this.root.append(this.summary, ...children.filter((c): c is HTMLElement => !!c));
    this.summary.addEventListener("click", () => setTimeout(() => {
      const saved = Section.load();
      saved[this.id] = this.root.open;
      try { localStorage.setItem(SectionKey, JSON.stringify(saved)); } catch { /* storage may be unavailable */ }
    }));
  }
  static load(): Record<string, boolean> {
    try { return JSON.parse(localStorage.getItem(SectionKey) ?? "{}") as Record<string, boolean>; } catch { return {}; }
  }
  /** Applies the saved state, or the default if the player hasn't chosen. */
  apply(saved: Record<string, boolean>, byDefault: boolean, note = ""): void {
    const open = saved[this.id] ?? byDefault;
    if (this.root.open !== open) this.root.open = open;
    this.summary.dataset.note = note;
  }
}

interface MonsterRow {
  def: MonsterDef;
  root: HTMLElement;
  kills: HTMLElement;
  lock: HTMLElement;
  fight: HTMLButtonElement;
  elite: HTMLButtonElement | null;
  matchup: HTMLElement;
}

const MaxFeed = 14;

/** Monster list by area, the fight panel with bars, stances, active skills, spells and the battle log. */
export class CombatTab implements Tab {
  readonly id = "combat";
  readonly label = "Combat";
  readonly root = el("section", "split");
  private readonly monsterRows: MonsterRow[] = [];
  private readonly regionHeads: { region: RegionDef; here: HTMLElement; go: HTMLButtonElement }[] = [];

  private readonly fightTitle = el("div", "panel-title");
  private readonly fightInfo = el("div", "muted");
  private readonly monsterInfo = el("div", "monster-info");
  private readonly monsterChips = el("div");
  private readonly monsterMatchup = el("div", "matchup");
  private shownMonster: MonsterDef | null = null;
  private readonly playerHp = new Bar("bar-hp");
  private readonly playerMana = new Bar("bar-mana");
  private readonly playerSwing = new Bar("bar-thin");
  private readonly monsterHp = new Bar("bar-enemy");
  private readonly monsterSwing = new Bar("bar-thin");
  private readonly monsterName = el("div", "fighter-name");
  private readonly status = el("div", "combat-status");
  private readonly eatButtons = new Map<number, HTMLButtonElement>();
  private readonly retreat: HTMLButtonElement;
  private readonly lootText = el("span", "muted");
  private readonly bankNow = button("Bank loot now", () => this.app.game.bankLootBag(false), "btn-small");
  private readonly bankEvery = el("select");
  private readonly retreatBox = el("input");
  private readonly lootRow = el("div", "button-row wrap", this.lootText, this.bankNow, el("span", "muted", "Send it home every"), this.bankEvery,
    el("label", "muted", this.retreatBox, " Retreat when out of food and under 30% HP"));
  private readonly stanceRow = el("div", "button-row wrap");
  private readonly stanceInfo = el("div", "muted");
  private stanceStyle: CombatStyle | null = null;
  private readonly stanceButtons: HTMLButtonElement[] = [];
  private readonly skillRow = el("div", "button-row wrap");
  private skillKey: string | null = null;
  private readonly skillViews: { id: string; use: HTMLButtonElement; auto: HTMLInputElement; root: HTMLElement }[] = [];
  private readonly spellRow = el("div", "button-row wrap");
  private readonly spellButtons = new Map<string, HTMLButtonElement>();
  private readonly supportRow = el("div", "button-row wrap");
  private readonly supportInfo = el("div", "muted");
  private readonly supportSelects: HTMLSelectElement[] = [];
  private readonly spellNext = el("div", "muted");
  private readonly maneuverRow = el("div", "button-row wrap");
  private readonly maneuverSelects: HTMLSelectElement[] = [];
  private readonly reactionSelect = el("select");
  private readonly maneuverInfo = el("div", "muted");
  private readonly sections = new Map<string, Section>();
  private readonly feed = el("div", "feed");
  private readonly potionRow = el("div", "button-row wrap");
  private potionKey: string | null = null;
  private readonly potionViews: { id: string; drink: HTMLButtonElement; auto: HTMLInputElement; root: HTMLElement }[] = [];
  private readonly blessings: BlessingPanel;
  private readonly ammoInfo = el("div", "muted");

  constructor(private readonly app: App) {
    const g = app.game;
    this.blessings = new BlessingPanel(g);
    const list = el("div", "panel monster-list");
    for (const region of g.content.regions.all) {
      const here = el("span", "here-tag");
      const go = button("Travel", () => g.travelTo(region.id), "btn-small");
      this.regionHeads.push({ region, here, go });
      list.appendChild(el("div", "region-head", el("div", "list-heading", region.name), el("span", "muted", `Lv ${region.levels}`), here, go));
      const monsters = g.content.monsters.all.filter(x => x.area === region.name && !x.eliteOf && !x.dungeon)
        .sort((x, y) => Number(x.isBoss) - Number(y.isBoss) || x.level - y.level);
      for (const m of monsters) {
        const elite = m.eliteId ? g.content.monsters.get(m.eliteId) : null;
        const row: MonsterRow = {
          def: m,
          root: el("div", "card monster" + (m.isBoss ? " boss" : "")),
          kills: el("div", "muted"),
          lock: el("div", "note bad"),
          fight: button("Fight", () => g.goAndFight(m.id), "btn-primary"),
          elite: elite ? button("Elite", () => g.goAndFight(elite.id), "btn-small btn-elite") : null,
          matchup: el("div", "matchup"),
        };
        if (row.elite && elite) row.elite.title = `${elite.name}, level ${elite.level}: ${elite.hitpoints} HP, AC ${elite.armorClass}, much better loot.`;
        row.root.append(el("div", "card-main",
          m.isBoss ? el("div", "boss-tag", "BOSS") : null,
          el("div", "card-title", `${m.name}  Lv ${m.level}`),
          el("div", "muted", `HP ${m.hitpoints} · AC ${m.armorClass} · hits +${m.toHit} for ${m.diceCount}d${m.diceSides}${m.damageBonus ? "+" + m.damageBonus : ""}`),
          affinityChips(m), row.matchup,
          m.abilities.length ? el("div", "muted", "Abilities: " + m.abilities.map(a => a.name).join(", ")) : null,
          m.mechanics.length ? el("div", "note bad", "Mechanics: " + m.mechanics.map(x => describeMechanic(x)).join(" ")) : null,
          row.kills, row.lock), el("div", "card-buttons", row.fight, row.elite));
        this.monsterRows.push(row);
        list.appendChild(row.root);
      }
    }

    this.retreat = button("Retreat", () => g.stopCombat("You retreat."), "btn-danger");
    for (const [v, label] of [[10, "10 kills"], [25, "25 kills"], [50, "50 kills"], [0, "never (by hand)"]] as [number, string][]) {
      const o = el("option", "", label);
      o.value = String(v);
      this.bankEvery.appendChild(o);
    }
    this.bankEvery.addEventListener("change", () => g.setBankEvery(Number(this.bankEvery.value)));
    this.retreatBox.type = "checkbox";
    this.retreatBox.addEventListener("change", () => g.setRetreatWhenOutOfFood(this.retreatBox.checked));
    this.lootRow.title = "Kill loot waits in your bag until it's sent home. Lose a fight and half of it is gone. Each kill in a row adds +1% gold and drops (up to +50%) until you bank or are beaten. Uniques always go straight home.";
    const eat = el("div", "button-row", this.retreat, el("span", "muted", "Auto-eat (from your bank) below:"));
    for (const p of [0, 30, 50, 70]) {
      const b = button(p === 0 ? "Off" : p + "%", () => g.setAutoEat(p / 100), "btn-small");
      this.eatButtons.set(p, b);
      eat.appendChild(b);
    }

    const sorted = [...g.content.spells.all].sort((a, b) => a.level - b.level);
    for (let slot = 0; slot < 2; slot++) {
      const sel = document.createElement("select");
      sel.appendChild(new Option(slot === 0 ? "Support slot: empty" : "2nd slot: empty", ""));
      for (const s of sorted.filter(x => x.support)) {
        const o = new Option(`${s.name} (Magic ${s.level}, ${s.mana}mp)`, s.id);
        o.title = s.description;
        sel.appendChild(o);
      }
      sel.onchange = () => { g.setSupportSpell(slot, sel.value || null); };
      this.supportSelects.push(sel);
      this.supportRow.appendChild(sel);
    }
    for (const spell of sorted.filter(x => !x.support)) {
      const b = button(spell.name, () => g.selectSpell(spell.id), "btn-small");
      b.title = `Magic ${spell.level}. ${spell.damageText()} ${DamageTypeNames[SpellExtras[spell.id]?.type ?? 0].toLowerCase()}${SpellExtras[spell.id]?.area ? ", hits everything in the fight" : ""}. ${spell.description}`;
      this.spellButtons.set(spell.id, b);
      this.spellRow.appendChild(b);
    }
    for (let slot = 0; slot < 2; slot++) {
      const sel = document.createElement("select");
      sel.appendChild(new Option(slot === 0 ? "Maneuver: none" : "2nd maneuver: none", ""));
      for (const m of Maneuvers) {
        const o = new Option(m.name + (m.meleeOnly ? " (melee)" : ""), m.id);
        o.title = m.text;
        sel.appendChild(o);
      }
      sel.onchange = () => { g.setManeuver(slot, sel.value || null); };
      this.maneuverSelects.push(sel);
      this.maneuverRow.appendChild(sel);
    }
    this.reactionSelect.append(new Option("Reaction: best available", "auto"), new Option("Reaction: none", "none"));
    for (const r of Reactions) {
      const o = new Option("Reaction: " + r.name, r.id);
      o.title = r.text;
      this.reactionSelect.appendChild(o);
    }
    this.reactionSelect.onchange = () => { g.setReaction(this.reactionSelect.value); };
    this.maneuverRow.appendChild(this.reactionSelect);
    const add = (sec: Section) => { this.sections.set(sec.id, sec); return sec.root; };

    this.root.append(list, el("div", "panel grow fight",
      this.fightTitle, this.fightInfo,
      el("div", "fighters",
        el("div", "fighter", el("div", "fighter-name", "You"), this.playerHp.root, this.playerMana.root, this.playerSwing.root),
        el("div", "versus", "vs"),
        el("div", "fighter", this.monsterName, this.monsterHp.root, this.monsterSwing.root, this.monsterChips, this.monsterMatchup, this.monsterInfo)),
      eat, this.lootRow, this.status,
      add(new Section("stance", "Training stance", this.stanceRow, this.stanceInfo)),
      add(new Section("abilities", "Abilities: class actions and feats", this.skillRow)),
      add(new Section("maneuvers", "Maneuvers and reactions", this.maneuverRow, this.maneuverInfo)),
      add(new Section("spells", "Spells", this.spellRow, this.spellNext, this.ammoInfo)),
      add(new Section("support", "Support spells", el("div", "muted", "Cast by themselves when useful; each uses your turn."), this.supportRow, this.supportInfo)),
      add(new Section("potions", "Potions", this.potionRow)),
      add(new Section("prayer", "Prayer", this.blessings.root)),
      add(new Section("log", "Battle log", this.feed))));

    g.onCombatLog.on(line => this.addFeed(line));
  }

  private addFeed(line: string): void {
    const cls = line.includes("CRITICAL") ? " crit" : line.includes("defeated") ? " kill" : line.startsWith("The ") && line.includes("hits you") ? " hurt" : "";
    this.feed.insertBefore(el("div", "feed-line" + cls, line), this.feed.firstChild);
    while (this.feed.childElementCount > MaxFeed) this.feed.lastElementChild?.remove();
  }

  refresh(): void {
    const g = this.app.game;
    const m = g.combatTarget;
    setText(this.fightTitle, m ? `Fighting: ${m.name}${g.inCombat && g.adds.length ? ` (+${g.adds.filter(a => a.hp > 0).length} more)` : ""}` : "Not fighting");
    const style = g.style;
    setText(this.fightInfo, `Combat level ${g.combatLevel}. Style: ${g.isUnarmed ? "Unarmed (strike, kick or block)" : CombatStyles.name(style) + " (from your weapon)"}. ${g.toHit(style) >= 0 ? "+" : ""}${g.toHit(style)} to hit, ${g.damageBonus(style) >= 0 ? "+" : ""}${g.damageBonus(style)} damage (${DamageTypeNames[g.attackDamageType].toLowerCase()}), AC ${g.armorClass}.`);
    setText(this.monsterName, m ? `${m.name} (Lv ${m.level})` : "-");
    if (m !== this.shownMonster) {
      this.shownMonster = m;
      this.monsterChips.replaceChildren(...(m ? [affinityChips(m)] : []));
    }
    if (m) {
      const mu = matchupText(m, g.attackDamageType);
      setText(this.monsterMatchup, mu.text);
      this.monsterMatchup.className = "matchup " + mu.cls;
    } else setText(this.monsterMatchup, "");
    setText(this.monsterInfo, m ? [m.description + (familyOf(m) ? ` (${familyOf(m)}, ${Roles[m.role].name.toLowerCase()})` : ""), ...m.abilities.map(a => a.describe()), ...m.mechanics.map(x => "Mechanic: " + describeMechanic(x))].join("\n") : "Pick a monster. Weapons deal slashing, piercing or bludgeoning damage; spells and elemental gear deal the rest.");
    this.retreat.disabled = !g.inCombat;
    const m2 = g.combatTarget;
    const danger = g.inCombat ? g.dangerBonus(m2) : 0;
    setText(this.lootText, `Loot bag: ${fmt(g.lootBagSize)} items, ${fmt(Math.floor(g.lootBagGold))} gold at risk · streak ${g.killStreak} (+${Math.round(g.streakBonus * 100)}% loot)${danger > 0 ? ` · above your level: +${Math.round(danger * 100)}% XP and loot` : ""}`);
    this.bankNow.disabled = g.lootBagSize === 0 && g.lootBagGold <= 0;
    if (this.bankEvery.value !== String(g.bankEvery)) this.bankEvery.value = String(g.bankEvery);
    this.retreatBox.checked = g.retreatWhenOutOfFood;

    for (const h of this.regionHeads) {
      const isHere = h.region === g.region && !g.isTraveling;
      const heading = g.travelTarget === h.region ? "Travelling here" : isHere ? "You are here" : "";
      setText(h.here, heading);
      const problem = g.regionProblem(h.region);
      h.go.classList.toggle("hidden", isHere || g.travelTarget === h.region);
      setText(h.go, problem ? `Needs level ${h.region.minCharacterLevel}` : `Travel (${g.travelSecondsTo(h.region)}s)`);
      h.go.disabled = !!problem;
    }
    for (const row of this.monsterRows) {
      const kills = g.killCount(row.def.id);
      const eliteKills = row.def.eliteId ? g.killCount(row.def.eliteId) : 0;
      const lore = g.monsterLore(row.def);
      const mu = matchupText(row.def, g.attackDamageType);
      setText(row.matchup, mu.text);
      row.matchup.className = "matchup " + mu.cls;
      setText(row.kills, (kills > 0 ? `Defeated ${fmt(kills)} times` : "Not yet defeated") + (eliteKills > 0 ? ` (${fmt(eliteKills)} elites)` : "")
        + (lore > 0 ? ` · lore +${Math.round(lore * 100)}% damage` : ""));
      if (row.elite && row.def.eliteId) {
        const eliteLock = g.lockReason(g.content.monsters.get(row.def.eliteId));
        row.elite.disabled = !!eliteLock || g.huntTarget?.id === row.def.eliteId;
        row.elite.title = eliteLock ?? row.elite.title;
        setText(row.elite, g.huntTarget?.id === row.def.eliteId ? "Hunting elite" : eliteLock ? `Elite ${Math.min(kills, 50)}/50` : "Hunt elite");
      }
      const region = g.monsterRegion(row.def);
      const away = !!region && (region !== g.region || g.isTraveling);
      const lock = g.lockReason(row.def) ?? g.slayerFightProblem(row.def) ?? (away && region ? g.regionProblem(region) : null);
      setText(row.lock, lock ?? "");
      const current = g.huntTarget === row.def;
      toggle(row.root, "active", current);
      setText(row.fight, current ? "Fighting" : lock ? "Locked" : away ? "Travel & fight" : "Fight");
      row.fight.disabled = current || !!lock;
    }
    for (const [p, b] of this.eatButtons) toggle(b, "selected", Math.round(g.autoEatThreshold * 100) === p);
    const magic = g.skills.level(SkillId.Magic);
    for (const [id, b] of this.spellButtons) {
      const spell = g.content.spells.get(id)!;
      toggle(b, "selected", g.selectedSpellId === id);
      b.classList.toggle("hidden", magic < spell.level);
      setText(b, `${spell.name} ${spell.isCantrip ? "(free)" : spell.mana + "mp"}${SpellExtras[id]?.area ? " · area" : ""}${spell.sigil && !spell.isCantrip ? ` · ${fmt(g.countAnywhere(spell.sigil))}` : ""}`);
    }
    const next = [...g.content.spells.all].filter(x => x.level > magic).sort((a, b) => a.level - b.level)[0];
    setText(this.spellNext, next ? `Next: ${next.name} at Magic ${next.level}${next.support ? " (support)" : ""}.` : "You know every spell.");
    const saved = Section.load();
    const martial = style === CombatStyle.Melee || style === CombatStyle.Ranged;
    const spellName = g.activeSpell?.name ?? "";
    this.sections.get("stance")!.apply(saved, true);
    this.sections.get("abilities")!.apply(saved, true, `${g.unlockedActiveSkills.length}`);
    this.sections.get("maneuvers")!.apply(saved, martial, martial ? `${g.superiorityDice}/${g.maxSuperiorityDice} dice` : "");
    this.sections.get("spells")!.apply(saved, style === CombatStyle.Magic, style === CombatStyle.Magic ? spellName : "");
    this.sections.get("support")!.apply(saved, style === CombatStyle.Magic, g.supportSpells.map(id => g.content.spells.get(id)?.name).filter(Boolean).join(", "));
    this.sections.get("potions")!.apply(saved, false);
    this.sections.get("prayer")!.apply(saved, false);
    this.sections.get("log")!.apply(saved, true);
    this.maneuverSelects.forEach((sel, slot) => {
      sel.style.display = slot < g.maneuverSlots ? "" : "none";
      if (document.activeElement !== sel) sel.value = g.maneuvers[slot] ?? "";
    });
    for (const o of Array.from(this.reactionSelect.options)) if (o.value !== "auto" && o.value !== "none") o.disabled = !g.knownReactions.includes(o.value);
    if (document.activeElement !== this.reactionSelect) this.reactionSelect.value = g.reactionId;
    const w = g.weapon;
    const props = w ? weaponPropsText(w) : "Bludgeoning (unarmed)";
    setText(this.maneuverInfo, `Superiority dice: ${g.superiorityDice}/${g.maxSuperiorityDice} d${g.superiorityDieSides} (one back every 15 s; all back between fights). `
      + (g.maneuverSlots < 2 ? "A second maneuver opens at Attack or Archery 40. " : "")
      + `Reaction ${g.reactionTimer > 0 ? `in ${Math.ceil(g.reactionTimer)}s` : "ready"}. Weapon: ${props || "-"}${g.finesseActive ? " (using Dexterity)" : ""}.`);
    this.supportSelects.forEach((sel, slot) => {
      const open = slot < g.supportSlots;
      sel.style.display = open ? "" : "none";
      if (document.activeElement !== sel) sel.value = g.supportSpells[slot] ?? "";
      for (const o of Array.from(sel.options)) if (o.value) o.disabled = magic < g.content.spells.get(o.value)!.level;
    });
    const buffs = [...g.spellBuffs.keys()].map(id => g.content.spells.get(id)?.name).filter(Boolean);
    setText(this.supportInfo, (g.supportSlots < 2 ? "A second support slot opens at Magic 50. " : "")
      + (buffs.length ? `Active: ${buffs.join(", ")}${g.mirrorImages > 0 ? ` (${g.mirrorImages} images)` : ""}.` : "Healing casts when you're low; buffs when they're down; control spells every 8 s if the target fails its save."));
    this.refreshStances();
    this.refreshSkills();
    this.refreshPotions();
    this.blessings.refresh();
    const saveRanged = g.ammoSaveChance(CombatStyle.Ranged), saveMagic = g.ammoSaveChance(CombatStyle.Magic);
    setText(this.ammoInfo, saveRanged > 0 ? `Your cape saves ${Math.round(saveRanged * 100)}% of the arrows you shoot.`
      : saveMagic > 0 ? `Your cape saves ${Math.round(saveMagic * 100)}% of the sigils your spells use.`
      : "Arrows and sigils are used up as you fight. A quiver (Fletching) or sigil mantle (Sigilcraft) in your cape slot saves some.");
  }

  private refreshPotions(): void {
    const g = this.app.game;
    const owned = g.content.potions.filter(p => p.heals === 0 && (g.bank.count(p.id) > 0 || g.autoPotions.has(p.id) || g.potionLeft(p.id) > 0));
    const key = owned.map(p => p.id).join(",");
    if (key !== this.potionKey) {
      this.potionKey = key;
      this.potionRow.replaceChildren();
      this.potionViews.length = 0;
      if (owned.length === 0) this.potionRow.appendChild(el("span", "muted", "None in your bank. Brew them with Herblore. Healing draughts are eaten automatically like food."));
      for (const p of owned) {
        const auto = el("input");
        auto.type = "checkbox";
        auto.addEventListener("change", () => g.setAutoPotion(p.id, auto.checked));
        const drink = button(p.name, () => g.drinkPotion(p.id), "btn-small");
        drink.title = g.def(p.id)?.description ?? "";
        const root = el("span", "skill-chip", drink, el("label", "muted", auto, " Keep up"));
        this.potionViews.push({ id: p.id, drink, auto, root });
        this.potionRow.appendChild(root);
      }
    }
    for (const v of this.potionViews) {
      v.auto.checked = g.autoPotions.has(v.id);
      v.drink.disabled = g.bank.count(v.id) <= 0;
    }
  }

  private refreshStances(): void {
    const g = this.app.game;
    const style = g.stanceStyle;
    if (style !== this.stanceStyle) {
      this.stanceStyle = style;
      clear(this.stanceRow);
      this.stanceButtons.length = 0;
      for (let i = 0; i < TrainingStances.count(style); i++) {
        const stance = i;
        const b = button(TrainingStances.name(style, i), () => g.setStance(style, stance), "btn-small");
        b.title = "Trains " + TrainingStances.describe(style, i) + (style === CombatStyle.None ? `. ${TrainingStances.unarmedEffect(i)}.` : "");
        this.stanceButtons.push(b);
        this.stanceRow.appendChild(b);
      }
    }
    const current = g.stance(style);
    this.stanceButtons.forEach((b, i) => toggle(b, "selected", i === current));
    setText(this.stanceInfo, style === CombatStyle.None
      ? `Unarmed, ${TrainingStances.name(style, current).toLowerCase()}: ${TrainingStances.unarmedEffect(current)}. XP goes to ${TrainingStances.describe(style, current)}; 25% of all combat XP always goes to Vitality. Wield a weapon to use its style instead.`
      : `${CombatStyles.name(style)}: XP goes to ${TrainingStances.describe(style, current)}. 25% of all combat XP always goes to Vitality.`);
  }

  private refreshSkills(): void {
    const g = this.app.game;
    const unlocked = g.unlockedActiveSkills;
    const key = unlocked.map(s => s.id).join(",");
    if (key !== this.skillKey) {
      this.skillKey = key;
      clear(this.skillRow);
      this.skillViews.length = 0;
      if (unlocked.length === 0) this.skillRow.appendChild(el("span", "muted", "None yet. Many feats (Feats tab) grant an ability, like Second Wind or Divine Smite."));
      for (const def of unlocked) {
        const auto = el("input");
        auto.type = "checkbox";
        auto.addEventListener("change", () => g.setAutoUse(def.id, auto.checked));
        const use = button(def.name, () => g.useActiveSkill(def.id), "btn-small");
        use.title = `${def.description} Cooldown ${def.cooldown}s.${def.mana > 0 ? ` Costs ${def.mana} mana.` : ""}`;
        const root = el("span", "skill-chip", use, el("label", "muted", auto, " Auto"));
        this.skillViews.push({ id: def.id, use, auto, root });
        this.skillRow.appendChild(root);
      }
    }
    for (const v of this.skillViews) {
      v.auto.checked = g.isAutoUse(v.id);
      v.use.disabled = g.activeSkillProblem(v.id) !== null;
    }
  }

  frame(): void {
    const g = this.app.game;
    const m = g.combatTarget;
    this.playerHp.set(g.playerHp / g.maxHitpoints, `HP ${g.playerHp} / ${g.maxHitpoints}`);
    this.playerMana.set(g.mana / g.maxMana, `Mana ${Math.floor(g.mana)} / ${g.maxMana}`);
    this.playerSwing.set(g.playerSwingProgress);
    if (m) this.monsterHp.set(g.monsterAlive ? g.monsterHp / m.hitpoints : 0, g.monsterAlive ? `HP ${g.monsterHp} / ${m.hitpoints}` : "Respawning...");
    else this.monsterHp.set(0, "");
    this.monsterSwing.set(g.monsterSwingProgress);

    this.blessings.frame();
    const parts: string[] = [];
    if (m && m.eliteOf) parts.push("ELITE");
    if (g.inCombat && g.adds.length) parts.push("Also fighting: " + g.addsStatus.join(", "));
    if (g.dying) parts.push(`DOWN: death saves ${g.deathSuccesses} up, ${Math.min(3, g.deathFailures)} down`);
    if (g.playerConditions.size) parts.push("You: " + g.playerConditionText);
    if (g.monsterConditions.size) parts.push("Target: " + g.monsterConditionText);
    if (m && m.isBoss && g.inCombat) parts.push(`Legendary resistance ${g.legendaryLeft}`);
    const fam = g.familiar, famDef = g.familiarDef(fam?.id);
    if (fam && famDef && g.inCombat && famDef.role !== "skill") parts.push(`${famDef.name} ${fam.down ? "knocked out" : `${fam.hp} HP`}`);
    for (const d of g.playerDotStatus) parts.push("You: " + d);
    for (const d of g.monsterDotStatus) parts.push("Target: " + d);
    for (const p of g.runningPotions) parts.push(`${p.def.name} ${formatDuration(p.left)}`);
    for (const id of ActiveSkills.ids) {
      const left = g.buffLeft(id);
      if (left > 0) parts.push(`${ActiveSkills.get(id)!.name} ${Math.ceil(left)}s`);
      else if (g.isPending(id)) parts.push(`${ActiveSkills.get(id)!.name} ready`);
    }
    if (g.monsterEnraged && m) parts.push(`${m.name} is ENRAGED`);
    parts.push(...g.bossStatus);
    const breath = g.breathCountdown;
    if (breath >= 0 && breath < 1000) parts.push(`Breath attack in ${Math.ceil(breath)}s`);
    setText(this.status, parts.join("  ·  "));

    for (const v of this.skillViews) {
      const def = ActiveSkills.get(v.id)!;
      const cd = g.cooldownLeft(v.id), buff = g.buffLeft(v.id);
      setText(v.use, def.name + (buff > 0 ? ` (${Math.ceil(buff)}s)` : g.isPending(v.id) ? " (ready)" : cd > 0 ? ` [${Math.ceil(cd)}s]` : ""));
      toggle(v.root, "live", buff > 0 || g.isPending(v.id));
    }
  }
}
