import { Ability, AbilityCount, XpTable } from "./basics";
import type { SaveData } from "./save";

/**
 * The player's character: ability scores, character level and stat points.
 *
 * Creation uses D&D 5e-style point-buy across ten abilities: every score starts at 8, the player has only 6 points
 * (a deliberately humble start), and no score can go above 15. After confirming, each
 * character level grants a stat point that raises a score by 1 (up to MaxScore). Points are staged as "pending"
 * until the player confirms, so mistakes can be undone.
 */
export class CharacterSheet {
  static readonly CreationBaseScore = 8;
  static readonly CreationMaxScore = 15;
  static readonly CreationPointBudget = 6;
  /** The old 45-point budget, for migrating saves from before the ten-ability list. */
  static readonly LegacyMigrationPoints = 18;
  static readonly MaxScore = 30;
  static readonly PointsPerLevel = 1;
  /** Share of skill XP that also goes to character XP. */
  static readonly CharacterXpShare = 0.25;

  private readonly base = new Array<number>(AbilityCount).fill(8);
  private readonly pending = new Array<number>(AbilityCount).fill(0);

  name = "Adventurer";
  creationComplete = false;
  xp = 0;
  unspentPoints = 0;

  constructor() {
    this.resetToCreation();
  }

  get level(): number {
    return XpTable.levelForXp(this.xp);
  }

  resetToCreation(): void {
    this.base.fill(CharacterSheet.CreationBaseScore);
    this.pending.fill(0);
    this.creationComplete = false;
    this.unspentPoints = 0;
    this.xp = 0;
  }

  baseScore(a: Ability): number {
    return this.base[a];
  }

  pendingPoints(a: Ability): number {
    return this.pending[a];
  }

  displayScore(a: Ability): number {
    return this.base[a] + this.pending[a];
  }

  static pointBuyCost(score: number): number {
    switch (score) {
      case 8: return 0;
      case 9: return 1;
      case 10: return 2;
      case 11: return 3;
      case 12: return 4;
      case 13: return 5;
      case 14: return 7;
      case 15: return 9;
      default: return score < 8 ? 0 : 99;
    }
  }

  get creationPointsSpent(): number {
    return this.base.reduce((t, s) => t + CharacterSheet.pointBuyCost(s), 0);
  }

  get creationPointsRemaining(): number {
    return CharacterSheet.CreationPointBudget - this.creationPointsSpent;
  }

  get pendingTotal(): number {
    return this.pending.reduce((t, p) => t + p, 0);
  }

  /** Points the player can still spend right now. */
  get availablePoints(): number {
    return this.creationComplete ? this.unspentPoints - this.pendingTotal : this.creationPointsRemaining;
  }

  get hasPendingChanges(): boolean {
    return this.creationComplete ? this.pendingTotal > 0 : true;
  }

  canIncrease(a: Ability): boolean {
    const score = this.base[a];
    if (!this.creationComplete) {
      if (score >= CharacterSheet.CreationMaxScore) return false;
      const step = CharacterSheet.pointBuyCost(score + 1) - CharacterSheet.pointBuyCost(score);
      return step <= this.creationPointsRemaining;
    }
    return this.availablePoints > 0 && this.displayScore(a) < CharacterSheet.MaxScore;
  }

  canDecrease(a: Ability): boolean {
    return this.creationComplete ? this.pending[a] > 0 : this.base[a] > CharacterSheet.CreationBaseScore;
  }

  increase(a: Ability): boolean {
    if (!this.canIncrease(a)) return false;
    if (this.creationComplete) this.pending[a]++;
    else this.base[a]++;
    return true;
  }

  decrease(a: Ability): boolean {
    if (!this.canDecrease(a)) return false;
    if (this.creationComplete) this.pending[a]--;
    else this.base[a]--;
    return true;
  }

  /** Locks in creation, or spends the pending level-up points. */
  confirm(): boolean {
    if (!this.creationComplete) {
      this.creationComplete = true;
      return true;
    }
    const total = this.pendingTotal;
    if (total === 0) return false;
    for (let i = 0; i < AbilityCount; i++) {
      this.base[i] += this.pending[i];
      this.pending[i] = 0;
    }
    this.unspentPoints -= total;
    return true;
  }

  /** During creation resets every score to 8; afterwards clears pending points. */
  clearPending(): void {
    for (let i = 0; i < AbilityCount; i++) {
      if (this.creationComplete) this.pending[i] = 0;
      else this.base[i] = CharacterSheet.CreationBaseScore;
    }
  }

  /** Adds character XP and returns how many levels were gained. */
  addXp(amount: number): number {
    if (!(amount > 0)) return 0;
    const before = this.level;
    this.xp += amount;
    const gained = this.level - before;
    if (gained > 0) this.unspentPoints += gained * CharacterSheet.PointsPerLevel;
    return gained;
  }

  writeTo(save: SaveData): void {
    save.characterName = this.name;
    save.baseScores = [...this.base];
    save.creationComplete = this.creationComplete;
    save.characterXp = this.xp;
    save.unspentPoints = this.unspentPoints;
  }

  /**
   * Loads the sheet. Returns true if the save came from before the current ability list, in which case the
   * new abilities start at 8 and the extra creation points are handed out.
   */
  readFrom(save: SaveData): boolean {
    this.resetToCreation();
    if (save.characterName) this.name = save.characterName;
    const saved = save.baseScores ? Math.min(save.baseScores.length, AbilityCount) : 0;
    for (let i = 0; i < saved; i++) this.base[i] = Math.max(1, Math.min(CharacterSheet.MaxScore, save.baseScores![i]));
    this.creationComplete = !!save.creationComplete;
    this.xp = Math.max(0, save.characterXp || 0);
    this.unspentPoints = Math.max(0, save.unspentPoints || 0);

    const migrated = !!save.baseScores && saved < AbilityCount;
    if (migrated && this.creationComplete) {
      let withinPointBuy = true;
      for (let i = 0; i < AbilityCount; i++)
        if (this.base[i] < CharacterSheet.CreationBaseScore || this.base[i] > CharacterSheet.CreationMaxScore) withinPointBuy = false;
      if (withinPointBuy && this.creationPointsRemaining >= 0) this.creationComplete = false;
      else this.unspentPoints += CharacterSheet.LegacyMigrationPoints;
    }
    return migrated;
  }
}
