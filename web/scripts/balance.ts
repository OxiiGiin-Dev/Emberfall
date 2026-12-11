// Balance simulation: a bot plays a fresh character for N in-game hours along a sensible route and reports where
// progress stalls, where gold runs short and what goes unused. Run: bun run scripts/balance.ts [hours] [seed]
import { Ability, AllAbilities, ActivityDef, AllSkills, EquipSlot, ItemType, SkillCategory, SkillId, SkillInfo, ToolType } from "../src/core/basics";
import { QuestStatus } from "../src/core/combat";
import { GameContent } from "../src/core/content";
import { EmberfallGame } from "../src/core/game";
import { HouseTiers } from "../src/core/house";

const HOURS = Number(process.argv[2] ?? 20);
const SEED = Number(process.argv[3] ?? 42);
const DECIDE = 60; // seconds between decisions (an attentive player)
const BLOCK = 20 * 60; // seconds per block (gather / produce / combat)
const STEP = 30; // tick size

const content = GameContent.create();
const g = new EmberfallGame(content, SEED);
g.newGame();

// ---------------------------------------------------------------- telemetry
const messages: string[] = [];
let deaths = 0, retreats = 0;
g.onMessage.on(m => {
  messages.push(m);
  if (m.startsWith("You were defeated")) deaths++;
  if (m.includes("You retreat")) retreats++;
});
const xpBySkill = new Array<number>(AllSkills.length + 2).fill(0);
g.onXpGained.on((s, x) => (xpBySkill[s] += x));
const goldBy: Record<string, number> = {};
const timeBy: Record<string, number> = {};
const pausedBy: Record<string, number> = {};
let idleSeconds = 0, travelSeconds = 0;
const stalls: string[] = [];
const snapshots: Record<string, unknown>[] = [];
const milestones: string[] = [];
let soldValue = 0, bankFullEvents = 0, gatherLimitHits = 0;
const limitHitsBySkill: Record<string, number> = {};

const note = (t: number, text: string) => milestones.push(`${(t / 3600).toFixed(1)}h  ${text}`);

// ---------------------------------------------------------------- character setup: a melee build
const buildOrder = [Ability.Strength, Ability.Constitution, Ability.Dexterity, Ability.Agility, Ability.Wisdom, Ability.Endurance, Ability.Perception, Ability.Luck];
function spendPoints(): void {
  let guard = 0;
  while (guard++ < 200) {
    let any = false;
    for (const a of buildOrder) if (g.increaseAbility(a)) any = true;
    if (!any) break;
  }
  g.confirmAbilities();
}
spendPoints();
g.setAutoEat(0.5);

// ---------------------------------------------------------------- helpers
const gatherSkills = [SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing, SkillId.Hunter];
const produceSkills = [SkillId.Smithing, SkillId.Cooking, SkillId.Crafting, SkillId.Fletching, SkillId.Firemaking, SkillId.Herblore,
  SkillId.Sigilcraft, SkillId.Construction, SkillId.Prayer];
const supportSkills = [SkillId.Thieving, SkillId.Agility];

function reachable(a: ActivityDef): boolean {
  return g.regionsFor(a).length === 0 || g.availableHere(a) || !!g.nearestRegionFor(a);
}
function feasible(a: ActivityDef): boolean {
  if (!g.levelMet(a) || !reachable(a)) return false;
  if (a.tool !== ToolType.None && g.bestToolTier(a.tool) < a.toolTier) return false;
  for (const i of a.inputs) if (g.availableInput(i.itemId) < i.count) return false;
  if (a.isGathering && g.hasGatherLimit(a.skill) && g.poolLeft(a.skill) < 1) return false;
  return true;
}
/** Raw materials the production skills want next: inputs of each skill's best unlocked recipe, two steps back. */
function wantedItems(): Set<string> {
  const want = new Set<string>();
  const add = (id: string, depth: number) => {
    if (want.has(id)) return;
    want.add(id);
    if (depth <= 0) return;
    for (const a of content.activities.all) if (!a.isGathering && a.outputs.some(o => o.itemId === id) && g.levelMet(a)) for (const i of a.inputs) add(i.itemId, depth - 1);
  };
  for (const s of produceSkills) {
    const options = content.activities.forSkill(s).filter(a => g.levelMet(a) && a.inputs.length);
    const top = options.slice(-3);
    for (const a of top) for (const i of a.inputs) add(i.itemId, 2);
  }
  return want;
}

/** Best activity for a skill: highest XP per second among feasible ones (gathering prefers what production needs). */
function bestFor(skill: SkillId, want: Set<string> | null = null): ActivityDef | null {
  let best: ActivityDef | null = null, score = -1;
  for (const a of content.activities.forSkill(skill)) {
    if (!feasible(a)) continue;
    let s = (a.xp * (1 - g.failChance(a))) / g.cycleSeconds(a);
    if (want && a.outputs.some(o => want.has(o.itemId))) s *= 3;
    if (s > score) { score = s; best = a; }
  }
  return best;
}

