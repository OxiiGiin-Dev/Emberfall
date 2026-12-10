# Emberfall (V2)

> **Web version:** the game now also runs in the browser. See [`web/`](web/README.md). The Unity version below is kept as a reference and stays in sync with it, including the save format.

A complete Unity rebuild of Emberfall: an idle RPG that combines a D&D-style character sheet with deep, RuneScape-inspired idle skilling, set in its own world.

- **Character:** ten ability scores (STR, DEX, AGI, CON, END, INT, WIS, PER, CHA, LCK). You create the character with D&D-style point-buy: every score starts at 8, you get 45 points, and the maximum is 15. Each character level adds an ability point, up to 30. Every +1 modifier gives one combat stat and one idle/skilling stat.
- **Skills:** Attack, Strength, Defense, Archery, Magic, Vitality, Mining, Woodcutting, Fishing, Smithing, Fletching, Cooking and Crafting, levels 1 to 99 on a classic idle-MMO XP curve, with content up to about level 90. Train them idly. Higher levels and better tools unlock better resources and recipes. The Skills tab shows items/hour, XP/hour, the next unlock and time to the next level.
- **Backpack and equipment:** a fixed 28-slot backpack with sorting and RS stack colours. There's a worn-equipment paper doll with 12 slots (including Cape, Ammo and Pocket), two-handed weapons, and a toolbelt so tools don't use backpack slots. Right-click any item for options (wear, toolbelt, deposit, sell, examine, drop), or click or drag it between the backpack, bank, equipment and toolbelt.
- **Passive skill tree and prestige:** every skill level-up gives 1 skill point. Spend them on a Path of Exile-style passive tree of about 100 nodes: eight branches (Warrior, Ranger, Mage, Rogue, Artisan, Gatherer, Merchant, Guardian) with small nodes, notables, build-changing keystones and nine activatable skills. Prestige at total skill level 100 (+25 each time) to reset the run for permanent bonuses.
- **Quests and bosses:** 14 quests across four areas, with kill, delivery and level objectives. They unlock four bosses with unique drops, and give permanent skill points that survive prestige.
- **Gold and storage:** sell items from the bank for gold (Charisma raises prices). Craft or buy an ore cart, a timber rack or a fish creel. Each holds that skill's resources while you gather, and can be upgraded from 50 to 350 capacity.
- **Workers:** hire an NPC miner, woodcutter or fisher who gathers into your bank at about a third of your speed, for an hourly gold wage. Give them better tools to unlock better resources.
- **Idle:** the game autosaves every 30 seconds and simulates up to 8 hours of offline progress when you return. That includes workers and their wages.

## First-time setup (Unity 6.7)

This repo holds the game's code and UI (`Assets/Emberfall`). Create the Unity project shell once, then pull this repo into it:

1. In Unity Hub, create a new **Universal 2D** project named `Emberfall` with Unity 6.7.
2. Close Unity. In a terminal, run these from the project folder:
   ```bash
   git init
   git remote add origin https://github.com/OxiiGiin-Dev/Emberfall.git
   git fetch origin
   git checkout -b main --track origin/main
   ```
3. Reopen the project in Unity and press **Play** in any scene. The game builds its own UI at runtime, so you don't need to set up a scene.
4. Commit the project shell so the repo is complete:
   ```bash
   git add -A
   git commit -m "Add Unity project settings and packages"
   git push
   ```

## How to play

1. **Character tab:** name your character, spend 27 points, and press **Confirm character**.
2. **Skills tab:** pick a skill and press **Start** on an activity. It repeats until you stop it or run out of materials or space.
3. **Bank link** (top bar, on by default): production uses materials stored in your bank, and anything that doesn't fit in your backpack goes to the bank.
4. **Backpack:** click an item to equip it. When the Bank tab is open, clicking an item deposits it.
5. **Bank:** click an item to withdraw it (1, 5, 10 or All). Drag to reorder.
6. **Equipment:** click a worn item to remove it. You can drag items between all three panels.

### Progression path

Emberfall uses its own materials. The XP curve is the classic 1-99 curve, but the names, tiers and level gates are our own.

