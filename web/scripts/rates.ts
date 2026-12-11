// Measures XP and gold rates in isolation, plus costs against income. Run: bun run scripts/rates.ts
import { Ability, AllSkills, CombatStyle, EquipSlot, ItemType, SkillCategory, SkillId, SkillInfo, ToolType, XpTable } from "../src/core/basics";
import { GameContent } from "../src/core/content";
import { EmberfallGame } from "../src/core/game";
import { HouseTiers, Rooms } from "../src/core/house";
import { imbueCost } from "../src/core/jewellery";
import { WorkerInfo } from "../src/core/storage";

const content = GameContent.create();
const out: string[] = [];
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** A fresh, average character (all 10s) with every skill at `level` and the best tools. */
function fresh(level: number, seed = 7): EmberfallGame {
  const g = new EmberfallGame(content, seed);
  g.newGame();
  for (const a of [Ability.Strength, Ability.Constitution, Ability.Dexterity, Ability.Intelligence, Ability.Wisdom, Ability.Charisma, Ability.Perception, Ability.Luck, Ability.Agility, Ability.Endurance])
    g.increaseAbility(a), g.increaseAbility(a);
  g.confirmAbilities();
  for (const s of AllSkills) g.skills.addXp(s, XpTable.xpForLevel(level));
  g.character.addXp(XpTable.xpForLevel(Math.min(99, level)));
  for (const d of content.items.all) if (d.tool !== ToolType.None && !d.isEquippable) {
    g.bank.add(d.id, 1);
  }
  for (let i = g.bank.usedSlots - 1; i >= 0; i--) { const d = g.def(g.bank.get(i).itemId)!; if (d.tool !== ToolType.None && !g.requirementProblem(d) && g.bestToolTier(d.tool) < d.toolTier) g.addToToolbeltFromBank(i); }
  for (const c of [SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing, SkillId.Hunter]) g.getContainer(c)!.tier = 10;
  g.gold = 1e9;
  return g;
}

// ---------------------------------------------------------------- 1. skilling XP/hour at levels 10..90 (best method, no limits)
out.push("## Skilling XP per hour (best method at that level, materials supplied, no gathering limit)", "");
const levels = [10, 30, 50, 70, 90];
out.push("| Skill | " + levels.join(" | ") + " |", "|---|" + levels.map(() => "---").join("|") + "|");
const skillRates: Record<string, number[]> = {};
for (const s of AllSkills) {
  if (SkillInfo.category(s) === SkillCategory.Combat || s === SkillId.Farming) continue;
  const row: number[] = [];
  for (const L of levels) {
    let best = 0;
    for (const a of content.activities.forSkill(s)) {
      if (a.level > L) continue;
      const g = fresh(L);
      for (const i of a.inputs) g.bank.add(i.itemId, 1000);
      const secs = g.cycleSeconds(a);
      const rate = (3600 / secs) * (1 - g.failChance(a)) * a.xp * g.xpMultiplier;
      if (rate > best) best = rate;
    }
    row.push(best);
  }
  skillRates[SkillInfo.name(s)] = row;
  out.push(`| ${SkillInfo.name(s)} | ${row.map(fmt).join(" | ")} |`);
}

// ---------------------------------------------------------------- 2. gathering limit: share of an AFK hour you can actually gather
out.push("", "## Gathering limit for someone gathering one thing all hour (outside guilds)", "");
out.push("| Skill | Level | Actions possible/hr | Limit/hr (3 refills) | Share of the hour |", "|---|---|---|---|---|");
for (const s of [SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing, SkillId.Hunter]) for (const L of [10, 50, 90]) {
  const g = fresh(L);
  const best = content.activities.forSkill(s).filter(a => a.level <= L).sort((x, y) => y.xp / y.seconds - x.xp / x.seconds)[0];
  const per = 3600 / g.cycleSeconds(best);
  const limit = 3 * g.gatherLimit(s);
  out.push(`| ${SkillInfo.name(s)} | ${L} | ${fmt(per)} | ${fmt(limit)} | ${Math.min(100, Math.round((limit / per) * 100))}% |`);
}

