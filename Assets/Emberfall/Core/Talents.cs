using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>Passive upgrades bought with skill points. They last until the player prestiges.</summary>
    public enum TalentId
    {
        SwiftHands = 0,
        Artisan = 1,
        Scholar = 2,
        Prospector = 3,
        Conservation = 4,
        Packrat = 5,
        Foreman = 6,
        Merchant = 7
    }

    public sealed class TalentDef
    {
        public TalentId Id;
        public string Name;
        /// <summary>What one rank does, e.g. "+4% gathering speed".</summary>
        public string PerRankText;
        public int MaxRank = 5;
        /// <summary>Bonus per rank as a fraction (0.04 = 4%).</summary>
        public double PerRank;
    }

    /// <summary>
    /// Talent definitions. Built by switch rather than stored in a static array of objects,
    /// which Unity 6.7's statics analyzer would flag in this engine-free assembly.
    /// </summary>
    public static class TalentInfo
    {
        public const int Count = 8;
        public const int MaxRank = 5;

        public static IEnumerable<TalentDef> All
        {
            get
            {
                for (int i = 0; i < Count; i++) yield return Get((TalentId)i);
            }
        }

        public static double PerRank(TalentId id)
        {
            switch (id)
            {
                case TalentId.SwiftHands: return 0.04;
                case TalentId.Artisan: return 0.04;
                case TalentId.Scholar: return 0.05;
                case TalentId.Prospector: return 0.02;
                case TalentId.Conservation: return 0.04;
                case TalentId.Packrat: return 0.20;
                case TalentId.Foreman: return 0.10;
                case TalentId.Merchant: return 0.05;
                default: return 0;
            }
        }

        public static TalentDef Get(TalentId id)
        {
            var def = new TalentDef { Id = id, MaxRank = MaxRank, PerRank = PerRank(id) };
            switch (id)
            {
                case TalentId.SwiftHands: def.Name = "Swift Hands"; def.PerRankText = "+4% gathering speed"; break;
                case TalentId.Artisan: def.Name = "Artisan"; def.PerRankText = "+4% production speed"; break;
                case TalentId.Scholar: def.Name = "Scholar"; def.PerRankText = "+5% skill XP"; break;
                case TalentId.Prospector: def.Name = "Prospector"; def.PerRankText = "+2% chance of double gathering yield"; break;
                case TalentId.Conservation: def.Name = "Conservation"; def.PerRankText = "+4% chance production uses no materials"; break;
                case TalentId.Packrat: def.Name = "Packrat"; def.PerRankText = "+20% storage container capacity"; break;
                case TalentId.Foreman: def.Name = "Foreman"; def.PerRankText = "+10% worker speed"; break;
                case TalentId.Merchant: def.Name = "Merchant"; def.PerRankText = "+5% sell prices and -5% worker wages"; break;
            }
            return def;
        }
    }

    public sealed class TalentSet
    {
        readonly int[] _ranks = new int[TalentInfo.Count];

        /// <summary>Unspent skill points.</summary>
        public int Points { get; private set; }

        public int Rank(TalentId id) => _ranks[(int)id];
        public double Value(TalentId id) => _ranks[(int)id] * TalentInfo.PerRank(id);
        public bool IsMaxed(TalentId id) => _ranks[(int)id] >= TalentInfo.MaxRank;

        /// <summary>The next rank costs its rank number in points: 1, 2, 3, 4, 5.</summary>
        public int NextCost(TalentId id) => IsMaxed(id) ? 0 : _ranks[(int)id] + 1;

        public bool CanBuy(TalentId id) => !IsMaxed(id) && Points >= NextCost(id);

        public bool Buy(TalentId id)
        {
            if (!CanBuy(id)) return false;
            Points -= NextCost(id);
            _ranks[(int)id]++;
            return true;
        }

        public void AddPoints(int amount)
        {
            if (amount > 0) Points += amount;
        }

        public void Reset(int startingPoints)
        {
            for (int i = 0; i < _ranks.Length; i++) _ranks[i] = 0;
            Points = Math.Max(0, startingPoints);
        }

        public void WriteTo(SaveData save)
        {
            save.skillPoints = Points;
            save.talentRanks = (int[])_ranks.Clone();
        }

        public void ReadFrom(SaveData save)
        {
            Reset(save.skillPoints);
            if (save.talentRanks == null) return;
            int n = Math.Min(save.talentRanks.Length, _ranks.Length);
            for (int i = 0; i < n; i++)
                _ranks[i] = Math.Max(0, Math.Min(TalentInfo.MaxRank, save.talentRanks[i]));
        }
    }
}
