using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// Plain serializable snapshot of the game. Field names are lowerCamel so Unity's
    /// JsonUtility (public fields only, no dictionaries) can round-trip it.
    /// </summary>
    [Serializable]
    public class SaveData
    {
        public const int CurrentVersion = 1;

        public int version = CurrentVersion;
        public long savedUtcTicks;

        public string characterName;
        public int[] baseScores;
        public bool creationComplete;
        public double characterXp;
        public int unspentPoints;

        public double[] skillXp;

        public ItemStack[] backpack;
        public List<ItemStack> bank = new List<ItemStack>();
        public string[] equipment;

        public bool bankLink = true;
        public string activityId;
        public double activityProgress;
    }
}
