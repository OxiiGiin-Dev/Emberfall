// The getting-started checklist: one step at a time, each with a hint and a small reward.
import { ItemAmount, SkillId } from "./basics";
import type { EmberfallGame } from "./game";

export interface TutorialStep {
  id: string;
  title: string;
  hint: string;
  /** Which tab the step happens on. */
  tab: string;
  done: (g: EmberfallGame) => boolean;
  gold: number;
  items: ItemAmount[];
}

const it = (itemId: string, count: number): ItemAmount => ({ itemId, count });

export const TutorialSteps: readonly TutorialStep[] = [
  { id: "character", title: "Create your character", tab: "character", gold: 50, items: [],
    hint: "Spend your ability points on the Character tab and press Confirm. Strength helps Mining and melee; Dexterity archery; Intelligence magic.",
    done: g => g.character.creationComplete },
  { id: "class", title: "Choose a class and an ancestry", tab: "character", gold: 50, items: [],
    hint: "Character tab: pick a class (Fighter, Rogue, Wizard, Cleric, Ranger or Paladin) and an ancestry. Your class grants features as you level; your ancestry gives traits now. The first choice is free.",
    done: g => !!g.classId && !!g.ancestryId },
  { id: "feat", title: "Choose your first feat", tab: "feats", gold: 50, items: [],
    hint: "Feats are D&D-style talents. Pick one on the Feats tab; you get another every 5 character levels.",
    done: g => g.feats.count > 0 },
  { id: "mine", title: "Mine some copper", tab: "skills", gold: 25, items: [],
    hint: "Skills tab, Mining, Mine copper. Ore goes into your ore cart (right-hand side).",
    done: g => g.actionCounts[SkillId.Mining] >= 5 },
  { id: "bank", title: "Bank your ore cart", tab: "skills", gold: 25, items: [],
    hint: "Press Bank next to the ore cart, or Bank all. Gathering pauses when a box is full.",
    done: g => g.bank.count("copper_ore") > 0 },
  { id: "tin", title: "Mine some tin", tab: "skills", gold: 25, items: [],
    hint: "Bronze needs copper and tin. Mine a few tin ore too, then bank them.",
    done: g => g.bank.count("tin_ore") > 0 || g.actionCounts[SkillId.Smithing] > 0 },
  { id: "smelt", title: "Smelt a bronze ingot", tab: "skills", gold: 50, items: [],
    hint: "Skills tab, Smithing, Smelt bronze ingot. Production uses what's in your bank and boxes.",
    done: g => g.actionCounts[SkillId.Smithing] >= 1 },
  { id: "sword", title: "Forge a bronze sword", tab: "skills", gold: 50, items: [],
    hint: "Smithing, the Bronze equipment tab, Forge bronze sword. A sword or two ingots' worth of armour will help a lot.",
    done: g => g.ownsItem("bronze_sword") || (!!g.weapon && !g.isUnarmed) },
  { id: "wield", title: "Wield a weapon", tab: "bank", gold: 50, items: [],
    hint: "Click the sword in your bank to wield it. Without one you fight with your fists (Strike, Kick or Block).",
    done: g => !g.isUnarmed },
  { id: "fish", title: "Catch and cook some fish", tab: "skills", gold: 50, items: [it("bronze_arrows", 50)],
    hint: "Fishing gives raw fish; Cooking turns them into food. Food in your bank is eaten automatically in fights.",
    done: g => g.actionCounts[SkillId.Cooking] >= 5 },
  { id: "fight", title: "Win a fight", tab: "combat", gold: 100, items: [],
    hint: "Combat tab: fight a field rat. The chips on each card show what it's vulnerable to (▲), resists (▼) and is immune to (✕): rats take extra bludgeoning and fire. Pick a training stance to choose which skill gets the XP.",
    done: g => g.combatKills > 0 },
  { id: "quest", title: "Take a quest", tab: "quests", gold: 50, items: [],
    hint: "The Quests tab has tasks for gold, XP and bonus feats. Start with Rats in the Grain.",
    done: g => g.questsTaken > 0 },
  { id: "plant", title: "Plant a seed", tab: "farm", gold: 50, items: [it("potato_seed", 10)],
    hint: "Farm tab: buy seeds from the merchant and plant them. Crops grow even while you're away.",
    done: g => g.patches.some(p => p.seedId) || g.harvests > 0 },
  { id: "slayer", title: "Take a slayer task", tab: "slayer", gold: 100, items: [],
    hint: "Slayer tab: Warden Hale gives tasks to anyone. Kills on task give Slayer XP and points.",
    done: g => !!g.slayerTask || g.slayerTasksDone > 0 },
  { id: "lootbag", title: "Send your loot home", tab: "combat", gold: 100, items: [],
    hint: "Kill loot waits in your loot bag until it's sent home (Combat tab). Lose a fight and half of it is gone, but every kill in a row adds +1% loot. Press Bank loot now, or pick how often it goes home.",
    done: g => g.counters.lootBanks > 0 },
  { id: "market", title: "Trade at a market", tab: "market", gold: 50, items: [it("spirit_shard", 30)],
    hint: "Every town has a market (Market tab): buy supplies, or sell your goods. Each market pays 25% more for what its region wants.",
    done: g => g.counters.marketDeals > 0 },
  { id: "infuse", title: "Infuse a Summoning pouch", tab: "skills", gold: 50, items: [it("ember_charm", 3)],
    hint: "Skills tab, Summoning: a pouch takes a charm (monsters drop them), spirit shards (markets sell them) and an ingredient. The Spark sprite needs ashes from Firemaking.",
    done: g => g.actionCounts[SkillId.Summoning] > 0 },
  { id: "summon", title: "Summon a familiar", tab: "summoning", gold: 100, items: [],
    hint: "Summoning tab: summon a familiar from a pouch. Combat familiars fight beside you; skilling ones speed up a skill.",
    done: g => g.counters.summons > 0 },
  { id: "house", title: "Buy a house", tab: "house", gold: 0, items: [it("wooden_frame", 2)],
    hint: "House tab: a rundown shack costs 1,000 gold. Rooms and furniture give permanent bonuses.",
    done: g => g.hasHouse },
  { id: "reputation", title: "Make friends", tab: "tavern", gold: 200, items: [],
    hint: "Everything you do in a region wins its faction's favour (Tavern tab). Friendly and above means more gold and XP there, and the quartermaster's gear.",
    done: g => [...g.reputation.values()].some(v => v >= 500) },
];
