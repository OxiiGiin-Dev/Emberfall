# Emberfall (web)

The browser version of Emberfall, and now the main version: TypeScript with no runtime dependencies. It started as a port of the Unity version in `../Assets/Emberfall` and still imports Unity saves.

## How it differs from the Unity version

- **Feats instead of the skill tree, and no prestige.** You pick a D&D feat when you create your character, another every 5 character levels, and one per boss quest. There are about 60 feats. Many grant an ability used automatically in combat (Second Wind, Action Surge, Rage, Divine Smite, Stunning Strike, Sneak Attack, Bless, Hex, Shield, Misty Step, Spiritual Weapon, Healing Word and more). The rest are passive, like Tough, Lucky, War Caster or Great Weapon Master, and some come with prerequisites (ability scores, skill levels, character level or another feat).
- **Six regions with travel:** Ashfield Outskirts, Cinderwood, Duskmire, Greyspire Highlands, Ashen Wastes and Emberdeep Vents. Monsters and gathering spots belong to a region, and each region needs a character level to enter. Travel takes 10 seconds per step. Production, the bank and workers work anywhere.
- **No backpack.** Each gathering skill has a storage box (ore cart, timber rack, fish creel) with 10 tiers, holding 28 up to 700 items. Gathering fills the box and pauses when it's full until you bank it. Upgrades are crafted from logs and ingots and can't be bought. Everything else (loot, crafted items, quest rewards) goes straight to the bank. You wear gear and eat food from the bank.
- **21 skills.** New ones: Thieving, Agility, Hunter, Farming, Herblore, Firemaking, Sigilcraft (Emberfall's runecrafting) and Prayer.
  - Every training method has a failure chance that falls to 0 as you out-level it. Gathering failures waste the time; burnt or cracked production ruins its inputs; fires fizzle; Thieving gets you stunned and hurt; Agility falls hurt.
  - Farming runs on the Farm tab (8 patches, real-time growth, disease, auto-replant, seed merchant).
  - Potions run on a Keep-up toggle on the Combat tab. Spells use sigils. Bones are buried or offered for Prayer, and blessings drain prayer points in combat.
- **More monsters:** a second boss in every region (12 in total), and an elite version of every normal monster. Elites turn up 5% of the time, or can be hunted directly after 50 kills. Every monster has a weakness.
- **Gathering limits and guilds.** Mining, Woodcutting, Fishing and Hunter each have a pool (base plus 3 per level) that refills fully every 20 minutes. Farming has no limit. Guilds multiply the pool by 3 and give +5% XP; expert areas (level plus quest requirements) multiply it by 5 and give +10% XP.
- **Farming patches by type.** You start with two vegetable patches; herb patches, fruit bushes, tree patches and fruit trees open as Farming rises, 14 patches in all.
- **Bank of 100 slots.** Stacks hold up to 1,000 and then spill into a new slot. Buy 10 more slots for gold (the price rises each time), or earn them from challenges.
- **Workers in every region.** Each region has its own miner, woodcutter, fisher and trapper; speed and wages rise along the road.
- **Recipe tabs** for production skills (for example each metal's equipment in Smithing), 17 more quests, over 190 challenges with rewards, and an in-game Wiki tab.
- **Ammo is used up.** Every arrow and every spell cast (Ember Bolt included) uses ammo. Quivers (Fletching) and sigil mantles (Sigilcraft) in the cape slot save 10-50%; the Archery and Magic mastery cloaks save 60%.
- **Jewellery and imbuing.** Rings, amulets and pocket charms in gold, moonsilver and emberheart settings. The Sigilcraft altar imbues one with a random effect (15 possible) and can re-roll it.
- **Prayer for an idle game.** Blessing slots grow with Prayer (1 to 5). Combat blessings use prayer only while fighting, skilling blessings only while skilling, and prayer tops itself up from prayer potions and bones in the bank, which trains Prayer.
- **Construction and your house.** A 22nd skill. Buy a rundown shack in Ashfield and upgrade it through six tiers to a keep (2 to 9 rooms). Twelve themed rooms (parlour, kitchen, workshop, garden, chapel, training yard, study, storeroom, trophy hall, alchemy lab, lodge, portal chamber) each have 3-4 builds with five tiers of permanent bonuses. The chapel altar refills prayer and strengthens blessings for a while. Materials come from Construction (planks, frames, walls, fittings), Smithing (nails), Crafting (bricks, cloth) and Mining (limestone, marble).
- **Balance pass (Dec 2026).** Trees have a hidden log count that grows with level and drop bird's nests (seeds, gems, jewellery); farm trees give bonus Woodcutting XP; crops yield more at higher Farming; thieving scrapes you on success; bones always drop and need Prayer levels; bosses take 4-20 minutes; combat XP halved; challenge gold quartered; gathering limits measured in time; bigger boxes; real worker wages; seeds and crafted items priced from what goes into them. Tools in scripts/: balance.ts (bot playthrough), rates.ts (rate tables), bosses.ts.
- **Slayer.** A 23rd skill: four slayer masters assign monster tasks by combat and Slayer level; kills on task give Slayer XP equal to the monster's HP; finished tasks pay points (5x/15x/25x every 10th/50th/100th in a row) for skips, blocks, unlocks and the Slayer's mask. Auto mode chains tasks for idle play.
- **Dungeons, mastery, pets and polish.** Four dungeons (rooms back to back, a dungeon-only boss with mechanics, a chest and a unique). Every activity has its own mastery level (speed, double haul or kept materials, fewer fails, bonus XP) and combat has monster lore. 22 pets with permanent bonuses. A 14-step getting-started tutorial with rewards, and a welcome-back summary of offline progress.
- **Tabletop parchment look:** parchment pages on a wooden table, leather and brass navigation, wax-seal buttons, Cinzel and Crimson Pro type.
- 13 new monsters, plus two new bosses (Skarn, the Stone King and Malgrith, the Ashen Tyrant) with quests and unique drops.
- Save version 9 (old backpacks move to the bank, old box tiers map onto the new ten, new skills start at level 1). Unity saves still import, but a web save won't load in Unity.

## Run it

Install [Bun](https://bun.sh) once, then from this folder run:

```bash
bun run build      # builds dist/ (open dist/index.html through any static server)
bun run dev        # rebuilds on every change
bun test           # 84 logic tests (combat, skills, feats, farming, quests, saves...)
bunx tsc --noEmit -p .   # type-check (needs TypeScript installed)
```

To play locally, serve `dist/` with any static server, for example `cd dist && python3 -m http.server 8000`, then open http://localhost:8000.

## Layout

- `src/core/`: game logic with no DOM: content tables, the `EmberfallGame` simulation, containers, the passive tree and the save format.
- `src/ui/`: the DOM interface. `app.ts` is the shell (top bar, nav, paper doll, backpack, log). Each tab is in `ui/tabs/`.
- `src/main.ts`: wires it together. The simulation ticks 10 times a second, and the game autosaves to `localStorage` every 30 seconds and when the tab closes. Gaps over 10 seconds count as offline progress, capped like the Unity version.
- `tests/`: bun tests.

## Saves

- Saves live in the browser's `localStorage` under `emberfall_save`.
- **Export** downloads the save as JSON and copies it to the clipboard.
- **Import** loads a JSON file. That works for a web export or the Unity save at `%USERPROFILE%\AppData\LocalLow\<company>\Emberfall\emberfall_save.json` (Unity's `Application.persistentDataPath`).

## Deploying

`.github/workflows/pages.yml` runs the tests, builds and deploys to GitHub Pages on every push to `main` that touches `web/`. To turn it on: go to **Settings → Pages** and set **Source** to **GitHub Actions**. On the free plan, GitHub Pages needs the repository to be public.