- **Metals:** bronze, iron, cindersteel, moonsilver, starmetal and emberheart, smelted into ingots. Each tier of pickaxe and hatchet opens the next rocks and trees, and coal is needed from cindersteel up.
- **Mining:** copper and tin (1), iron (12), coal (22), gold (28), moonsilver (35), starmetal (55), emberheart (75). About 1 action in 60 also finds an uncut gem.
- **Woodcutting:** birch (1), ash (12), cedar (28), ironwood (44), duskwood (60), glimmerwood (78). Logs feed Fletching: arrow shafts, shortbows from birch to glimmerwood (82), arrows from 7 up to emberheart (89), and the ash fishing rod.
- **Fishing:** minnows with a net (1), perch and pike with a rod (18/30), glowfin and sailfish with a cindersteel harpoon (42/55), ember eels with a moonsilver harpoon (72). Cooking goes up to ember eel (72).
- **Gear:** sword, helm, breastplate, greaves, shield, boots and gauntlets in every metal.
- **Crafting:** cut lapis (1), jade (20), garnet (35), opal (50) and sunstone (65), then set them in gold ingots as rings and amulets for the Neck and Ring slots. Each gem gives different ability bonuses; for example, a lapis ring gives +1 WIS and a garnet amulet +1 STR and +1 END.

Saves from before the rename are migrated automatically (old item ids map to the new ones).

## Combat (RuneScape loop, D&D rolls)

Pick a monster on the **Combat** tab and fight it automatically. Each kill drops gold and loot, and the next monster appears a moment later. Combat also runs offline.

- **Styles:** your main-hand weapon decides your style. Swords and tools are **Melee** (STR): Attack sets your accuracy and Strength your damage. Bows use **Archery** (DEX) and need arrows in the ammo slot (about 1 in 4 is recovered). Staffs use **Magic** (INT).
- **Training stances (RuneScape style):** pick which skills your combat XP trains, on the Combat tab.
  - **XP pool:** every point of damage gives 5.33 XP. **Vitality** (your HP skill, +5 max HP per level) always takes 25%, and the rest is split evenly between the stance's skills.
  - **Melee:** Accurate (Attack), Aggressive (Strength), Defensive (Defense), or Controlled (all three).
  - **Archery:** Accurate (Archery), Defensive (Defense), or Longrange (both).
  - **Magic:** Focused (Magic), Defensive (Defense), or Warded (both).
  - **Quest combat XP** follows the same split. Weapons need the matching combat level, and armour needs Defense, by tier: 1, 10, 20, 35, 50, 65.
- **Attacks:** d20 + proficiency (2 + level/10) + ability modifier + weapon tier, against the monster's Armor Class. A natural 1 always misses. A natural 20 always crits, and each Perception modifier widens the crit range (19-20, 18-20...). Damage is the weapon's dice + ability modifier + level/10 + gear power.
- **Magic:** spells cost mana (INT and Magic level raise the pool, WIS speeds regeneration). The **Ember Bolt** cantrip is free and is cast whenever you lack mana. Attack spells roll to hit, Arcane Darts never miss, and big spells (Thunderburst, Firestorm, Starfall) give the monster a saving throw against your spell DC for half damage. Staffs are crafted from logs and gems.
- **Defense:** your AC is 10 + DEX (capped by armour) + armour + Defense level/10. Monsters roll d20 + their to-hit against it. Agility gives a chance to dodge, and Constitution reduces damage.
- **Weakness triangle:** each monster takes +25% damage from one style and -25% from another, shown on its card.
- **Survival:** you regenerate HP slowly and recover 10% after each kill. Auto-eat (off/30/50/70%) eats food from your backpack. If you lose, you just retreat; nothing is lost.
- **Areas:** Ashfield Outskirts (levels 2-9), Cinderwood (15-28), Duskmire (38-55), Emberdeep Vents (68-80), each with a boss.
- **Armour types (D&D style):**
  - Robes (light, sewn from linen and gems) keep your full DEX bonus to AC and add spell power.
  - Leathers (medium, stitched from monster hides) cap DEX to AC at +2 and add archery power.
  - Metal armour (heavy) gives the most AC, but no DEX bonus, and each piece is -1 to spell attacks and spell DC.
  - Robes need Magic and Defense, leathers need Archery and Defense, and metal needs Defense, all at the usual tier levels (1, 10, 20, 35, 50, 65).
  - Pull flax with Woodcutting and spin it into linen with Crafting.
