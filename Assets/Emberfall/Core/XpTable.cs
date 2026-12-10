using System;

namespace Emberfall.Core
{
    /// <summary>
    /// RuneScape-style experience curve. Level 2 needs 83 xp, level 99 needs 13,034,431 xp.
    /// </summary>
    public static class XpTable
    {
        public const int MaxLevel = 99;

        // _xpForLevel[level] = total xp required to reach that level. Index 0 is unused.
        static readonly double[] _xpForLevel = BuildTable();

        static double[] BuildTable()
        {
            var table = new double[MaxLevel + 2];
            double points = 0;
            table[1] = 0;
            for (int level = 1; level <= MaxLevel; level++)
            {
                points += Math.Floor(level + 300.0 * Math.Pow(2.0, level / 7.0));
                table[level + 1] = Math.Floor(points / 4.0);
            }
            return table;
        }

        public static double XpForLevel(int level)
        {
            if (level <= 1) return 0;
            if (level > MaxLevel) level = MaxLevel;
            return _xpForLevel[level];
        }

        public static int LevelForXp(double xp)
        {
            int level = 1;
            while (level < MaxLevel && xp >= _xpForLevel[level + 1]) level++;
            return level;
        }

        /// <summary>Progress (0..1) from the current level to the next one.</summary>
        public static float ProgressToNext(double xp)
        {
            int level = LevelForXp(xp);
            if (level >= MaxLevel) return 1f;
            double start = _xpForLevel[level];
            double end = _xpForLevel[level + 1];
            return (float)Math.Max(0, Math.Min(1, (xp - start) / (end - start)));
        }
    }
}
