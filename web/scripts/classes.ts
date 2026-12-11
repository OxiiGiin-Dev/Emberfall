// Class check: every class, with its own style, abilities and class actions, fights level-matched monsters for an hour
// at several points of the game. Reports kills per hour, deaths and food eaten. Run: bun run scripts/classes.ts [seconds]
import { Ability, SkillId, XpTable } from "../src/core/basics";
import { Classes } from "../src/core/classes";
import { GameContent } from "../src/core/content";
import { EmberfallGame } from "../src/core/game";

const SECONDS = Number(process.argv[2] ?? 3600);
const ONLY = process.argv[3]?.startsWith("--") ? undefined : process.argv[3];
const c = GameContent.create();
type Style = "melee" | "ranged" | "magic";
const plan: Record<string, { style: Style; abilities: Ability[]; ancestry: string; weapon?: string; shield?: boolean; maneuvers?: string[] }> = {
  fighter: { style: "melee", abilities: [Ability.Strength, Ability.Constitution, Ability.Dexterity], ancestry: "dwarf", weapon: "sword", shield: true, maneuvers: ["trip", "precision"] },
  rogue: { style: "melee", abilities: [Ability.Dexterity, Ability.Constitution, Ability.Strength], ancestry: "halfling", weapon: "rapier", shield: true, maneuvers: ["precision", "disarm"] },
  wizard: { style: "magic", abilities: [Ability.Intelligence, Ability.Constitution, Ability.Wisdom], ancestry: "gnome" },
  cleric: { style: "magic", abilities: [Ability.Wisdom, Ability.Intelligence, Ability.Constitution], ancestry: "human" },
  ranger: { style: "ranged", abilities: [Ability.Dexterity, Ability.Constitution, Ability.Wisdom], ancestry: "elf", weapon: "longbow", maneuvers: ["precision", "disarm"] },
  paladin: { style: "melee", abilities: [Ability.Strength, Ability.Constitution, Ability.Charisma], ancestry: "human", weapon: "warhammer", shield: true, maneuvers: ["menace", "precision"] },
  barbarian: { style: "melee", abilities: [Ability.Strength, Ability.Constitution, Ability.Dexterity], ancestry: "half_orc", weapon: "greatsword", maneuvers: ["sweep", "precision"] },
  monk: { style: "melee", abilities: [Ability.Dexterity, Ability.Wisdom, Ability.Constitution], ancestry: "human", weapon: "spear", maneuvers: ["push", "precision"] },
  bard: { style: "magic", abilities: [Ability.Charisma, Ability.Intelligence, Ability.Constitution], ancestry: "tiefling" },
  warlock: { style: "magic", abilities: [Ability.Charisma, Ability.Intelligence, Ability.Constitution], ancestry: "tiefling" },
};
const T = (L: number) => L >= 65 ? 5 : L >= 50 ? 4 : L >= 35 ? 3 : L >= 20 ? 2 : L >= 10 ? 1 : 0;
const metal = ["bronze", "iron", "cindersteel", "moonsilver", "starmetal", "emberheart"];
const bow = ["birch", "ash", "cedar", "ironwood", "duskwood", "glimmerwood"];
const hide = ["rough_leather", "wolfhide", "boarhide", "trollhide", "drakescale", "wyrmscale"];
const gem = ["linen", "lapis", "jade", "garnet", "opal", "sunstone"];
const staff = ["birch_staff", "lapis_staff", "jade_staff", "garnet_staff", "opal_staff", "sunstone_staff"];
const food = (L: number) => "cooked_" + (L >= 72 ? "ember_eel" : L >= 50 ? "sailfish" : L >= 38 ? "glowfin" : L >= 24 ? "pike" : L >= 12 ? "perch" : "minnow");