- **Monster abilities:** poison (CON save), stuns and hexes (DEX or WIS save), breath weapons (save for half), regeneration (trolls stop healing when hit by magic, D&D style), enrage below a share of HP, life drain and multiattack. Saving throws are d20 + ability modifier + Defense proficiency.
- Old saves: Melee XP was copied to both Attack and Strength, and Vitality started from your Defense XP. The new levels gave skill points.

## Passive skill tree

The **Skill tree** tab is a Path of Exile-style passive web. Drag to pan, scroll to zoom, and hover a node to see what it does and the path to it. Click a node to allocate it: if it isn't connected yet, the cheapest path to it is allocated too. Right-click refunds a node (it costs gold, and only works if the rest of your tree stays connected). **Reset tree** refunds everything for gold.

- **Costs:** small nodes cost 1 point, notables 3, active skills 4 and keystones 6.
- **Branches:**
  - Warrior (STR, melee)
  - Ranger (DEX/AGI, archery)
  - Mage (INT/WIS, spells and mana)
  - Rogue (PER/LCK, crits, drops and gold)
  - Artisan (production speed, saved materials, XP)
  - Gatherer (gathering speed, double yield, rare finds, container space)
  - Merchant (CHA, sell prices, workers, offline time)
  - Guardian (CON/END, AC, damage reduction, saving throws)
- **Bridges:** bridge nodes link neighbouring branches for hybrid builds.
- **Keystones:**

| Keystone | Effect |
|---|---|
| Vampiric Strikes | Heal 8% of damage dealt; no natural HP regeneration |
| Graceful Plate | Armour never limits DEX to AC; heavy armour doesn't hinder spells; -15% mana |
| Arcane Overflow | Double maximum mana; HP regeneration halved |
| Glass Cannon | +40% damage; -25% maximum HP |
| Master Artisan | +25% chance to save materials; -15% production speed |
| Patient Gatherer | +25% double yield; -20% gathering speed |
| Iron Purse | Workers cost no wages but work 35% slower |
| Unwavering Stance | Immune to stuns; you can no longer dodge |

**Active skills** fire automatically when useful. You can turn each one's Auto toggle off, or use it by hand from the Combat tab.

| Skill | Effect |
|---|---|
| Power Strike | Next melee attack gets +5 to hit and double damage dice |
| Volley | Three extra arrows, each with an attack roll |
| Shadowstep | +30% dodge for 8s |
| Mana Shield | Damage drains mana before HP for 12s |
| Hunter's Mark | +20% damage to the target for 15s |
| War Cry | +2 to hit for you and -2 to hit for the monster, for 12s |
| Second Wind | Heal 35% HP, used below 40% HP |
| Artisan's Focus | +50% production speed for 30s |
| Bountiful Harvest | Double gathering yield for 30s |

The old upgrade ranks were refunded into skill points when saves updated to version 5.

**Prestige** resets skills, the tree, items, bank, gold, containers and workers. It keeps your character (name, abilities, character level) and completed quests. Each prestige permanently adds +10% skill XP, +5% sell prices and 3 starting skill points, and quest skill-point rewards are added back every run.

## Quests and bosses

Accept quests on the **Quests** tab. Kills count from when you accept a quest, and delivered items are taken from your backpack or bank when you hand it in.

The quest chains unlock four bosses:

| Boss | Area | Abilities | Unique drops |
|---|---|---|---|
| Grimtooth, Goblin Chief (Lv 14) | Ashfield Outskirts | Multiattack, enrage | Grimtooth's cleaver |
| The Thornmother (Lv 34) | Cinderwood | Regeneration (stopped by magic), poison | Thornweave longbow, Bramble cloak |
| Old Mother Gloam (Lv 58) | Duskmire | Hex, life drain, bog gas | Gloamwood staff, Hag-eye amulet |
| The Cinder Wyrm (Lv 95) | Emberdeep Vents | Fire breath, enrage | Wyrmfang, Wyrmheart amulet, wyrm scales |

