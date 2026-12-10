# Emberfall (V2)

A complete Unity rebuild of Emberfall: an idle RPG that combines a D&D-style character sheet with RuneScape 3-style idle skilling.

- **Character:** six ability scores (STR, DEX, CON, INT, WIS, CHA). You create the character with D&D 5e point-buy: every score starts at 8, you get 27 points, and the maximum is 15. Each character level adds an ability point. Abilities affect both skilling and combat stats.
- **Skills:** Mining, Woodcutting, Fishing, Smithing, Fletching and Cooking, levels 1 to 99 on the RS3 XP curve. Train them idly. Higher levels and better tools unlock better resources and recipes.
- **Storage GUI:** a 28-slot backpack, bank storage and a worn-equipment panel. Items can be clicked or dragged between them.
- **Skill points and prestige:** every skill level-up gives 1 skill point. Spend points on 8 permanent upgrades (5 ranks each; a rank costs its rank number in points). Prestige at total skill level 75 (+25 each time) to reset the run for permanent bonuses.
- **Gold and storage:** sell items from the bank for gold (Charisma raises prices). Craft or buy an ore box, a log basket or a fish barrel. Each holds that skill's resources while you gather, and can be upgraded from 50 to 350 capacity.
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

Mine copper and tin, smelt bronze bars, then forge a bronze pickaxe, hatchet, sword and armour. Iron opens coal, coal opens steel, and steel opens mithril. Woodcutting feeds Fletching (bows and the fly rod). The fly rod unlocks trout and salmon, the steel harpoon unlocks lobster, and Cooking turns fish into food.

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
| 1 Bronze-bound | 50 | 10 logs + 3 bronze bars | Smithing 5, Woodcutting 5 | 250 gold |
| 2 Iron-bound | 100 | 15 oak logs + 5 iron bars | Smithing 20, Woodcutting 20 | 1,500 gold |
| 3 Steel-bound | 200 | 20 willow logs + 5 steel bars | Smithing 35, Woodcutting 35 | 6,000 gold |
| 4 Mithril-bound | 350 | 30 willow logs + 5 mithril bars | Smithing 55, Woodcutting 40 | 20,000 gold |

## Workers

Workers gather at 35% of base speed, deliver to the bank, and stop if you run out of gold or bank space. Wages depend on their tool tier: 120 / 300 / 700 / 1,500 gold per hour. To upgrade one, give them a better tool for their skill from your backpack or bank (the tool is used up). They can only gather what you're high enough level to show them.

## Ability effects

| Ability | Effect |
|---|---|
| STR | Attack rating (+2 per modifier) |
| DEX | Gathering speed (+4% per modifier) and defense rating |
| CON | Max hit points (+10 per modifier) |
| INT | Production speed (+4% per modifier) |
| WIS | Skill XP (+3% per modifier) |
| CHA | Chance to gather double resources (+2% per modifier) |

Some higher-tier gear also gives ability bonuses, like magic items in D&D.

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