// ---------------------------------------------------------------- 3. storage boxes: minutes until full
out.push("", "## Storage box: minutes of gathering until it's full", "");
out.push("| Tier | Capacity | Mining at 1 (copper) | Fishing at 50 |", "|---|---|---|---|");
for (const tier of [1, 3, 5, 10]) {
  const g = fresh(50);
  const box = g.getContainer(SkillId.Mining)!; box.tier = tier;
  const cap = g.containerCapacity(box);
  const copper = content.activities.get("mine_copper")!;
  const fishing = content.activities.forSkill(SkillId.Fishing).filter(a => a.level <= 50).slice(-1)[0];
  out.push(`| ${tier} | ${cap} | ${(cap * fresh(1).cycleSeconds(copper) / 60).toFixed(1)} | ${(cap * g.cycleSeconds(fishing) / 60).toFixed(1)} |`);
}

// ---------------------------------------------------------------- 4. combat XP and gold per hour
out.push("", "## Combat: XP, gold and food per hour against a monster at your combat level (melee, gear of your tier)", "");
out.push("| Combat lvl | Monster | Kills/hr | Combat XP/hr | Gold/hr (coins) | Drop value/hr | Food eaten/hr | Deaths/hr |", "|---|---|---|---|---|---|---|---|");
const weaponFor = (L: number) => ["bronze", "iron", "cindersteel", "moonsilver", "starmetal", "emberheart"][L >= 65 ? 5 : L >= 50 ? 4 : L >= 35 ? 3 : L >= 20 ? 2 : L >= 10 ? 1 : 0];
for (const L of [10, 30, 50, 70, 90]) {
  const g = fresh(L, 3);
  const metal = weaponFor(L);
  for (const piece of ["sword", "helm", "platebody", "platelegs", "boots", "gauntlets", "shield"]) {
    const id = `${metal}_${piece}`;
    if (!content.items.contains(id)) continue;
    g.bank.add(id, 1);
    g.equipItem(id);
  }
  g.bank.add("cooked_sailfish", 3000);
  g.setAutoEat(0.5);
  const m = content.monsters.all.filter(x => !x.eliteOf && !x.isBoss && x.level <= g.combatLevel).sort((x, y) => y.level - x.level)[0];
  g.region = g.monsterRegion(m) ?? g.region;
  let deaths = 0;
  g.onMessage.on(msg => { if (msg.startsWith("You were defeated")) deaths++; });
  const xp0 = AllSkills.reduce((t, s) => t + (SkillInfo.category(s) === SkillCategory.Combat ? g.skills.getXp(s) : 0), 0);
  const gold0 = g.gold, kills0 = g.killCount(m.id), food0 = g.bank.count("cooked_sailfish");
  const bankBefore = new Map<string, number>();
  for (let i = 0; i < g.bank.usedSlots; i++) bankBefore.set(g.bank.get(i).itemId, (bankBefore.get(g.bank.get(i).itemId) ?? 0) + g.bank.get(i).count);
  g.startCombat(m.id);
  for (let t = 0; t < 3600; t += 10) { g.tick(10); if (!g.inCombat) g.startCombat(m.id); }
  const xp = AllSkills.reduce((t, s) => t + (SkillInfo.category(s) === SkillCategory.Combat ? g.skills.getXp(s) : 0), 0) - xp0;
  let drops = 0;
  for (let i = 0; i < g.bank.usedSlots; i++) {
    const s = g.bank.get(i);
    const gained = s.count - (bankBefore.get(s.itemId) ?? 0);
    if (gained > 0 && s.itemId !== "cooked_sailfish") drops += gained * g.sellPrice(g.def(s.itemId)!);
    bankBefore.set(s.itemId, Math.max(0, (bankBefore.get(s.itemId) ?? 0) - s.count));
  }
  out.push(`| ${g.combatLevel} | ${m.name} (${m.level}) | ${g.killCount(m.id) - kills0} | ${fmt(xp)} | ${fmt(g.gold - gold0)} | ${fmt(drops)} | ${food0 - g.bank.count("cooked_sailfish")} | ${deaths} |`);
}