## Storage containers

| Tier | Holds | Craft with | Needs | Or buy |
|---|---|---|---|---|
| 1 Bronze-bound | 50 | 10 birch logs + 3 bronze ingots | Smithing 5, Woodcutting 5 | 250 gold |
| 2 Iron-bound | 100 | 15 ash logs + 5 iron ingots | Smithing 20, Woodcutting 20 | 1,500 gold |
| 3 Cindersteel-bound | 200 | 20 cedar logs + 5 cindersteel ingots | Smithing 35, Woodcutting 35 | 6,000 gold |
| 4 Moonsilver-bound | 350 | 25 ironwood logs + 5 moonsilver ingots | Smithing 55, Woodcutting 40 | 20,000 gold |

## Workers

Workers gather at 35% of base speed, deliver to the bank, and stop if you run out of gold or bank space. Wages depend on their tool tier: 120 / 300 / 700 / 1,500 gold per hour. To upgrade one, give them a better tool for their skill from your backpack or bank (the tool is used up). They can only gather what you're high enough level to show them.

## Ability effects

The modifier is (score - 10) / 2, rounded down. Each +1 modifier gives:

| Ability | Combat | Idle / skilling |
|---|---|---|
| STR Strength | +2 melee power | +4% Mining speed |
| DEX Dexterity | +2 ranged power, +2% accuracy | +4% Fletching speed |
| AGI Agility | +3% attack speed, +2% evasion | +1.5% speed on every skill |
| CON Constitution | +10 hit points, +1% damage reduction | +4% Woodcutting speed |
| END Endurance | +2 defense | +30 min offline-progress cap (base 8h) |
| INT Intelligence | +2 magic power | +4% Smithing speed |
| WIS Wisdom | +2 magic defense | +3% XP on all skills, +4% Cooking speed |
| PER Perception | +1% critical chance | +4% Fishing speed, +15% rare-find chance |
| CHA Charisma | - | +2% sell prices, -3% worker wages, +3% worker speed |
| LCK Luck | +5% critical damage | +2% double yield, +2% chance to save materials |

Combat stats are shown on the Character tab now and will drive the combat module.

## Backpack, equipment and toolbelt

- **Backpack:** 28 slots. Resources take one slot each; arrows and shafts stack. Stack counts turn white at 100K and green at 10M. **Sort** groups items by type, then tier, then name.
- **Worn equipment:** Head, Cape, Neck, Ammo, Weapon, Body, Off-hand, Legs, Hands, Feet, Ring and Pocket. Bows are two-handed and block the off-hand. Arrows are worn as a whole stack.
- **Toolbelt:** one pickaxe, hatchet and fishing tool. Tools on the belt count for gathering without using backpack slots, and adding a better tool returns the old one.
- **Rare finds:** gathering can turn up a lucky nugget (pocket, +1 LCK), a woodland cloak (cape, +1 AGI) or a pearl charm (pocket, +1 PER).
- **Mastery cloaks:** reach 99 in a skill to claim its cloak (+2 to that skill's ability) from the Skills tab.

## Code layout

```
Assets/Emberfall/
  Core/        Game simulation in pure C# (no UnityEngine): stats, skills, items, containers, idle loop, save data
  Runtime/     Unity side: bootstrap, GameController (tick + autosave), SaveStore (JSON)
    UI/        GameUI controller, drag-and-drop manipulator, UXML/USS in Resources/
  Tests/Editor EditMode tests for Core (Window > General > Test Runner)
```

Content lives in `Core/GameContent.cs` (items, recipes, spells, monsters) and `Core/GameContent.Adventure.cs` (armour sets, monster abilities, bosses, quests). The passive tree is laid out in `Core/PassiveTree.cs`. The save file is `emberfall_save.json` in `Application.persistentDataPath`. To wipe it, use **Start new game** on the Character tab.

## Roadmap

- More quests, area unlocks and repeatable boss contracts
- Races and classes (each with its own start on the passive tree)
- Real item icons, and moving content to ScriptableObjects
- Shops and gold (Charisma price discounts)
