// Entry point: builds the game and UI, loads the save from localStorage, runs the loop and autosaves.
import { GameContent } from "./core/content";
import { EmberfallGame } from "./core/game";
import { SaveData, savedAt } from "./core/save";
import { App } from "./ui/app";
import { el } from "./ui/dom";
import { CharacterTab } from "./ui/tabs/character";
import { CombatTab } from "./ui/tabs/combat";
import { BankTab, StorageTab, WorkersTab } from "./ui/tabs/economy";
import { QuestsTab } from "./ui/tabs/quests";
import { SkillsTab } from "./ui/tabs/skills";
import { HouseTab } from "./ui/tabs/house";
import { SlayerTab } from "./ui/tabs/slayer";
import { DungeonsTab } from "./ui/tabs/dungeons";
import { TavernTab } from "./ui/tabs/tavern";
import { MarketTab } from "./ui/tabs/market";
import { CollectionTab } from "./ui/tabs/collection";
import { SummoningTab } from "./ui/tabs/summoning";
import { showAwaySummary } from "./ui/welcome";
import { ChallengesTab } from "./ui/tabs/challenges";
import { FarmTab } from "./ui/tabs/farm";
import { WikiTab } from "./ui/tabs/wiki";
import { FeatsTab } from "./ui/tabs/feats";
import { TravelTab } from "./ui/tabs/travel";

const SaveKey = "emberfall_save";
const AutosaveSeconds = 30;
/** Gaps longer than this (sleep, a backgrounded tab) are treated as offline time with a summary. */
const OfflineThresholdSeconds = 10;

const content = GameContent.create();
const game = new EmberfallGame(content);

function readSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(SaveKey);
    return raw ? (JSON.parse(raw) as SaveData) : null;
  } catch {
    return null;
  }
}

function writeSave(): void {
  try {
    localStorage.setItem(SaveKey, JSON.stringify(game.toSave()));
  } catch (e) {
    console.warn("Couldn't save", e);
  }
}

const app = new App(game, {
  save() {
    writeSave();
    app.addLog("Game saved.", "sys");
  },
  exportSave() {
    const json = JSON.stringify(game.toSave(), null, 1);
    // Copy to the clipboard as well, since some hosts (sandboxed frames) block downloads.
    navigator.clipboard?.writeText(json).then(
      () => app.addLog("Save copied to the clipboard. A download was also started where allowed.", "sys"),
      () => {},
    );
    try {
      const blob = new Blob([json], { type: "application/json" });
      const a = el("a");
      a.href = URL.createObjectURL(blob);
      const d = new Date();
      a.download = `emberfall_save_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {
      /* downloads blocked */
    }
  },
  importSave() {
    const input = el("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const save = JSON.parse(await file.text()) as SaveData;
        if (typeof save !== "object" || save === null || !("version" in save)) throw new Error("not an Emberfall save");
        loadSave(save, true);
        writeSave();
        app.addLog(`Imported ${file.name}.`, "sys");
      } catch (e) {
        app.addLog(`Couldn't import that file: ${(e as Error).message}.`, "bad");
      }
    });
    input.click();
  },
  newGame() {
    game.newGame();
    writeSave();
  },
});

app.addTab(new CharacterTab(app), "Adventure");
app.addTab(new FeatsTab(app), "Adventure");
app.addTab(new CombatTab(app), "Adventure");
app.addTab(new SlayerTab(app), "Adventure");
app.addTab(new DungeonsTab(app), "Adventure");
app.addTab(new QuestsTab(app), "Adventure");
app.addTab(new TavernTab(app), "Adventure");
app.addTab(new SkillsTab(app), "Skills");
app.addTab(new FarmTab(app), "Skills");
app.addTab(new HouseTab(app), "Skills");
app.addTab(new SummoningTab(app), "Skills");
app.addTab(new WorkersTab(app), "Skills");
app.addTab(new TravelTab(app), "Town");
app.addTab(new MarketTab(app), "Town");
app.addTab(new BankTab(app), "Town");
app.addTab(new StorageTab(app), "Town");
app.addTab(new ChallengesTab(app), "Records");
app.addTab(new CollectionTab(app), "Records");
app.addTab(new WikiTab(app), "Records");

function loadSave(save: SaveData, imported: boolean): void {
  game.load(save);
  if (game.loadNotice) app.addLog(game.loadNotice, "sys");
  const at = savedAt(save);
  if (at > 0) {
    const away = (Date.now() - at) / 1000;
    const summary = game.applyOfflineProgress(away);
    if (summary) app.addLog(summary, "sys");
    if (game.lastAway && away > 60) showAwaySummary(game);
    else if (imported) app.addLog("Save loaded.", "sys");
  }
}

const existing = readSave();
if (existing) loadSave(existing, false);
else game.newGame();

document.getElementById("app")!.replaceChildren(app.root);
app.restoreTab();
if (!game.character.creationComplete) app.show("character");

// ---------------------------------------------------------------------------- loop

let last = performance.now();
let sinceSave = 0;

function step(): void {
  const now = performance.now();
  const dt = (now - last) / 1000;
  last = now;
  if (dt > OfflineThresholdSeconds) {
    const summary = game.applyOfflineProgress(dt);
    if (summary) app.addLog(summary, "sys");
    else game.tick(Math.min(dt, game.offlineCapSeconds));
  } else {
    game.tick(dt);
  }
  sinceSave += dt;
  if (sinceSave >= AutosaveSeconds) {
    sinceSave = 0;
    writeSave();
  }
}

// The simulation runs on a timer (it keeps going, throttled, in a background tab); the UI on animation frames.
setInterval(step, 100);
function render(): void {
  app.update();
  requestAnimationFrame(render);
}
requestAnimationFrame(render);

window.addEventListener("beforeunload", writeSave);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") writeSave();
});

// Handy for debugging from the browser console.
(window as unknown as { emberfall: EmberfallGame }).emberfall = game;