function equipBest(): void {
  for (let i = g.bank.usedSlots - 1; i >= 0; i--) {
    const def = g.def(g.bank.get(i).itemId);
    if (!def) continue;
    if (def.tool !== ToolType.None && !def.isEquippable) {
      if (g.bestToolTier(def.tool) < def.toolTier && !g.requirementProblem(def)) g.addToToolbeltFromBank(i);
      continue;
    }
    if (!def.isEquippable || def.slot === EquipSlot.Ammo || g.requirementProblem(def)) continue;
    if (def.slot === EquipSlot.MainHand && def.style !== 1 /* melee */) continue;
    if (def.twoHanded) continue;
    if (def.imbueOf) continue;
    const cur = g.equipment.getDef(def.slot);
    const score = (d: typeof def) => d.tier * 10 + d.attack + d.defense + (d.abilityBonus?.reduce((t, x) => t + x, 0) ?? 0) * 2;
    if (!cur || score(def) > score(cur)) g.equipFromBank(i);
  }
}

/** When space is short, sell the least valuable stacks that no recipe the bot can do needs. */
function manageBank(t: number): void {
  if (g.bank.freeSlots >= 10) return;
  bankFullEvents++;
  if (g.gold >= g.bankSpaceCost * 2 && g.buyBankSpace()) { note(t, `bought bank space (now ${g.bank.capacity})`); return; }
  const used = new Set<string>();
  for (const a of content.activities.all) if (g.skills.level(a.skill) + 15 >= a.level) for (const i of a.inputs) used.add(i.itemId);
  const stacks: { index: number; value: number }[] = [];
  for (let i = 0; i < g.bank.usedSlots; i++) {
    const s = g.bank.get(i);
    const def = g.def(s.itemId)!;
    if (used.has(s.itemId) || def.type === ItemType.Food) continue;
    stacks.push({ index: i, value: g.sellPrice(def) * s.count });
  }
  stacks.sort((x, y) => x.value - y.value);
  for (const s of stacks.slice(0, 8).sort((x, y) => y.index - x.index)) {
    const st = g.bank.get(s.index);
    soldValue += s.value;
    goldBy.sales = (goldBy.sales ?? 0) + s.value;
    g.sell(s.index, st.count);
  }
}

const spent: Record<string, number> = {};
function track(label: string, f: () => void): void {
  const before = g.gold;
  f();
  const d = before - g.gold;
  if (d > 0) spent[label] = (spent[label] ?? 0) + d;
}
function housekeeping(t: number): void {
  track("bank space", () => manageBank(t));
  track("farm seeds", () => farm());
  track("house", () => house(t));
  track("boxes", () => boxes(t));
  track("other", () => rest(t));
}
function rest(t: number): void {
  for (const s of gatherSkills) g.emptyContainer(s);
  equipBest();
  if (g.character.creationComplete && g.character.unspentPoints > 0) spendPoints();
  // Feats: the first eligible one, preferring passive skilling feats.
  while (g.featPicksLeft > 0) {
    const f = content.feats.all.find(x => !g.featProblem(x.id));
    if (!f) break;
    g.takeFeat(f.id);
    note(t, `feat: ${f.name}`);
  }
  // Quests.
  for (const q of content.quests.all) {
    if (g.questState(q.id) === QuestStatus.Available) g.acceptQuest(q.id);
    if (g.canHandIn(q.id)) { const before = g.gold; if (g.handInQuest(q.id)) { goldBy.quests = (goldBy.quests ?? 0) + g.gold - before; note(t, `quest: ${q.name}`); } }
  }
  // Challenges.
  const beforeC = g.gold;
  const claimed = g.claimAllChallenges();
  if (claimed) goldBy.challenges = (goldBy.challenges ?? 0) + g.gold - beforeC;
}
function farm(): void {
  // Farm: plant anything we have, buy cheap seeds.
  g.patches.forEach((p, i) => {
    if (!g.isPatchUnlocked(p)) return;
    if (g.isPatchReady(p)) g.harvest(i);
    if (p.seedId) return;
    const options = g.seedsFor(p.type).filter(sd => g.skills.level(SkillId.Farming) >= sd.level).reverse();
    for (const sd of options) {
      if (g.bank.count(sd.id) <= 0 && sd.price > 0 && g.gold > sd.price * 20) g.buySeeds(sd.id, 5);
      if (g.bank.count(sd.id) > 0 && g.plant(i, sd.id)) break;
    }
  });
}
function prayerAndStance(): void {
  // Melee stance: train the lowest of Attack, Strength and Defense.
  const melee = [SkillId.Attack, SkillId.Strength, SkillId.Defense];
  const low = melee.reduce((x, y) => (g.skills.level(y) < g.skills.level(x) ? y : x));
  g.setStance(1 /* melee */, [0, 1, 2][melee.indexOf(low)]);
  g.setStance(0 /* unarmed */, [0, 1, 2][melee.indexOf(low)]);
  // Prayer: keep the best combat blessings on.
  const lvl = g.skills.level(SkillId.Prayer);
  const wanted = content.blessings.filter(b => b.context === "combat" && b.level <= lvl).reverse().slice(0, g.blessingSlots);
  for (const id of [...g.activeBlessings]) if (!wanted.some(b => b.id === id)) g.toggleBlessing(id);
  for (const b of wanted) if (!g.activeBlessings.has(b.id)) g.toggleBlessing(b.id);
}
function house(t: number): void {
  prayerAndStance();
  // House: buy and upgrade when affordable; build rooms and builds whenever possible.
  if (!g.houseProblem()) { g.upgradeHouse(); note(t, `house: ${g.houseTierDef!.name}`); }
  for (const r of ["parlour", "workshop", "chapel", "kitchen", "storeroom", "training_yard", "study", "garden", "trophy_hall"]) if (!g.roomProblem(r)) { g.buildRoom(r); note(t, `room: ${r}`); }
  g.houseRooms.forEach((r, i) => { for (const h of g.roomDef(r.room)!.hotspots) if (!g.buildProblem(i, h.id)) g.build(i, h.id); });
}
function boxes(t: number): void {
  // Storage boxes.
  for (const s of gatherSkills) {
    const c = g.getContainer(s)!;
    if (!g.craftContainerProblem(c)) { g.craftContainer(s); note(t, `${SkillInfo.name(s)} box tier ${c.tier}`); }
  }
  // Workers: hire the best affordable miner/woodcutter in reach if wages are under a third of gold per hour so far.
}