export function setup(classId: string, L: number, seed = 9): EmberfallGame {
  const p = plan[classId];
  const g = new EmberfallGame(c, seed); g.newGame();
  for (const a of p.abilities) for (let i = 0; i < 7; i++) g.increaseAbility(a);
  g.confirmAbilities(); g.tutorialDismissed = true;
  const skills = p.style === "melee" ? [SkillId.Attack, SkillId.Strength] : p.style === "ranged" ? [SkillId.Archery] : [SkillId.Magic];
  for (const s of [...skills, SkillId.Defense, SkillId.Vitality, SkillId.Prayer]) g.skills.addXp(s, XpTable.xpForLevel(L));
  g.character.addXp(XpTable.xpForLevel(L)); g.skills.addXp(SkillId.Slayer, XpTable.xpForLevel(99));
  // Spend level-up points on the class's three abilities in turn, as a player would.
  for (let i = 0; g.character.availablePoints > 0 && i < 300; i++) g.increaseAbility(p.abilities[i % 3]);
  g.confirmAbilities();
  g.chooseClass(classId); g.chooseAncestry(p.ancestry);
  const t = T(L);
  const eq = (id: string) => c.items.contains(id) && (g.bank.add(id, 1), g.equipItem(id));
  const OLD = process.argv.includes("--old");
  if (p.style === "melee") {
    if (!eq(`${metal[t]}_${OLD ? "sword" : p.weapon ?? "sword"}`)) eq(`${metal[t]}_sword`);
    for (const part of ["helm", "breastplate", "greaves", "boots", "gauntlets"]) eq(`${metal[t]}_${part}`);
    if (OLD || p.shield) eq(`${metal[t]}_shield`);
  }
  if (!OLD && p.maneuvers) p.maneuvers.forEach((m, i) => g.setManeuver(i, m));
  if (p.style === "ranged") {
    if (!eq(`${bow[t]}_${OLD ? "shortbow" : p.weapon ?? "shortbow"}`)) eq(`${bow[t]}_shortbow`); g.bank.add(`${metal[t]}_arrows`, 9000); g.equipItem(`${metal[t]}_arrows`);
    for (const part of ["vambraces", "boots", "coif", "chaps", "jerkin"]) eq(`${hide[t]}_${part}`);
  }
  if (p.style === "magic") {
    eq(staff[t]); for (const part of ["gloves", "slippers", "hood", "robe_skirt", "robe_top"]) eq(`${gem[t]}_${part}`);
    for (const sg of ["arcane_sigil", "frost_sigil", "ember_sigil", "storm_sigil", "star_sigil"]) g.bank.add(sg, 9000);
    const best = c.spells.all.filter(s => !s.support && s.level <= L).sort((a, b) => b.level - a.level)[0];
    g.selectSpell(best.id);
    g.setSupportSpell(0, L >= 75 ? "mass_heal" : "cure_wounds");
    if (L >= 58) g.setSupportSpell(1, "stoneskin"); else if (L >= 50) g.setSupportSpell(1, "haste");
  }
  g.bank.add(food(L), 3000); g.setAutoEat(0.5);
  return g;
}

export function fight(g: EmberfallGame, mid: string, seconds = SECONDS) {
  const m = c.monsters.get(mid)!; g.region = g.monsterRegion(m) ?? g.region;
  let deaths = 0, eats = 0; g.onMessage.on(x => { if (x.startsWith("You were defeated")) deaths++; });
  g.onCombatLog.on(x => { if (x.startsWith("You eat")) eats++; });
  const foodCount = () => { let n = 0; for (let i = 0; i < g.bank.usedSlots; i++) { const s = g.bank.get(i); if (s.itemId.startsWith("cooked_")) n += s.count; } return n; };
  const f = foodCount();
  g.startCombat(mid);
  for (let t = 0; t < seconds; t += 10) { g.tick(10); if (!g.inCombat) g.startCombat(mid); }
  const f2 = foodCount();
  return { kills: Math.round(g.killCount(mid) * 3600 / seconds), deaths, food: f - f2, eats };
}

if ((import.meta as { main?: boolean }).main) {
  const ladder: [number, string][] = [[20, "bandit_archer"], [35, "bog_troll"], [48, "hill_ogre"], [60, "highland_griffon"], [72, "ash_serpent"], [80, "molten_hound"]];
  const rows: string[] = [];
  console.log("| Class | " + ladder.map(([L, m]) => `${m} @${L}`).join(" | ") + " |");
  console.log("|---|" + ladder.map(() => "---").join("|") + "|");
  for (const cl of Classes) {
    if (ONLY && cl.id !== ONLY) continue;
    const cells = ladder.map(([L, mid]) => { const r = fight(setup(cl.id, L), mid); return `${r.kills}${r.deaths ? ` (${r.deaths} deaths)` : ""}`; });
    console.log(`| ${cl.name} (${plan[cl.id].style}) | ${cells.join(" | ")} |`);
  }
  void rows;
}
