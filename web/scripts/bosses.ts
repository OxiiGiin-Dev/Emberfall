// Fights every boss for an hour at its level plus an offset. Run: bun run scripts/bosses.ts [levelOffset] [prepared]
import { GameContent } from "../src/core/content";
import { SlayerTrinkets } from "../src/core/slayer";
import { EmberfallGame } from "../src/core/game";
import { Ability, AllSkills, SkillCategory, SkillId, SkillInfo, XpTable } from "../src/core/basics";
const c = GameContent.create();
const metal = (L: number) => ["bronze","iron","cindersteel","moonsilver","starmetal","emberheart"][L >= 65 ? 5 : L >= 50 ? 4 : L >= 35 ? 3 : L >= 20 ? 2 : L >= 10 ? 1 : 0];
/** The best fish a player of this level could cook. */
const foodFor = (L: number) => "cooked_" + (L >= 72 ? "ember_eel" : L >= 50 ? "sailfish" : L >= 38 ? "glowfin" : L >= 24 ? "pike" : L >= 12 ? "perch" : "minnow");
function run(mId: string, L: number, food = foodFor(L)) {
  const g = new EmberfallGame(c, 11); g.newGame();
  for (const a of [Ability.Strength, Ability.Constitution, Ability.Dexterity]) for (let i=0;i<7;i++) g.increaseAbility(a);
  g.confirmAbilities();
  for (const s of AllSkills) if (SkillInfo.category(s) === SkillCategory.Combat) g.skills.addXp(s, XpTable.xpForLevel(L));
  g.character.addXp(XpTable.xpForLevel(L));
  for (const p of ["sword","helm","breastplate","greaves","boots","gauntlets","shield"]) { const id = `${metal(L)}_${p}`; if (c.items.contains(id)) { g.bank.add(id,1); g.equipItem(id); } }
  g.bank.add(food, 1000); g.setAutoEat(0.5);
  if (process.argv[3] === "prepared") {
    // Plan for the mechanic: antifire and Ward against Flame for fire, a bow for flyers, a blessing for curses.
    for (const s of [SkillId.Prayer, SkillId.Herblore]) g.skills.addXp(s, XpTable.xpForLevel(Math.min(99, L)));
    g.bank.add("antifire_draught", 100); g.setAutoPotion("antifire_draught", true);
    g.bank.add("ancient_bones", 1000);
    const best = c.blessings.filter(b => b.context === "combat" && b.level <= g.skills.level(SkillId.Prayer)).reverse();
    if (g.skills.level(SkillId.Prayer) >= 45) g.toggleBlessing("fire_ward");
    for (const b of best) if (g.activeBlessings.size < g.blessingSlots) g.toggleBlessing(b.id);
    if (c.monsters.get(mId)!.mechanics.some(x => x.kind === "flight")) {
      for (const s of [SkillId.Archery]) g.skills.addXp(s, XpTable.xpForLevel(L));
      g.bank.add("duskwood_shortbow", 1); g.equipItem("duskwood_shortbow");
      g.bank.add("starmetal_arrows", 1000); g.equipItem("starmetal_arrows");
    }
  }
  for (const q of c.quests.all) (g as any).quests.set(q.id, { status: 3, progress: [] });
  const m = c.monsters.get(mId)!; g.region = g.monsterRegion(m) ?? g.region;
  let deaths = 0; g.onMessage.on(x => { if (x.startsWith("You were defeated")) deaths++; });
  g.skills.addXp(SkillId.Slayer, XpTable.xpForLevel(99)); // Slayer gear needs Slayer levels
  for (const t of SlayerTrinkets) g.bank.add(t.id, t.consumed ? 1000 : 1); // the slayer store's trinkets
  const ok = g.startCombat(mId);
  for (let t = 0; t < 3600; t += 10) { g.tick(10); if (!g.inCombat) g.startCombat(mId); }
  return `${m.name} (lvl ${m.level}) at combat skills ${L}: ${ok ? "" : "COULD NOT START "}kills ${g.killCount(mId)}, deaths ${deaths}, food ${1000 - g.bank.count(food)} (${food.replace("cooked_", "")})`;
}
for (const m of c.monsters.all.filter(x => x.isBoss)) { console.log(run(m.id, Math.max(5, m.level + Number(process.argv[2] ?? 0)))); }
