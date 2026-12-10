# Emberfall (V2)

A complete Unity rebuild of Emberfall: an idle RPG that combines a D&D-style character sheet with deep, RuneScape-inspired idle skilling, set in its own world.

- **Character:** ten ability scores (STR, DEX, AGI, CON, END, INT, WIS, PER, CHA, LCK). You create the character with D&D-style point-buy: every score starts at 8, you get 45 points, and the maximum is 15. Each character level adds an ability point, up to 30. Every +1 modifier gives one combat stat and one idle/skilling stat.
- **Skills:** Melee, Archery, Magic, Defense, Mining, Woodcutting, Fishing, Smithing, Fletching, Cooking and Crafting, levels 1 to 99 on a classic idle-MMO XP curve, with content up to about level 90. Train them idly. Higher levels and better tools unlock better resources and recipes. The Skills tab shows items/hour, XP/hour, the next unlock and time to the next level.
- **Backpack and equipment:** a fixed 28-slot backpack with sorting and RS stack colours. There's a worn-equipment paper doll with 12 slots (including Cape, Ammo and Pocket), two-handed weapons, and a toolbelt so tools don't use backpack slots. Right-click any item for options (wear, toolbelt, deposit, sell, examine, drop), or click or drag it between the backpack, bank, equipment and toolbelt.
- **Skill points and prestige:** every skill level-up gives 1 skill point. Spend points on 8 permanent upgrades (5 ranks each; a rank costs its rank number in points). Prestige at total skill level 100 (+25 each time) to reset the run for permanent bonuses.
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

- **Styles:** your main-hand weapon decides your style. Swords and tools use **Melee** (STR), bows use **Archery** (DEX) and need arrows in the ammo slot (about 1 in 4 is recovered), and staffs use **Magic** (INT). Every fight also trains **Defense**. Weapons need the matching combat level, and armour needs Defense, by tier: 1, 10, 20, 35, 50, 65.
- **Attacks:** d20 + proficiency (2 + level/10) + ability modifier + weapon tier, against the monster's Armor Class. A natural 1 always misses. A natural 20 always crits, and each Perception modifier widens the crit range (19-20, 18-20...). Damage is the weapon's dice + ability modifier + level/10 + gear power.
- **Magic:** spells cost mana (INT and Magic level raise the pool, WIS speeds regeneration). The **Ember Bolt** cantrip is free and is cast whenever you lack mana. Attack spells roll to hit, Arcane Darts never miss, and big spells (Thunderburst, Firestorm, Starfall) give the monster a saving throw against your spell DC for half damage. Staffs are crafted from logs and gems.
- **Defense:** your AC is 10 + DEX (max +3) + armour + Defense level/10. Monsters roll d20 + their to-hit against it. Agility gives a chance to dodge, and Constitution reduces damage.
- **Weakness triangle:** each monster takes +25% damage from one style and -25% from another, shown on its card.
- **Survival:** you regenerate HP slowly and recover 10% after each kill. Auto-eat (off/30/50/70%) eats food from your backpack. If you lose, you just retreat; nothing is lost.
- **Areas:** Ashfield Outskirts (levels 2-9), Cinderwood (15-28), Duskmire (38-55), Emberdeep Vents (68-95, ending with the Cinder Wyrm).
- Combat XP: 4 per damage to the style skill and 1.33 to Defense. Character XP and skill points apply as usual.

## Skill points (upgrades)

| Upgrade | Per rank (max 5) |
|---|---|
| Swift Hands | +4% gathering speed |
| Artisan | +4% production speed |
| Scholar | +5% skill XP |
| Prospector | +2% chance of double gathering yield |
| Conservation | +4% chance production uses no materials |
| Packrat | +20% storage container capacity |
| Foreman | +10% worker speed |
| Merchant | +5% sell prices, -5% worker wages |

**Prestige** resets skills, upgrades, items, bank, gold, containers and workers, but keeps your character (name, abilities, character level). Each prestige permanently adds +10% skill XP, +5% sell prices and 3 starting skill points.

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

All content (items, recipes, levels, XP) is in `Core/GameContent.cs`. The save file is `emberfall_save.json` in `Application.persistentDataPath`. To wipe it, use **Start new game** on the Character tab.

## Roadmap

- Combat (attack/defense ratings, HP and food are already in place), monsters and drops
- Crafting (leather, jewelry for the neck and ring slots), more metals (adamant, rune)
- Real item icons, and moving content to ScriptableObjects
- Shops and gold (Charisma price discounts)