function craftContainerSafe(): void { /* handled in housekeeping */ }
void craftContainerSafe;

let block = 0;
let blockKind = "";
function chooseBlock(): string {
  const kinds = ["gather", "produce", "combat", "gather", "produce", "support"];
  return kinds[block++ % kinds.length];
}

function startSomething(kind: string): string {
  if (kind === "combat") {
    const food = g.bank.count("cooked_minnow") + content.items.all.filter(d => d.type === ItemType.Food).reduce((n, d) => n + g.bank.count(d.id), 0);
    const options = content.monsters.all.filter(m => !m.eliteOf && !m.isBoss && !g.lockReason(m) && m.level <= g.combatLevel + 1
      && (() => { const r = g.monsterRegion(m); return !r || !g.regionProblem(r); })());
    options.sort((x, y) => y.level - x.level);
    if (options.length && food >= 5) { g.goAndFight(options[0].id); return "combat:" + options[0].id; }
    if (food < 5) stalls.push(`no food for combat at combat level ${g.combatLevel}`);
    kind = "produce";
  }
  if (kind === "produce") {
    const order = [...produceSkills].sort((x, y) => g.skills.level(x) - g.skills.level(y));
    for (const s of order) {
      const a = bestFor(s);
      if (a && g.goAndStartActivity(a.id)) return "produce:" + a.id;
    }
    kind = "gather";
  }
  if (kind === "support") {
    const order = [...supportSkills].sort((x, y) => g.skills.level(x) - g.skills.level(y));
    for (const s of order) { const a = bestFor(s); if (a && g.goAndStartActivity(a.id)) return "support:" + a.id; }
    kind = "gather";
  }
  const want = wantedItems();
  // First: the wanted raw material we have least of, if we can gather it.
  const gatherable = content.activities.all.filter(a => a.isGathering && gatherSkills.includes(a.skill) && feasible(a) && a.outputs.some(o => want.has(o.itemId)));
  gatherable.sort((x, y) => g.bank.count(x.outputs[0].itemId) - g.bank.count(y.outputs[0].itemId));
  if (gatherable.length && g.bank.count(gatherable[0].outputs[0].itemId) < 150 && g.goAndStartActivity(gatherable[0].id)) return "gather:" + gatherable[0].id;
  const order = [...gatherSkills].sort((x, y) => g.skills.level(x) - g.skills.level(y));
  for (const s of order) {
    if (g.hasGatherLimit(s) && g.poolLeft(s) < 1) {
      gatherLimitHits++;
      limitHitsBySkill[SkillInfo.name(s)] = (limitHitsBySkill[SkillInfo.name(s)] ?? 0) + 1;
      continue;
    }
    const a = bestFor(s, want);
    if (a && g.goAndStartActivity(a.id)) return "gather:" + a.id;
  }
  stalls.push(`${(t0 / 3600).toFixed(1)}h: nothing to do for ${kind}`);
  return "idle";
}

