// Damage-type chips for monster cards: role, what it hits with, and what it's vulnerable to, resists or is immune to.
import { Roles } from "../core/bestiary";
import type { MonsterDef } from "../core/combat";
import { DamageType, DamageTypeNames, affinityFor } from "../core/dnd";
import { el } from "./dom";

const chip = (cls: string, text: string, title = "") => {
  const c = el("span", "dmg-chip " + cls, text);
  if (title) c.title = title;
  return c;
};
const lower = (t: DamageType) => DamageTypeNames[t].toLowerCase();

/** One row of chips: Brute · hits slashing · ▲ fire · ▼ piercing · ✕ poison. */
export function affinityChips(m: MonsterDef): HTMLElement {
  const role = Roles[m.role];
  return el("div", "dmg-chips",
    chip("role", role.name, role.text),
    chip("atk t" + m.attackType, "hits " + lower(m.attackType), `Its attacks deal ${lower(m.attackType)} damage.`),
    ...m.vulnerable.map(t => chip("vuln t" + t, "▲ " + lower(t), `Vulnerable: takes 50% more ${lower(t)} damage.`)),
    ...m.resistant.map(t => chip("res t" + t, "▼ " + lower(t), `Resistant: takes half ${lower(t)} damage.`)),
    ...m.immune.map(t => chip("imm t" + t, "✕ " + lower(t), `Immune: takes no ${lower(t)} damage.`)));
}

/** "Your slashing: resisted (half damage)" for the type you're attacking with. */
export function matchupText(m: MonsterDef, t: DamageType): { text: string; cls: string } {
  const a = affinityFor(m, t);
  const name = lower(t);
  switch (a) {
    case "vulnerable": return { text: `Your ${name}: vulnerable (+50%)`, cls: "good" };
    case "resistant": return { text: `Your ${name}: resisted (half)`, cls: "warn" };
    case "immune": return { text: `Your ${name}: immune (no damage)`, cls: "bad" };
  }
  return { text: `Your ${name}: normal damage`, cls: "" };
}
