# Emberfall (web)

The browser version of Emberfall. TypeScript with no runtime dependencies. It plays the same as the Unity version in `../Assets/Emberfall` and uses the same save format, so a Unity save imports directly.

## Run it

Install [Bun](https://bun.sh) once, then from this folder run:

```bash
bun run build      # builds dist/ (open dist/index.html through any static server)
bun run dev        # rebuilds on every change
bun test           # 65 logic tests (combat, skills, tree, quests, saves...)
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
