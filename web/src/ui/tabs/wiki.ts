import { AbilityInfo, AllAbilities, AllSkills, FailKind, SkillCategory, SkillId, SkillInfo, XpTable, slotLabel } from "../../core/basics";
import { CombatStyles, Dice } from "../../core/combat";
import { BonePrayer, BoneXp, EliteChance, EliteUnlockKills, GatherLimits, PatchTypes, describeMod } from "../../core/expansion";
import { FeatCategories, FeatInfo } from "../../core/feats";
import { formatDuration } from "../../core/game";
import { ImbueEffects, imbueCost } from "../../core/jewellery";
import { Altar, HouseTiers, Rooms } from "../../core/house";
import { describeMechanic } from "../../core/bosses";
import { DotInfo } from "../../core/dots";
import { Role, Roles } from "../../core/bestiary";
import type { DamageType } from "../../core/dnd";
import { MonsterAbilityKind } from "../../core/combat";
import { RareDropTable } from "../../core/balance";
import { PassiveStats } from "../../core/feats";
import { DemandBonus, DemandNames, MarkUp, Markets } from "../../core/market";
import { FactionRewards } from "../../core/endgame";
import { Familiars } from "../../core/summoning";
import { Ancestries, Classes } from "../../core/classes";
import {
  ConditionRules, DamageTypeNames, ElementalGear, EncounterChance, Encounters, FactionRanks, Factions, MaxInspiration, MinEncounterTrip,
  RepGoldPerRank, RepPerDungeon, RepPerQuest, RepPerSlayerTask, RepXpPerRank,
} from "../../core/dnd";
import { Dungeons } from "../../core/dungeons";
import { Pets, describePetSource } from "../../core/pets";
import { BossTaskKills, CreatureFamilies, MaxSlayerBlocks, SlayerMasters, SlayerRewards, SlayerTrinkets, familyOf, slayerLock } from "../../core/slayer";
import { describeHouseBonus } from "./house";
import { Bank } from "../../core/containers";
import { ContainerInfo, WorkerInfo } from "../../core/storage";
import { SpellExtras } from "../../core/spellbook";
import { Maneuvers, PropText, Reactions, WeaponProp, weaponPropsText } from "../../core/weapons";
import type { App, Tab } from "../app";
import { button, el, fmt, toggle } from "../dom";

interface Page {
  id: string;
  section: string;
  title: string;
  build: () => HTMLElement[];
  text?: string;
}

const p = (text: string) => el("p", null, text);
const h = (text: string) => el("h3", "wiki-h", text);
const typeNames = (ts: DamageType[]) => ts.length ? ts.map(t => DamageTypeNames[t].toLowerCase()).join(", ") : "-";
const list = (items: string[]) => el("ul", "wiki-list", ...items.map(i => el("li", null, i)));

function table(headers: string[], rows: (string | number)[][]): HTMLElement {
  return el("div", "wiki-table-wrap", el("table", "wiki-table",
    el("thead", null, el("tr", null, ...headers.map(x => el("th", null, x)))),
    el("tbody", null, ...rows.map(r => el("tr", null, ...r.map(c => el("td", null, typeof c === "number" ? fmt(c) : c)))))));
}

const failWord = (k: FailKind) => ["", "missed", "ruined", "fizzles", "caught", "falls"][k];

/** A searchable guide to every system, generated from the game's own data so it stays accurate. */
export class WikiTab implements Tab {
  readonly id = "wiki";
  readonly label = "Wiki";
  readonly root = el("section", "wiki split");
  private readonly pages: Page[] = [];
  private readonly nav = el("div", "wiki-nav");
  private readonly body = el("article", "panel grow wiki-body");
  private readonly search = el("input", "search");
  private current = "welcome";
  private links = new Map<string, HTMLButtonElement>();

  constructor(private readonly app: App) {
    this.addPages();
    this.search.placeholder = "Search the wiki";
    this.search.addEventListener("input", () => this.filter());
    this.root.append(el("div", "panel wiki-side", el("div", "panel-title", "Wiki"), this.search, this.nav), this.body);
    let section = "";
    for (const page of this.pages) {
      if (page.section !== section) {
        section = page.section;
        this.nav.appendChild(el("div", "list-heading", section));
      }
      const b = button(page.title, () => this.open(page.id), "wiki-link");
      this.links.set(page.id, b);
      this.nav.appendChild(b);
    }
    this.open(this.current);
  }

  refresh(): void {
    // Static content; nothing to update each tick.
  }

  open(id: string): void {
    const page = this.pages.find(x => x.id === id) ?? this.pages[0];
    this.current = page.id;
    this.body.replaceChildren(el("h2", "wiki-title", page.title), ...page.build());
    for (const [pid, b] of this.links) toggle(b, "selected", pid === page.id);
    this.body.scrollTop = 0;
  }

  private filter(): void {
    const q = this.search.value.trim().toLowerCase();
    for (const page of this.pages) {
      if (q && page.text === undefined) page.text = page.build().map(e => e.textContent ?? "").join(" ").toLowerCase();
      const match = !q || page.title.toLowerCase().includes(q) || (page.text ?? "").includes(q);
      this.links.get(page.id)!.classList.toggle("hidden", !match);
    }
  }

  private add(section: string, id: string, title: string, build: () => HTMLElement[]): void {
    this.pages.push({ id, section, title, build });
  }

