import { SkillInfo } from "../core/basics";
import { formatDuration } from "../core/game";
import type { EmberfallGame } from "../core/game";
import { Pets } from "../core/pets";
import { button, el, fmt } from "./dom";

/** The welcome-back screen: what happened while you were away. */
export function showAwaySummary(game: EmberfallGame): void {
  const a = game.lastAway;
  if (!a) return;
  const overlay = el("div", "modal-overlay");
  const close = () => overlay.remove();
  const rows: HTMLElement[] = [];
  const section = (title: string, lines: string[]) => {
    if (lines.length) rows.push(el("div", "section-title", title), el("ul", "wiki-list", ...lines.map(l => el("li", null, l))));
  };
  section("Experience", a.xp.slice(0, 10).map(x => `${SkillInfo.name(x.skill)}: +${fmt(x.xp)} XP${x.levels > 0 ? ` (+${x.levels} level${x.levels > 1 ? "s" : ""}, now ${game.skills.level(x.skill)})` : ""}`));
  section("Gained", a.items.slice(0, 12).map(i => `${fmt(i.n)} x ${game.def(i.id)?.name ?? i.id}`).concat(a.items.length > 12 ? [`and ${a.items.length - 12} more kinds of item`] : []));
  section("Fights", a.kills.slice(0, 8).map(k => `${game.content.monsters.get(k.id)?.name ?? k.id}: ${fmt(k.n)} defeated`));
  const extra: string[] = [];
  if (a.gold > 0) extra.push(`+${fmt(a.gold)} gold`);
  if (a.gold < 0) extra.push(`${fmt(-a.gold)} gold spent (wages, seeds)`);
  if (a.slayerTasks > 0) extra.push(`${a.slayerTasks} slayer task${a.slayerTasks > 1 ? "s" : ""} finished`);
  if (a.dungeonClears > 0) extra.push(`${a.dungeonClears} dungeon clear${a.dungeonClears > 1 ? "s" : ""}`);
  for (const id of a.pets) extra.push(`New pet: ${Pets.find(p => p.id === id)?.name ?? id}!`);
  if (a.defeats > 0) extra.push(`Beaten ${a.defeats} time${a.defeats > 1 ? "s" : ""}: ${fmt(a.lootLost)} gold of loot (and half the items in your bag) left behind`);
  if (a.lootBanks > 0) extra.push(`Loot sent home ${a.lootBanks} time${a.lootBanks > 1 ? "s" : ""}`);
  if (a.bagAtRisk.items > 0 || a.bagAtRisk.gold > 0) extra.push(`Still in your loot bag (at risk): ${fmt(a.bagAtRisk.items)} items, ${fmt(a.bagAtRisk.gold)} gold`);
  if (a.summons > 0) extra.push(`${a.summons} familiar${a.summons > 1 ? "s" : ""} summoned from your pouches`);
  if (a.encounters > 0) extra.push(`${a.encounters} road encounter${a.encounters > 1 ? "s" : ""}`);
  if (a.reputation >= 1) extra.push(`+${fmt(Math.floor(a.reputation))} reputation`);
  if (a.inspiration > 0) extra.push(`+${a.inspiration} inspiration`);
  section("Also", extra);
  if (rows.length === 0) rows.push(el("div", "muted", "Nothing much happened. Start an activity, a fight or a worker before you go, and the time away counts."));
  overlay.append(el("div", "panel modal",
    el("div", "panel-title", `Welcome back! You were away ${formatDuration(a.seconds)}`),
    a.capped ? el("div", "muted", `That's your offline limit (${formatDuration(game.offlineCapSeconds)}). Endurance and some feats raise it.`) : null,
    ...rows,
    el("div", "button-row", button("Continue", close, "btn-primary"))));
  overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
  document.body.appendChild(overlay);
}
