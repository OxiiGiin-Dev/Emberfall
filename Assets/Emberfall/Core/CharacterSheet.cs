using System;

namespace Emberfall.Core
{
    /// <summary>
    /// The player's character: ability scores, character level and stat points.
    ///
    /// Creation uses D&amp;D 5e-style point-buy across ten abilities: every score starts at 8,
    /// the player has 45 points (the 5e budget of 27 scaled from six abilities to ten),
    /// and no score can go above 15. After confirming, each character level grants
    /// stat points that raise a score by 1 each (up to MaxScore). Points are staged as
    /// "pending" until the player confirms, so mistakes can be undone.
    /// </summary>
    public sealed class CharacterSheet
    {
        public const int CreationBaseScore = 8;
        public const int CreationMaxScore = 15;
        public const int CreationPointBudget = 45;
        public const int MaxScore = 30;
        public const int PointsPerLevel = 1;

        /// <summary>Share of skill XP that also goes to character XP.</summary>
        public const double CharacterXpShare = 0.25;

        readonly int[] _base = new int[AbilityInfo.Count];
        readonly int[] _pending = new int[AbilityInfo.Count];

        public string Name = "Adventurer";
        public bool CreationComplete { get; private set; }
        public double Xp { get; private set; }
        public int UnspentPoints { get; private set; }

        public int Level => XpTable.LevelForXp(Xp);

        public CharacterSheet()
        {
            ResetToCreation();
        }

        public void ResetToCreation()
        {
            for (int i = 0; i < AbilityInfo.Count; i++)
            {
                _base[i] = CreationBaseScore;
                _pending[i] = 0;
            }
            CreationComplete = false;
            UnspentPoints = 0;
            Xp = 0;
        }

        public int BaseScore(Ability a) => _base[(int)a];
        public int PendingPoints(Ability a) => _pending[(int)a];
        public int DisplayScore(Ability a) => _base[(int)a] + _pending[(int)a];

        public static int PointBuyCost(int score)
        {
            switch (score)
            {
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

        public int CreationPointsSpent
        {
            get
            {
                int total = 0;
                for (int i = 0; i < AbilityInfo.Count; i++) total += PointBuyCost(_base[i]);
                return total;
            }
        }

        public int CreationPointsRemaining => CreationPointBudget - CreationPointsSpent;

        public int PendingTotal
        {
            get
            {
                int total = 0;
                for (int i = 0; i < AbilityInfo.Count; i++) total += _pending[i];
                return total;
            }
        }

        /// <summary>Points the player can still spend right now.</summary>
        public int AvailablePoints => CreationComplete ? UnspentPoints - PendingTotal : CreationPointsRemaining;

        public bool HasPendingChanges => CreationComplete ? PendingTotal > 0 : true;

        public bool CanIncrease(Ability a)
        {
            int score = _base[(int)a];
            if (!CreationComplete)
            {
                if (score >= CreationMaxScore) return false;
                int step = PointBuyCost(score + 1) - PointBuyCost(score);
                return step <= CreationPointsRemaining;
            }
            return AvailablePoints > 0 && DisplayScore(a) < MaxScore;
        }

        public bool CanDecrease(Ability a)
        {
            return CreationComplete ? _pending[(int)a] > 0 : _base[(int)a] > CreationBaseScore;
        }

        public bool Increase(Ability a)
        {
            if (!CanIncrease(a)) return false;
            if (CreationComplete) _pending[(int)a]++;
            else _base[(int)a]++;
            return true;
        }

        public bool Decrease(Ability a)
        {
            if (!CanDecrease(a)) return false;
            if (CreationComplete) _pending[(int)a]--;
            else _base[(int)a]--;
            return true;
        }

        /// <summary>Locks in creation, or spends the pending level-up points.</summary>
        public bool Confirm()
        {
            if (!CreationComplete)
            {
                CreationComplete = true;
                return true;
            }
            int total = PendingTotal;
            if (total == 0) return false;
            for (int i = 0; i < AbilityInfo.Count; i++)
            {
                _base[i] += _pending[i];
                _pending[i] = 0;
            }
            UnspentPoints -= total;
            return true;
        }

        /// <summary>During creation resets every score to 8; afterwards clears pending points.</summary>
        public void ClearPending()
        {
            for (int i = 0; i < AbilityInfo.Count; i++)
            {
                if (CreationComplete) _pending[i] = 0;
                else _base[i] = CreationBaseScore;
            }
        }

        /// <summary>Adds character XP and returns how many levels were gained.</summary>
        public int AddXp(double amount)
        {
            if (amount <= 0) return 0;
            int before = Level;
            Xp += amount;
            int gained = Level - before;
            if (gained > 0) UnspentPoints += gained * PointsPerLevel;
            return gained;
        }

        public void WriteTo(SaveData save)
        {
            save.characterName = Name;
            save.baseScores = (int[])_base.Clone();
            save.creationComplete = CreationComplete;
            save.characterXp = Xp;
            save.unspentPoints = UnspentPoints;
        }

        /// <summary>
        /// Loads the sheet. Returns true if the save came from before the current ability list,
        /// in which case the new abilities start at 8 and the extra creation points are handed out.
        /// </summary>
        public bool ReadFrom(SaveData save)
        {
            ResetToCreation();
            if (!string.IsNullOrEmpty(save.characterName)) Name = save.characterName;
            int saved = save.baseScores != null ? Math.Min(save.baseScores.Length, AbilityInfo.Count) : 0;
            for (int i = 0; i < saved; i++)
                _base[i] = Math.Max(1, Math.Min(MaxScore, save.baseScores[i]));
            CreationComplete = save.creationComplete;
            Xp = Math.Max(0, save.characterXp);
            UnspentPoints = Math.Max(0, save.unspentPoints);

            bool migrated = save.baseScores != null && saved < AbilityInfo.Count;
            if (migrated && CreationComplete)
            {
                bool withinPointBuy = true;
                for (int i = 0; i < AbilityInfo.Count; i++)
                    if (_base[i] < CreationBaseScore || _base[i] > CreationMaxScore) withinPointBuy = false;
                if (withinPointBuy && CreationPointsRemaining >= 0)
                {
                    // Reopen point-buy so the player can spend the larger budget on the new abilities.
                    CreationComplete = false;
                }
                else
                {
                    // Scores already went past point-buy limits: give the budget difference as level-up points.
                    UnspentPoints += CreationPointBudget - 27;
                }
            }
            return migrated;
        }
    }
}