  private addPages(): void {
    const g = this.app.game;
    const c = g.content;
    const name = (id: string) => c.items.get(id)?.name ?? id;

    // ---------------------------------------------------------------- getting started
    this.add("Getting started", "welcome", "Welcome to Emberfall", () => [
      p("Emberfall is an idle RPG. You build a Dungeons & Dragons-style character, then train RuneScape-style skills and fight your way across six regions. Everything keeps going while the tab is closed (within your offline limit)."),
      h("Your first hour"),
      list([
        "Character tab: spend your 45 point-buy points on ten ability scores, then confirm. Each ability speeds up some skills and boosts some combat stats.",
        "Feats tab: pick your first feat. You get another every 5 character levels and one for each boss quest.",
        "Skills tab: start something, like mining copper or snaring rabbits. Gathering fills a storage box; bank it from the side panel when it's full.",
        "Combat tab: wield a weapon from the bank and fight a field rat. Pick a training stance to choose which combat skills get the XP.",
        "Quests tab: Captain Hale's \"Rats in the Grain\" is a good first quest.",
        "Travel tab: new regions open as your character level rises.",
      ]),
      h("Where to find things"),
      list([
        "Bank: everything you own. Click gear to wear it.",
        "Storage: your four gathering boxes and their upgrades.",
        "Farm: your crop, herb, bush and tree patches.",
        "Workers: hire gatherers in every region.",
        "Challenges: goals with rewards to claim.",
      ]),
    ]);
    this.add("Getting started", "saving", "Saving and offline progress", () => [
      p("The game saves to your browser every 30 seconds and whenever you close or hide the tab. Save forces a save now. Export copies your save to the clipboard (and downloads it where allowed); Import loads a save file, including one from the Unity version."),
      p("When you come back, the time you were away is simulated: your activity or fight, travel, workers, farm patches, potions and gathering limits. The limit is 8 hours, plus 30 minutes per Endurance modifier, plus feats like Tireless. Gathering still stops when a box is full or the spots run dry, so workers and farm patches are the best way to earn while you're away."),
    ]);

    // ---------------------------------------------------------------- character
    this.add("Character", "abilities", "Abilities and point-buy", () => [
      p("Every score starts at 8. You start humble: 6 points at creation, and no score can go above 15 (higher scores cost more, as in D&D point-buy). Each character level after that gives one more point, up to a score of 30. The modifier is (score - 10) / 2, rounded down; gear and feats add to your scores."),
      table(["Ability", "Combat, per +1 modifier", "Skilling, per +1 modifier"], AllAbilities.map(a => [`${AbilityInfo.shortName(a)} ${AbilityInfo.name(a)}`, AbilityInfo.combatEffect(a), AbilityInfo.idleEffect(a)])),
      p("Character XP is a quarter of all the skill XP you earn, on the same curve as skills."),
    ]);
    this.add("Character", "feats", "Feats", () => {
      const out: HTMLElement[] = [p("You choose a feat at character creation, another every 5 character levels and one for each boss quest. Some need ability scores, skill levels, a character level or another feat. Feats with an ability are used automatically in combat; you can switch any to manual on the Combat tab. Retraining a feat costs 50 gold per character level.")];
      for (const cat of FeatCategories.all) {
        out.push(h(FeatCategories.name(cat)));
        out.push(table(["Feat", "Needs", "Does"], c.feats.all.filter(f => f.category === cat)
          .map(f => [f.name, FeatInfo.prereqText(f, id => c.feats.get(id)?.name ?? id).join(", ") || "-", FeatInfo.effects(f).join(" ")])));
      }
      return out;
    });

    // ---------------------------------------------------------------- skills
    this.add("Skills", "mastery", "Mastery", () => [
      p("Every activity (each rock, tree, recipe, stall and course) has its own mastery level, from 1 to 99, that grows as you repeat it: 20 mastery XP for every second the action takes. Mastery makes that one activity better:"),
      list([
        "+0.2% speed per mastery level (+19.8% at 99).",
        "Gathering: +0.25% chance per level of a double haul. Production: +0.25% chance per level to keep your materials.",
        "Fewer failures: the fail chance drops by a 150th per level (two thirds fewer at 99).",
        "+5% XP from mastery 50, and +10% at 99 (mastered).",
      ]),
      p("Combat has monster lore instead: +1% damage against a monster for every 100 of it you've killed (elites count), up to +10%."),
    ]);
    this.add("Skills", "skills", "How skills work", () => [
      p(`There are ${AllSkills.length} skills, each from level 1 to 99 on the classic idle-MMO curve (level 99 takes ${fmt(XpTable.xpForLevel(99))} XP). Reaching 99 lets you claim that skill's mastery cloak.`),
      h("Speed"),
      p("Each non-combat skill is governed by an ability: +4% speed per modifier. Agility adds +1.5% to everything per modifier, and every Agility level adds another 0.15%. Better tools than an activity needs work 15% faster per tier."),
      h("Failure"),
      p("Most methods can fail. The chance is highest at the method's level requirement and falls to nothing over the next 30 to 40 levels (Luck shaves a little off). A failed gather wastes the time; failed production ruins its inputs (burnt fish, cracked ingots); a fire that fizzles keeps its log; a caught thief is stunned for 3 seconds and hurt; an Agility fall hurts. Failures give no XP. Each method shows its current fail chance on the Skills tab."),
      h("Gathering"),
      p("Mining, Woodcutting, Fishing and Hunter put everything they gather into that skill's storage box, and stop when it's full until you bank it. They also have a gathering limit that refills every 20 minutes (see Gathering limits). Farming has no limit."),
      h("Recipe tabs"),
      p("Production skills sort their recipes into tabs, such as Smelting, Bronze equipment and Iron equipment for Smithing."),
    ]);
    for (const skill of AllSkills) {
      this.add("Skills", "skill_" + skill, SkillInfo.name(skill), () => {
        const out: HTMLElement[] = [p(SkillInfo.description(skill))];
        const cat = SkillInfo.category(skill);
        if (cat === SkillCategory.Combat) {
          out.push(p("Trained by fighting. See How combat works for training stances."));
          return out;
        }
        out.push(p(`Governed by ${AbilityInfo.name(SkillInfo.governingAbility(skill))}.`));
        if (skill === SkillId.Farming) {
          out.push(p("See the Farming page for patches and seeds."));
          return out;
        }
        const limit = GatherLimits[skill];
        if (limit !== undefined) out.push(p(`Gathering limit: ${formatDuration(limit)} of gathering + 3 seconds per level in every 20 minutes, outside guilds.`));
        const acts = c.activities.forSkill(skill);
        out.push(table(["Method", "Level", "XP", "Time", "Fails", "Uses", "Gives", "Where"], acts.map(a => [
          a.name + (a.group ? ` (${a.group})` : ""), a.level, a.xp, a.seconds.toFixed(1) + "s",
          a.failBase > 0 ? `${Math.round(a.failBase * 100)}% at ${a.level}, 0% at ${a.level + a.failSpan} (${failWord(a.failKind)})` : "never",
          a.inputs.map(i => `${i.count} ${name(i.itemId)}`).join(", ") || "-",
          [a.gold ? `${a.gold[0]}-${a.gold[1]} gold` : "", ...a.outputs.map(o => `${o.count} ${name(o.itemId)}`),
            ...a.extras.map(x => `${name(x.itemId)} ${Math.round(x.chance * 100)}%`)].filter(x => x).join(", ") || "XP",
          c.regions.regionsFor(a.id).map(r => r.name).join(", ") || "anywhere",
        ])));
        return out;
      });
    }

    // ---------------------------------------------------------------- world
    this.add("World", "regions", "Regions and travel", () => [
      p("The world is six regions along one road. You can only fight a region's monsters and gather its spots while you're there; production, the bank and workers work anywhere. Travel takes 10 seconds per region along the road. Clicking Fight or Start on something elsewhere travels there and starts it when you arrive."),
      table(["Region", "Character level", "Monsters", "Gathering and more"], c.regions.all.map(r => [
        r.name, r.minCharacterLevel, c.monsters.all.filter(m => m.area === r.name && !m.eliteOf).map(m => `${m.name} ${m.level}`).join(", "),
        r.activities.map(id => c.activities.get(id)?.name ?? id).join(", "),
      ])),
    ]);
    this.add("World", "guilds", "Guilds and expert areas", () => [
      p("Guilds and expert areas are places inside a region for one gathering skill. Inside, every spot for that skill is available, the gathering limit is much bigger and you earn extra XP. Enter from the Travel tab or the skill's page; travelling anywhere leaves."),
      table(["Name", "Skill", "Region", "Needs", "Limit", "XP"], c.guilds.map(x => [
        x.name + (x.expert ? " (expert)" : ""), SkillInfo.name(x.skill), c.regions.get(x.regionId)?.name ?? x.regionId,
        `${SkillInfo.name(x.skill)} ${x.level}` + (x.quest ? `, "${c.quests.get(x.quest)?.name}"` : ""), `${x.poolMultiplier}x`, `+${Math.round(x.xpBonus * 100)}%`,
      ])),
    ]);
    this.add("World", "limits", "Gathering limits", () => [
      p("The spots in a region only give up so much. Mining, Woodcutting, Fishing and Hunter each have a limit measured in time: in every 20 minutes you can gather for 10 minutes plus 3 seconds per level (about 15 minutes at 99). Once it's used up, gathering pauses until the spots recover; the pool refills steadily, online or offline. Failed attempts don't use it. Farming has no limit."),
      table(["Skill", "Gathering time per 20 minutes", "At level 50", "At level 99"], Object.entries(GatherLimits).map(([k, v]) => [SkillInfo.name(Number(k) as SkillId), `${formatDuration(v!)} + 3s per level`, formatDuration(v! + 150), formatDuration(v! + 297)])),
      p("Guilds give 1.5x the time and expert areas 2x (enough to gather nonstop at most levels), with their own separate pool."),
    ]);

    // ---------------------------------------------------------------- combat
    this.add("Combat", "combat", "How combat works", () => [
      p("Fights are D&D-style. Each attack rolls a d20 plus your attack bonus against the target's Armor Class; a natural 1 misses and a roll in your critical range (20, wider with Perception) always hits and crits."),
      list([
        "Your style comes from your weapon: swords are Melee, bows are Archery (and need arrows), staffs are Magic.",
        "With no weapon (a tool doesn't count) you fight unarmed and pick a stance: Strike (1d4, +2 to hit, trains Attack), Kick (1d6, +1 damage, 15% slower, trains Strength) or Block (1d3, +2 AC and 10% less damage taken, trains Defense).",
        "Attack bonus: proficiency (2 + 1 per 10 levels in Attack, Archery or Magic) + the governing ability modifier + weapon tier + feats, potions and blessings.",
        "Damage: weapon dice + ability modifier + 1 per 10 levels (Strength for melee) + gear power / 4 + bonuses.",
        "Armor Class: 10 + DEX (capped by armour: +3 robes, +2 leather, 0 heavy) + gear defense / 6 + 1 per 10 Defense levels.",
        "Every hit has a damage type. A creature can be vulnerable to a type (+50%), resistant (half) or immune (nothing). See Damage types.",
        "Combat XP is 2.67 per damage: a quarter goes to Vitality, the rest is split by your training stance.",
        "Monster abilities: poison, regeneration, enrage, breath attacks (a saving throw halves them), stuns, life drain and multiattack. Saving throws use the ability modifier plus Defense proficiency.",
        "Auto-eat eats food (and healing draughts) from your bank below the threshold you set.",
        "Losing just sends you back to safety. You never lose items.",
      ]),
    ]);
    this.add("Combat", "monsters", "Monsters", () => {
      const out: HTMLElement[] = [];
      for (const r of c.regions.all) {
        out.push(h(r.name));
        out.push(table(["Monster", "Level", "Role", "HP", "AC", "Hits", "Vulnerable", "Resists", "Immune", "Abilities"], c.monsters.all.filter(m => m.area === r.name && !m.eliteOf && !m.isBoss).map(m => [
          m.name, m.level, Roles[m.role].name, m.hitpoints, m.armorClass, `+${m.toHit}, ${Dice.text(m.diceCount, m.diceSides, m.damageBonus)} ${DamageTypeNames[m.attackType].toLowerCase()}`,
          typeNames(m.vulnerable), typeNames(m.resistant), typeNames(m.immune), m.abilities.map(x => x.name).join(", ") || "-",
        ])));
      }
      return out;
    });
    this.add("Combat", "elites", "Elites", () => [
      p(`Every normal monster has an elite version: 6 levels higher, twice the HP of its level, +1 AC and to-hit, 15% harder hits, one extra ability, four times the gold and much better drop chances. While you fight a monster there's a ${Math.round(EliteChance * 100)}% chance its elite turns up instead. After ${EliteUnlockKills} kills of a monster you can hunt its elite directly with the Elite button. Elite kills also count for their monster's quests.`),
    ]);
    this.add("Combat", "bosses", "Bosses", () => [
      p("Each region has two bosses. The first unlocks through the region's quest line; the second unlocks once you've finished the first boss's quest. Bosses drop several bones, big piles of materials and rare uniques."),
      table(["Boss", "Region", "Level", "HP", "Vulnerable", "Resists", "Immune", "Unlocked by", "Unique drops"], c.monsters.all.filter(m => m.isBoss).map(m => [
        m.name, m.area, m.level, m.hitpoints, typeNames(m.vulnerable), typeNames(m.resistant), typeNames(m.immune), c.quests.get(m.unlockedByQuest)?.name ?? "-",
        m.drops.filter(d => d.chance < 0.2 && c.items.get(d.itemId)?.description.startsWith("Boss unique")).map(d => name(d.itemId)).join(", ") || "-",
      ])),
      h("Boss mechanics"),
      p("The higher bosses each have a mechanic to plan around before the fight: which style to bring, which blessings, which potions and how much food."),
      list(c.monsters.all.filter(m => m.mechanics.length).map(m => `${m.name}: ${m.mechanics.map(x => describeMechanic(x)).join(" ")}`)),
    ]);
    this.add("Economy", "pets", "Pets", () => [
      p("Pets are rare companions. Each skill has one (about one per 40 hours of training it), slayer tasks have one, each dungeon has one and the Cinder Wyrm has one. Every pet you own gives its small bonus all the time. See them on the Character tab."),
      table(["Pet", "Where", "Bonus"], Pets.map(x => [x.name, describePetSource(x.source, (kind, id) => kind === "skill" ? SkillInfo.name(Number(id)) : kind === "monster" ? c.monsters.get(id)?.name ?? id : Dungeons.find(d => d.id === id)?.name ?? id),
        x.bonuses.map(describeHouseBonus).join(", ")])),
    ]);
    this.add("Combat", "dungeons", "Dungeons", () => [
      p("A dungeon is a run of rooms fought back to back, ending in a boss that's only found there. There's no rest between rooms, so bring food, potions and prayer. Clear it for a chest of gold and loot, with a small chance of the dungeon's unique. Die or leave and the run ends. With auto on, you go straight back in after each clear."),
      table(["Dungeon", "Region", "Combat", "Rooms", "Boss", "Unique"], Dungeons.map(d => {
        const boss = c.monsters.get(d.rooms[d.rooms.length - 1])!;
        return [d.name, c.regions.get(d.regionId)?.name ?? d.regionId, d.combatLevel, d.rooms.length, `${boss.name} (${boss.level})`,
          `${name(d.unique)} (${Math.round(d.uniqueChance * 100)}%)`];
      })),
    ]);
    this.add("Combat", "slayer", "Slayer", () => [
      p("Take a task from a slayer master on the Slayer tab: kill a number of one monster (its elites count too, and so do bosses of the same kind). Every kill on task gives Slayer XP equal to the monster's HP. Finishing a task pays slayer tokens (spent at the slayer store) and points; every 10th task in a row pays 5x, every 50th 15x and every 100th 25x. With auto on, you take the next task from the same master and head straight for it."),
      p("Masters only assign monsters up to 20 levels above your Slayer level, in regions you can enter, and not ones still locked behind a quest. Bosses come from the Ashen Ranger once you've bought Boss bounties."),
      p("Tokens per task = kills x creature level x the master's rate / 20 (boss tasks x10)."),
      table(["Master", "Region", "Needs", "Monster levels", "Kills", "Points", "Token rate"], SlayerMasters.map(m => [m.name, c.regions.get(m.regionId)?.name ?? m.regionId,
        `combat ${m.combatLevel}${m.slayerLevel > 1 ? `, Slayer ${m.slayerLevel}` : ""}`, `${m.minLevel}-${m.maxLevel}`, `${m.amount[0]}-${m.amount[1]}`, m.points, `x${m.tokenRate}`])),
      table(["Reward", "Points", "Slayer", "What it does"], SlayerRewards.map(r => [r.name, r.cost, r.slayerLevel, r.description])),
      p(`You can block up to ${MaxSlayerBlocks} monsters at once and unblock them for free.`),
      h("Creature kinds"),
      p(`Every creature is one kind. A boss of the same kind as your task monster counts for ${BossTaskKills} kills toward the task: Malgrith counts on a skeleton task, Skarn on a hill ogre task.`),
      table(["Kind", "Creatures"], CreatureFamilies.map(f => [f, c.monsters.all.filter(m => !m.eliteOf && familyOf(m) === f).map(m => m.name + (m.isBoss ? " (boss)" : "")).join(", ")])),
      h("Slayer-locked creatures and the slayer store"),
      p("With the Slayer helm unlock (Slayer 55) you can join the Slayer's mask, wax earmuffs and ash respirator into a Slayer helm, which counts as all three."),
      p("Some creatures can only be fought by a trained slayer, task or no task, and some can only be fought while you wear or wield gear from the slayer store (Slayer tab). If it's in your bank it's put on for you when the fight starts; take it off and the fight ends. Salt and holy water only need to be in your bank, and one is used up per kill. None of this applies inside dungeons."),
      table(["Creature", "Slayer", "Trinket"], c.monsters.all.filter(m => !m.eliteOf && (slayerLock(m) || SlayerTrinkets.some(t => t.monsters.includes(m.id))))
        .sort((a, b) => slayerLock(a) - slayerLock(b) || a.level - b.level)
        .map(m => [m.name, slayerLock(m) || "-", SlayerTrinkets.find(t => t.monsters.includes(m.id))?.name ?? "-"])),
      table(["Item", "Price", "Slayer", "Slot"], SlayerTrinkets.map(t => [t.name, `${fmt(t.price)} tokens${t.pack > 1 ? ` for ${t.pack}` : ""}`, t.slayerLevel, t.consumed ? "Used up per kill (bank)" : slotLabel(t.slot)])),
    ]);
    this.add("Combat", "tabletop", "Tabletop rules", () => [
      h("Damage types"),
      p("Every hit has one of nine damage types: slashing, piercing and bludgeoning from weapons; fire, cold, lightning, poison, necrotic and radiant from spells, elemental gear and lingering effects. Force (Arcane Darts, Disintegrate, familiars) is pure magic that nothing resists. Each creature is vulnerable (takes 50% more), resistant (half) or immune (nothing) to some of them, shown as chips on its card, and the card tells you how your current attack fares against it."),
      p("Melee and Archery no longer have a built-in edge or weakness against a creature: what matters is the damage type. Pick the weapon, arrows or spell that suits the creature: a warhammer against skeletons and golems, fire against plants and trolls, cold against fire creatures, radiant against the undead."),
      table(["Gear", "Adds"], Object.entries(ElementalGear).map(([id, [t, n, d]]) => [c.items.get(id)?.name ?? id, `${n}d${d} ${DamageTypeNames[t].toLowerCase()}`])),
      h("Creature roles"),
      p("Every creature's stats come from its level and its role, so creatures of the same level and role are about as tough. Bosses have 7x the HP, +2 AC and to-hit and hit 50% harder; elites are 6 levels up with twice the HP."),
      table(["Role", "HP", "AC", "To hit", "Damage", "Attacks every", "What it means"], (Object.keys(Roles) as Role[]).map(k => {
        const r = Roles[k];
        const pct = (x: number) => `${x >= 1 ? "+" : ""}${Math.round((x - 1) * 100)}%`;
        return [r.name, pct(r.hp), (r.ac >= 0 ? "+" : "") + r.ac, (r.toHit >= 0 ? "+" : "") + r.toHit, pct(r.dps), `${r.seconds}s`, r.text];
      })),
      h("Conditions"),
      p("Some creatures can leave you frightened, poisoned, blinded, prone, restrained or charmed for a few seconds (you get a saving throw). You can do it back: a melee critical hit knocks the target prone, Thunderburst knocks it prone on a failed save, and Frost Lance can freeze it in place."),
      list(ConditionRules),
      h("Risk and reward"),
      p("Eating takes your turn: below your auto-eat line you eat one piece of food instead of attacking, so several hits landing between your turns (packs, multiattacks, breath) can still bring you down, and weak food can't keep up with a hard hitter."),
      p("Kill loot (items and gold) goes into your loot bag. It's sent home when you stop fighting, every few kills (your choice on the Combat tab) or when you bank it by hand. Lose a fight and half the bag is left behind. Boss and dungeon uniques always go straight home."),
      p("Each kill in a row adds +1% gold and drop chance (up to +50%) until you bank your loot or are beaten. Monsters above your combat level give +4% XP, gold and drops per level (up to +60%). By default you retreat, keeping your loot, when you're out of food and under 30% HP."),
      h("Death saving throws"),
      p("At 0 HP you don't retreat straight away: you fall unconscious and roll a death save on each of your turns (d20 + CON modifier vs 10). Three successes and you get back up with 10% HP; a natural 20 gets you up at once. Three failures and you're carried off (nothing is lost). Every hit you take while down is a failure, two for a critical. A cleric companion gets you back up."),
      h("Legendary bosses"),
      p("Bosses have legendary resistance (1, 2 from level 40, 3 from level 70): when they fail a save against your spells or Stunning Strike, they can choose to succeed. They also get the same number of legendary actions each round, spent between your turns: a quick swipe, or their signature condition."),
      h("Attunement, unidentified and cursed items"),
      p("Magic items (boss and dungeon uniques and imbued jewellery) only work while you're attuned to them: 3 at once, 4 from character level 50 (Tavern tab or the item's menu). Uniques drop unidentified: study one from the bank (d20 + INT modifier + Magic proficiency vs 10 + its tier; a minute's wait after a failure) or pay a sage 10% of its value. 15% are cursed: +25% attack and defence and +1 to their ability bonuses, but -3 Luck, and they won't come off until you spend 40 prayer points to remove the curse."),
      h("Road encounters"),
      p(`Trips of ${MinEncounterTrip}s or more have a ${Math.round(EncounterChance * 100)}% chance of an encounter on the way, settled by an ability check (d20 + ability modifier + 2 + your character level / 20, vs 12 + the destination's level / 3). Successes also earn the destination faction's favour.`),
      table(["Encounter", "Check", "Success", "Failure"], Encounters.map(e => [e.name, AbilityInfo.name(e.ability), e.success, e.failure])),
      h("Factions"),
      table(["Faction", "Region", "Ranks"], Factions.map(f => [f.name, c.regions.get(f.regionId)?.name ?? f.regionId, FactionRanks.map(r => `${r.name} ${fmt(r.at)}`).join(", ")])),
      table(["Faction", "Rank", "Item", "Gold", "Effect"], FactionRewards.map(r => [Factions.find(f => f.id === r.factionId)!.name, FactionRanks[r.rank].name,
        c.items.get(r.itemId)!.name, fmt(r.price), (c.items.get(r.itemId)!.mods ?? []).map(m => PassiveStats.describe(m.stat, m.value)).join(", ")])),
      p("Buy them from the faction's quartermaster in its region (Tavern tab). They're magic, so they need attunement."),
      p(`Reputation comes from kills (more for higher levels, elites and bosses), work, quests (+${RepPerQuest}), slayer tasks (+${RepPerSlayerTask}), dungeon clears (+${RepPerDungeon}) and road encounters in the region. Each rank gives +${RepGoldPerRank * 100}% gold and +${RepXpPerRank * 100}% XP while you're there.`),
      h("Inspiration"),
      p(`You hold up to ${MaxInspiration}. Earn it from quests, challenges, dungeon clears and the wounded pilgrim. It's spent by itself to reroll a failed death save, saving throw, road check or identify check: choose which on the Tavern tab.`),
    ]);
    this.add("Character", "classes", "Classes and ancestries", () => [
      p("Choose a class and an ancestry on the Character tab. A class grants features as your character levels up, including its class actions: active skills (on the Combat tab) you get without spending feats on them; an ancestry gives its traits from the start. The first choice of each is free; retraining your class costs 200 gold per character level (at least 2,000), and changing ancestry five times that."),
      table(["Class", "Primary", "Features"], Classes.map(x => [x.name, x.primary, x.features.map(f => `${f.level}: ${f.name} (${f.text})`).join(" · ")])),
      table(["Ancestry", "Traits"], Ancestries.map(x => [x.name, x.traits.map(t => `${t.name}: ${t.text}`).join(" · ")])),
    ]);
    this.add("Skills", "summoning", "Summoning", () => [
      p("Summoning has two halves. Infuse pouches on the Skills tab (that's where the XP comes from): each takes a charm, some spirit shards and one ingredient. Charms drop from monsters (ember from any level, moss from 8, frost from 30, shadow from 55); spirit shards are sold at most markets. Then summon a familiar from a pouch on the Summoning tab."),
      p("You can have one familiar at a time. Its time runs down whether you're fighting or not; when it's up, another is summoned from your pouches if you leave that on. Combat familiars fight, tank or heal; skilling familiars speed up their skills and sometimes add an extra item. A knocked-out combat familiar stays down until you spend one of your turns reviving it (it gets up with a quarter of its HP)."),
      table(["Familiar", "Level", "Kind", "Pouch", "Lasts", "What it does"], Familiars.map(f => [f.name, f.level, f.role, `${c.items.get(f.charm)?.name}, ${f.shards} shards, ${c.items.get(f.secondary)?.name}`, `${f.minutes} min`, f.description])),
    ]);
    this.add("Economy", "markets", "Markets", () => [
      p(`Every region's town has a market (Market tab). It sells a stock of everyday goods at ${MarkUp}x their value, which sells out and comes back over an hour. The local faction's favour (5% a rank) and your Charisma (2% per point of modifier) knock up to 30% off. You can sell anything there; each market pays +${Math.round(DemandBonus * 100)}% for the goods its region wants.`),
      table(["Market", "Region", "Wants", "Sells"], Markets.map(m => [m.name, c.regions.get(m.regionId)?.name ?? m.regionId, DemandNames[m.demand],
        m.stock.map(x => c.items.get(x.itemId)?.name ?? x.itemId).join(", ")])),
    ]);
    this.add("Combat", "dots", "Damage over time", () => [
      p("Every damage type except force has a lingering effect. It deals damage every 2 seconds and has a side effect while it lasts, on you and on monsters. A creature immune to the type can't get it; resistance halves its damage and vulnerability raises it."),
      list(DotInfo.all.map(k => DotInfo.describe(k))),
      h("Yours"),
      list([
        "Critical hits leave a lingering wound of your weapon's type: bleeding from blades, punctures from spears and arrows, concussion from hammers and fists.",
        "Elemental weapons and arrows leave their element's effect on 20% of hits.",
        "Attack spells leave their type's effect: 15% for cantrips, 30% for others, 40% for area spells (Searing Rays 40%, Firestorm always).",
        "Rend and Brutal Strike open bleeding wounds; Envenom and weapon poison poison the target; Immolate sets it ablaze.",
        "Monsters get a saving throw against your poison (your DC is 8 + proficiency + your better of DEX and INT). The others always land unless the target is immune.",
      ]),
      h("Theirs"),
      table(["Creature", "Attack", "Effect"], c.monsters.all.filter(m => !m.eliteOf).flatMap(m => m.abilities.filter(a => a.kind === MonsterAbilityKind.Poison).map(a => [m.name, a.name, a.describe()]))),
    ]);
    this.add("Combat", "drops", "Drops", () => [
      p("Drops work like RuneScape's. Every kill gives its 100% drops: bones or ashes, and for many creatures something more (hides from beasts, scales from drakes and serpents, ore from constructs, ashes from spirits). Then one roll on the creature's main table, which may give nothing; elites always get something and bosses get two rolls. Tertiary drops (seeds, uniques and other rare things) are rolled on their own. Creatures of level 20 or more also have a small chance at the rare drop table: 1 in 64, 1 in 16 for elites and 1 in 4 for bosses. Luck and drop-chance bonuses improve every roll."),
      table(["Rare drop table", "Amount", "Chance"], RareDropTable.map(e => [e.itemId === "gold" ? "Gold (times the creature's level)" : name(e.itemId), e.min === e.max ? e.min : `${e.min}-${e.max}`,
        `${Math.round((e.weight / RareDropTable.reduce((t, x) => t + x.weight, 0)) * 1000) / 10}%`])),
    ]);
    this.add("Combat", "spells", "Spells and sigils", () => {
      const all = [...c.spells.all].sort((x, y) => x.level - y.level);
      const typeName = (id: string) => DamageTypeNames[SpellExtras[id]?.type ?? 0];
      return [
        p("Wield a staff to fight with magic. Pick an attack spell on the Combat tab. Cantrips are free; every other spell costs mana and uses one sigil from your bank. If you can't afford your chosen spell you cast the best cantrip you know instead (Ember Bolt needs arcane sigils; the others need nothing). Cantrips gain a die at Magic 30, 60 and 90 but add only half your spell damage bonus. New characters start with 200 arcane sigils; make more with Sigilcraft from mined sigilstone."),
        p("Spells come in three kinds: spell attacks (roll to hit; a natural 20 crits), saving-throw spells (the target saves for half, or for nothing with Poison Spray and Disintegrate) and area spells, which also hit every other creature in the fight. Some leave a condition: Guiding Bolt and Sunburst blind, Ray of Sickness poisons, Thunderburst and Ice Storm knock prone, Frost Lance can freeze. Vampiric Touch heals you for half the damage."),
        table(["Spell", "Magic", "Mana", "Damage", "Type", "Sigil"], all.filter(s => !s.support).map(s => [s.name + (SpellExtras[s.id]?.area ? " (area)" : ""), s.level, s.mana, s.damageText(), typeName(s.id), s.sigil ? name(s.sigil) : "-"])),
        h("Support spells"),
        p("Put support spells in your support slots (one, and a second from Magic 50). On your turn, before attacking, the first one that's useful is cast and that's your turn: healing when you're low, buffs when they've run out, and control spells on your target (tried again 8 seconds after each cast; the target makes a saving throw against your spell save DC). Eating still comes first."),
        table(["Spell", "Magic", "Mana", "What it does", "Sigil"], all.filter(s => s.support).map(s => [s.name, s.level, s.mana, s.description, s.sigil ? name(s.sigil) : "-"])),
      ];
    });
    this.add("Combat", "weapons", "Weapons and their properties", () => {
      const smithed = ["sword", "greatsword", "dagger", "rapier", "spear", "warhammer", "maul"].map(k => c.items.get(`iron_${k}`)!).concat([c.items.get("ash_shortbow")!, c.items.get("ash_longbow")!]);
      return [
        p("Every metal comes as seven melee weapons (forged with Smithing) and every wood as two bows (Fletching). What changes between them is their D&D properties and damage kind, not just their numbers."),
        list((Object.keys(PropText) as WeaponProp[]).map(k => PropText[k])),
        p("Each weapon deals slashing, piercing or bludgeoning damage (unarmed strikes bludgeon, arrows pierce). Creatures are vulnerable, resistant or immune to damage types (see Damage types), so carrying a second weapon of another type pays off."),
        table(["Weapon (iron/ash shown)", "Dice", "Speed", "Hands", "Properties"], smithed.map(d => [d.name, `${d.diceCount}d${d.diceSides}`, `${d.attackSeconds}s`, d.twoHanded ? "Two" : "One", weaponPropsText(d)])),
        p("Monks treat their unarmed strikes and any weapon that isn't heavy as finesse, and add a bonus martial-arts strike to a third of their attacks (half from level 10). Paladins add 1d8 radiant to every melee hit from level 10."),
      ];
    });
    this.add("Combat", "maneuvers", "Maneuvers and reactions", () => [
      p("Anyone fighting with a weapon has superiority dice: 2, +1 per 30 Attack or Archery levels, +2 for fighters and +1 for barbarians, paladins, rangers, rogues and monks. They're d6, a size bigger every 30 levels of your style (up to d12). One comes back every 15 seconds in a fight, and all of them between fights."),
      p("Set one maneuver (two from Attack or Archery 40) on the Combat tab. The first one that fits fires by itself: on a hit it adds the die to damage and tries its effect (the target saves against 8 + proficiency + your better of STR and DEX)."),
      table(["Maneuver", "Effect"], Maneuvers.map(m => [m.name + (m.meleeOnly ? " (melee)" : ""), m.text])),
      p("You also get one reaction every 6 seconds. Leave it on \"best available\" and the right one is used when it can change the outcome: a defence that would turn a hit into a miss, a riposte when you're missed, or a rebuke when you're hit."),
      table(["Reaction", "When and what"], Reactions.map(r => [r.name, r.text])),
    ]);
    this.add("Combat", "ammo", "Arrows, sigils and saving them", () => [
      p("Every arrow you shoot and every sigil a spell uses is gone. Wear a quiver (made with Fletching) or a sigil mantle (made with Sigilcraft) in your cape slot for a chance that each one isn't used up. The Archery and Magic mastery cloaks save the most. Only one cape at a time, so a mastery cloak from another skill saves nothing."),
      table(["Cape", "Made with", "Wear", "Saves"], c.items.all.filter(d => d.ammoSave > 0).map(d => {
        const recipe = c.activities.all.find(x => x.outputs.some(o => o.itemId === d.id));
        return [d.name, recipe ? `${SkillInfo.name(recipe.skill)} ${recipe.level}` : "Level 99 cloak", `${SkillInfo.name(d.requiredSkill)} ${d.requiredSkillLevel}`, Math.round(d.ammoSave * 100) + "%"];
      })),
    ]);
    this.add("Combat", "prayer", "Prayer and blessings", () => [
      p(`Monsters drop bones. Bury them anywhere, or offer them at the Ashfield chapel shrine (Prayer 10) for 3.5x the XP. Bone XP: ${Object.entries(BoneXp).map(([k, v]) => `${name(k)} ${v}`).join(", ")}.`),
      p("Blessings are passive auras. Switch them on from the Combat tab or the Prayer skill page. You can keep one on at Prayer 1, plus one more every 20 levels (five at Prayer 80)."),
      p("Your prayer points are 10 + your Prayer level. Combat blessings only use points while you fight, and skilling blessings only while you train a non-combat skill (not while a full box or empty spots have paused you). The higher your Prayer, the less they use: half the listed rate at level 1, a quarter at 99."),
      p("When prayer drops below 30%, it tops itself up from your bank: first any prayer potion you've ticked Keep up, then bones, cheapest first (if \"Offer bones\" is ticked). Each bone offered this way gives its normal burying XP, so keeping blessings on trains Prayer, online or offline. Prayer also comes back slowly while you rest (no activity): a point every 4 seconds."),
      table(["Bones", "Prayer restored", "Prayer XP"], Object.entries(BonePrayer).map(([k, v]) => [name(k), v, BoneXp[k] ?? 0])),
      table(["Blessing", "Prayer", "When", "Drain per second (before level)", "Effect"], c.blessings.map(b => [b.name, b.level, b.context === "combat" ? "Combat" : "Skilling", b.drain, b.mods.map(m => describeMod(m)).join(", ")])),
    ]);
    this.add("Combat", "potions", "Potions", () => [
      p("Brew potions with Herblore from a herb, a vial (shaped from clay with Crafting) and usually a Hunter ingredient. Effect potions last 5 minutes; tick Keep up on the Combat tab to re-drink one whenever it runs out. Healing draughts are eaten automatically like food."),
      table(["Potion", "Herblore", "Ingredients", "Effect"], c.potions.map(x => [
        x.name, x.level, [name(x.herb), "vial", x.secondary ? name(x.secondary) : ""].filter(y => y).join(", "),
        x.heals > 0 ? `Heals ${x.heals}` : x.prayer > 0 ? "Restores 25% prayer + 5" : x.mods.map(m => describeMod(m)).join(", ") + (x.context === "skilling" ? " (skilling)" : ""),
      ])),
    ]);

    this.add("Combat", "imbuing", "Jewellery and imbuing", () => [
      p("Crafting makes rings, amulets and pocket charms from a bar and (usually) a cut gem, in three settings: gold, moonsilver (+1 to every bonus) and emberheart (+2). Each setting has its own recipe tab."),
      p(`On the Sigilcraft skill page, the altar imbues a ring, amulet or charm from your bank with one random effect out of ${ImbueEffects.length}. Re-rolling an imbued piece costs the same and always lands on a different effect. Imbue power is the gem's tier (2 for plain pieces), +2 in moonsilver and +4 in emberheart; it sets the cost and the strength.`),
      table(["Name", "Effect at power 11", "Per point of power"], ImbueEffects.map(e => [e.title, describeMod({ stat: e.stat, value: e.perPower * 11 }), `+${(e.perPower * 100).toFixed(1)}%`])),
      table(["Power", "Sigilcraft", "Sigils", "Gold", "XP"], [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(pw => {
        const k = imbueCost(pw);
        return [pw, k.level, `${k.sigils} ${name(k.sigil)}`, fmt(k.gold), fmt(k.xp)];
      })),
    ]);

    // ---------------------------------------------------------------- economy
    this.add("Economy", "house", "Your house", () => [
      p("Buy a rundown shack in Ashfield for 1,000 gold on the House tab, then upgrade it with Construction. Each tier holds more rooms. Build a room in a free space, then furnish it: every room has three or four things to build, each with five tiers, and each tier gives a permanent bonus that replaces the one below it. You can only have one of each room, so choose what suits how you play; tearing a room down loses its furniture."),
      p(`The chapel's altar refills your prayer and makes your active blessings stronger for a while (+10% and 10 more minutes per altar tier, up to +50% for an hour). You can only pray there at home in Ashfield Outskirts until you build a portal focus, which lets you pray from anywhere. Tick the altar's auto option and it renews itself whenever the grace ends.`),
      table(["House", "Rooms", "Construction", "Gold", "Materials"], HouseTiers.map(t => [t.name, t.rooms, t.level, fmt(t.gold), t.materials.map(m => `${m.count} ${name(m.itemId)}`).join(", ") || "-"])),
      table(["Room", "Construction", "Builds", "Bonuses at tier 5"], Rooms.map(r => [r.name, r.level, r.hotspots.map(h => h.name).join(", "),
        r.hotspots.map(h => h.tiers[h.tiers.length - 1].bonuses.map(describeHouseBonus).join(", ")).join("; ")])),
      p(`Each build has five tiers, 12 Construction levels apart. Tier 1 needs wooden frames; higher tiers need sturdy, ironwood, duskwood and glimmer frames, brick and stone wall sections, gilded trim and marble columns. Some builds also need cushions or tapestries. Altar grace at tier 5: +${Math.round(Altar.boost(5) * 100)}% for ${Altar.minutes(5)} minutes.`),
      p("Construction makes the materials: saw logs into planks, assemble frames (planks and nails), cut limestone and marble into blocks, lay walls, and stitch cushions and tapestries. Smithing forges the nails, Crafting fires bricks and weaves cloth, Mining quarries limestone (level 20) and marble (level 55), and Woodcutting supplies the logs."),
    ]);
    this.add("Economy", "bank", "Bank", () => [
      p(`Everything you own is in your bank. It starts with ${Bank.DefaultCapacity} slots. Each slot holds one stack of up to ${fmt(Bank.StackLimit)}; more of the same item spills into another slot. Buy 10 more slots at a time with gold on the Bank tab (each purchase costs 35% more), up to ${Bank.MaxCapacity}. Some challenges also reward extra slots. When the bank is full, loot and crafted items are lost and workers stop.`),
    ]);
    this.add("Economy", "boxes", "Storage boxes", () => [
      p(`Each gathering skill has a storage box (${ContainerInfo.skills.map(s => ContainerInfo.name(s).toLowerCase()).join(", ")}). Gathering goes into it, and when it's full gathering pauses until you bank it (Bank buttons in the side panel). Production can use what's inside. Boxes start at tier 1 and are upgraded by crafting from logs and ingots; they can't be bought.`),
      table(["Tier", "Name", "Holds", "Needs", "Materials"], Array.from({ length: ContainerInfo.MaxTier }, (_, i) => i + 1).map(t => {
        const def = ContainerInfo.getTier(t)!;
        return [t, ContainerInfo.tierName(t), def.capacity, t === 1 ? "free" : `Smithing ${def.smithingLevel}, Woodcutting ${def.woodcuttingLevel}`,
          def.materials.map(m => `${m.count} ${name(m.itemId)}`).join(", ") || "-"];
      })),
    ]);
    this.add("Economy", "workers", "Workers", () => [
      p("Each region has its own miner, woodcutter, fisher and trapper (where it has those spots). They gather that region's spots into your bank, online and offline, for an hourly wage, and can only do what you know how to do yourself. Charisma and some feats make them faster and cheaper."),
      table(["Region", "Speed (vs. a base-speed player)", "Wage an hour", "Tools up to tier"], c.regions.all.map(r => [r.name, `${Math.round(WorkerInfo.speed(r.index) * 100)}%`, WorkerInfo.wagePerHour(r.index), WorkerInfo.toolTier(r.index)])),
    ]);
    this.add("Economy", "farming", "Farming", () => [
      p("Plant from the Farm tab. Crops grow in real time, including offline, then wait to be harvested into the bank. When a crop is ready there's a chance it was diseased and gives nothing: 30% at the seed's level, falling to 0 over 40 levels. With Auto on, a ready patch harvests itself and replants if you have another seed. Common seeds are sold by the seed merchant; rarer ones drop from monsters, bosses and Thieving."),
      h("Patches"),
      table(["Patch", "Opens at Farming"], PatchTypes.layout.map((x, i) => [`${PatchTypes.name(x.type)} ${PatchTypes.layout.slice(0, i + 1).filter(y => y.type === x.type).length}`, x.level])),
      h("Seeds"),
      table(["Seed", "Patch", "Farming", "Grows", "Gives", "Price"], c.seeds.map(sd => [
        sd.name, PatchTypes.name(sd.type), sd.level, formatDuration(sd.growSeconds), `${sd.yieldMin}-${sd.yieldMax} ${name(sd.product)}`, sd.price > 0 ? `${sd.price} gold` : "drops only",
      ])),
    ]);

    // ---------------------------------------------------------------- adventure
    this.add("Adventure", "quests", "Quests", () => [
      p("Quests give gold, XP, items and quest points. Boss quests also give a bonus feat. Kill objectives count kills made after you accept the quest; delivery objectives take the items when you hand in."),
      ...c.regions.all.flatMap(r => {
        const qs = c.quests.all.filter(q => q.area === r.name);
        return qs.length ? [h(r.name), table(["Quest", "Giver", "After", "Objectives"], qs.map(q => [
          q.name, q.giver, q.requires.map(id => c.quests.get(id)?.name ?? id).join(", ") || "-",
          q.objectives.map(o => o.kind === 0 ? `Defeat ${c.monsters.get(o.target)?.name ?? o.target} x${o.amount}` : o.kind === 1 ? `Bring ${o.amount} ${name(o.target)}` : `${SkillInfo.name(o.skill)} ${o.amount}`).join("; "),
        ]))] : [];
      }),
    ]);
    this.add("Adventure", "challenges", "Challenges", () => [
      p(`There are ${c.challenges.length} challenges on the Challenges tab: level milestones in every skill (10, 25, 50, 75, 99), totals of things gathered and made, total level, monsters, elites, bosses and regions, quests and character level. Each pays gold, and often XP, items or extra bank slots. Claim them when they're done.`),
    ]);
  }
}
