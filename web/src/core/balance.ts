// The balance pass, from the bot playthrough and rate tables (scripts/balance.ts, rates.ts, bosses.ts).
// Runs last inside addExpansion(), once every item, recipe and monster exists.
import { ItemType, SkillId } from "./basics";
import type { GameContent } from "./content";

/** Prayer level needed to bury or offer each kind of bone (auto-offering also needs it). */
export const BoneLevels: Record<string, number> = {
  bones: 1, big_bones: 10, heavy_bones: 25, giant_bones: 40, ancient_bones: 55, wyrm_bones: 70,
};

export function applyBalance(c: GameContent): void {
  c.resource("birds_nest", "Bird's nest", "Nst", 40, "Knocked out of a tree. Search it (click it in the bank) for seeds, and now and then a gem or a trinket.", ItemType.Material);

  // Gathering: a little more XP early on.
  for (const a of c.activities.all) {
    if (!a.isGathering || ![SkillId.Mining, SkillId.Woodcutting, SkillId.Fishing, SkillId.Hunter].includes(a.skill)) continue;
    a.xp = Math.round(a.xp * (a.level < 20 ? 1.3 : a.level < 40 ? 1.15 : 1));
  }

  // Agility was far slower than every other skill.
  for (const a of c.activities.forSkill(SkillId.Agility)) a.xp = Math.round(a.xp * 2.5);

  // Thieving out-earned everything late on.
  for (const a of c.activities.forSkill(SkillId.Thieving)) {
    if (!a.gold) continue;
    const f = a.level >= 50 ? 0.6 : a.level >= 30 ? 0.8 : 1;
    a.gold = [Math.round(a.gold[0] * f), Math.round(a.gold[1] * f)];
  }

  // Bones need Prayer levels.
  for (const [bone, level] of Object.entries(BoneLevels)) {
    const bury = c.activities.get("bury_" + bone);
    const offer = c.activities.get("offer_" + bone);
    if (bury) bury.level = level;
    if (offer) offer.level = Math.max(10, level);
  }

  // Made things are worth at least 15% more than what goes into them (two passes so chains settle).
  for (let pass = 0; pass < 3; pass++) {
    for (const a of c.activities.all) {
      if (a.isGathering || a.inputs.length === 0 || a.outputs.length !== 1) continue;
      const out = c.items.get(a.outputs[0].itemId);
      if (!out) continue;
      const cost = a.inputs.reduce((t, i) => t + (c.items.get(i.itemId)?.value ?? 0) * i.count, 0);
      const need = Math.ceil((cost * 1.15) / a.outputs[0].count);
      if (out.value < need) out.value = need;
    }
  }

  // Seeds cost about half of what an average harvest sells for.
  for (const s of c.seeds) {
    if (s.price <= 0) continue;
    const product = c.items.get(s.product);
    if (!product) continue;
    s.price = Math.max(1, Math.round(0.5 * ((s.yieldMin + s.yieldMax) / 2) * product.value));
  }

  // Combat: bosses are real fights, and monsters hit harder the higher they are.
  for (const m of c.monsters.all) {
    m.toHit += Math.floor(m.level / 20);
    m.damageBonus += Math.floor(m.level / 12);
    if (m.isBoss) {
      m.hitpoints = Math.round(m.hitpoints * 5);
      m.toHit += 1 + Math.floor(m.level / 25);
      if (m.level >= 40) m.diceCount += 1;
      m.damageBonus += Math.round(m.level / 14);
    }
  }
}