// ---------------------------------------------------------------- main loop
let t0 = 0;
let current = "";
const total = HOURS * 3600;
let nextDecision = 0, nextBlock = 0, nextSnapshot = 0;
const startGold = g.gold;
const houseCosts = HouseTiers.map(h => h.gold);
void houseCosts;
while (t0 < total) {
  if (t0 >= nextBlock) { blockKind = chooseBlock(); nextBlock += BLOCK; current = ""; }
  if (t0 >= nextDecision) {
    housekeeping(t0);
    const busy = g.isTraveling || g.inCombat || (g.currentActivity && !g.gatheringPaused && g.canRun(g.currentActivity));
    if (!busy || current === "" || current === "idle") {
      if (g.inCombat) g.stopCombat(null);
      current = startSomething(blockKind);
    }
    nextDecision += DECIDE;
  }
  const kind = current.split(":")[0] || "idle";
  const goldBefore = g.gold;
  if (g.isTraveling) travelSeconds += STEP;
  else if (g.currentActivity && g.gatheringPaused) {
    const reason = g.pauseReason ?? "";
    const k = reason.includes("gathered all") ? "limit" : "box full";
    pausedBy[k] = (pausedBy[k] ?? 0) + STEP;
  } else if (!g.currentActivity && !g.inCombat) idleSeconds += STEP;
  else timeBy[kind] = (timeBy[kind] ?? 0) + STEP;
  g.tick(STEP);
  goldBy[kind] = (goldBy[kind] ?? 0) + (g.gold - goldBefore);
  t0 += STEP;
  if (t0 >= nextSnapshot) {
    nextSnapshot += 3600;
    snapshots.push({
      hour: Math.round(t0 / 3600), char: g.character.level, combat: g.combatLevel, total: g.skills.totalLevel, gold: g.gold,
      bank: `${g.bank.usedSlots}/${g.bank.capacity}`, house: g.houseTierDef?.name ?? "-", rooms: g.houseRooms.length, region: g.region.name,
      quests: content.quests.all.filter(q => g.questState(q.id) === QuestStatus.Complete).length, deaths,
    });
  }
}

// ---------------------------------------------------------------- report
const out: string[] = [];
const h = (s: string) => out.push("", "## " + s, "");
out.push(`# Balance run: ${HOURS} hours, seed ${SEED}`);
h("Hourly snapshots");
out.push("| h | char | combat | total | gold | bank | house | rooms | quests | deaths | region |", "|---|---|---|---|---|---|---|---|---|---|---|");
for (const s of snapshots) out.push(`| ${s.hour} | ${s.char} | ${s.combat} | ${s.total} | ${s.gold} | ${s.bank} | ${s.house} | ${s.rooms} | ${s.quests} | ${s.deaths} | ${s.region} |`);
h("Skill levels at the end");
out.push(AllSkills.map(s => `${SkillInfo.name(s)} ${g.skills.level(s)}`).join(", "));
h("Time");
const all = Object.values(timeBy).reduce((a, b) => a + b, 0) + idleSeconds + travelSeconds + Object.values(pausedBy).reduce((a, b) => a + b, 0);
const pctOf = (x: number) => `${Math.round((x / all) * 100)}%`;
for (const [k, v] of Object.entries(timeBy)) out.push(`- ${k}: ${pctOf(v)}`);
for (const [k, v] of Object.entries(pausedBy)) out.push(`- paused (${k}): ${pctOf(v)}`);
out.push(`- travelling: ${pctOf(travelSeconds)}`, `- idle: ${pctOf(idleSeconds)}`);
h("Gold");
for (const [k, v] of Object.entries(goldBy)) out.push(`- ${k}: ${v >= 0 ? "+" : ""}${Math.round(v)}`);
out.push(`- spent: ${JSON.stringify(spent)}`);
out.push(`- start ${startGold}, end ${g.gold}; sold stacks worth ${Math.round(soldValue)}; bank-short events ${bankFullEvents}`);
h("Pressure points");
out.push(`- deaths ${deaths}, retreats ${retreats}`, `- gathering limit blocked a pick ${gatherLimitHits} times: ${JSON.stringify(limitHitsBySkill)}`);
const stallCounts: Record<string, number> = {};
for (const s of stalls) { const k = s.replace(/^[0-9.]+h: /, "").replace(/at combat level \d+/, "at combat level N"); stallCounts[k] = (stallCounts[k] ?? 0) + 1; }
for (const [k, v] of Object.entries(stallCounts)) out.push(`- ${k}: ${v} times`);
h("Milestones");
out.push(...milestones.slice(0, 80));
h("XP by skill");
out.push(AllSkills.map(s => `${SkillInfo.name(s)} ${Math.round(xpBySkill[s])}`).join(", "));
void AllAbilities;
void SkillCategory;
console.log(out.join("\n"));