// ---------------------------------------------------------------- 5. gold per hour from skilling by selling the output
out.push("", "## Gold per hour from selling what you make (best-value method at that level, inputs not paid for)", "");
out.push("| Skill | 10 | 30 | 50 | 70 | 90 |", "|---|---|---|---|---|---|");
for (const s of AllSkills) {
  if (SkillInfo.category(s) === SkillCategory.Combat || s === SkillId.Farming) continue;
  const row: string[] = [];
  for (const L of levels) {
    let best = 0, bestNet = 0;
    for (const a of content.activities.forSkill(s)) {
      if (a.level > L) continue;
      const g = fresh(L);
      const per = (3600 / g.cycleSeconds(a)) * (1 - g.failChance(a));
      const value = a.outputs.reduce((t, o) => t + o.count * g.sellPrice(g.def(o.itemId)!), 0) + (a.gold ? (a.gold[0] + a.gold[1]) / 2 : 0);
      const cost = a.inputs.reduce((t, i) => t + i.count * g.sellPrice(g.def(i.itemId)!), 0);
      if (per * value > best) { best = per * value; bestNet = per * (value - cost); }
    }
    row.push(best > 0 ? `${fmt(best)}${bestNet < best * 0.9 ? ` (${fmt(bestNet)} net)` : ""}` : "-");
  }
  out.push(`| ${SkillInfo.name(s)} | ${row.join(" | ")} |`);
}

// ---------------------------------------------------------------- 6. farming: seed price against what the crop sells for
out.push("", "## Farming: seed price against what one harvest sells for", "");
out.push("| Seed | Level | Price | Grow time | Avg crop value | Profit per seed |", "|---|---|---|---|---|---|");
{
  const g = fresh(50);
  for (const sd of content.seeds) {
    if (sd.price <= 0) continue;
    const crop = ((sd.yieldMin + sd.yieldMax) / 2) * g.sellPrice(g.def(sd.product)!) * 0.85;
    out.push(`| ${sd.name} | ${sd.level} | ${sd.price} | ${Math.round(sd.growSeconds / 60)}m | ${fmt(crop)} | ${fmt(crop - sd.price)} |`);
  }
}

// ---------------------------------------------------------------- 7. workers: wage against the value of what they gather
out.push("", "## Workers: wage against the sell value of what they bring in (best job they can do)", "");
out.push("| Region | Wage/hr | Miner | Woodcutter | Fisher | Trapper |", "|---|---|---|---|---|---|");
{
  const g = fresh(99);
  for (const r of content.regions.all) {
    const cells: string[] = [];
    let wage = 0;
    for (const s of WorkerInfo.skills) {
      const w = g.getWorker(r.id, s)!;
      wage = g.workerWagePerHour(w);
      const jobs = g.workerActivities(w);
      let best = 0;
      for (const a of jobs) {
        const per = 3600 / g.workerCycleSeconds(w, a);
        best = Math.max(best, per * a.outputs.reduce((t, o) => t + o.count * g.sellPrice(g.def(o.itemId)!), 0));
      }
      cells.push(`${fmt(best)}${best < wage ? " (loss)" : ""}`);
    }
    out.push(`| ${r.name} | ${fmt(wage)} | ${cells.join(" | ")} |`);
  }
}

// ---------------------------------------------------------------- 8. costs
out.push("", "## Costs", "");
out.push("House tiers (gold only): " + HouseTiers.map(h => `${h.name} ${fmt(h.gold)}`).join(", "));
const roomGold = Rooms.reduce((t, r) => t + r.gold + r.hotspots.reduce((u, h) => u + h.tiers.reduce((v, x) => v + x.gold, 0), 0), 0);
const framesNeeded: Record<string, number> = {};
for (const r of Rooms) for (const h of r.hotspots) for (const t of h.tiers) for (const m of t.materials) framesNeeded[m.itemId] = (framesNeeded[m.itemId] ?? 0) + m.count;
out.push(`Every room fully built: ${fmt(roomGold)} gold and ${Object.entries(framesNeeded).map(([k, v]) => `${v} ${k}`).join(", ")}`);
out.push("Imbue costs: " + [2, 5, 8, 11].map(p => `power ${p}: ${fmt(imbueCost(p).gold)} gold + ${imbueCost(p).sigils} sigils`).join("; "));
const total = content.challenges.reduce((t, c) => t + (c.reward.gold ?? 0), 0);
out.push(`Challenges: ${content.challenges.length}, worth ${fmt(total)} gold in total.`);
const lowChallenges = content.challenges.filter(c => (c.reward.gold ?? 0) > 0).slice(0, 0);
void lowChallenges; void EquipSlot; void ItemType; void CombatStyle;

console.log(out.join("\n"));
