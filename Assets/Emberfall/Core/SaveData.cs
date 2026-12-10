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
        /// <summary>2: gold, skill points, talents, prestige, containers, workers.</summary>
        public const int CurrentVersion = 2;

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

        public double gold;
        public int prestigeLevel;
        public int skillPoints;
        public int[] talentRanks;
        public List<ContainerSave> containers = new List<ContainerSave>();
        public List<WorkerSave> workers = new List<WorkerSave>();
    }

    [Serializable]
    public class ContainerSave
    {
        public int skill;
        public int tier;
        public List<ItemStack> items = new List<ItemStack>();
    }

    [Serializable]
    public class WorkerSave
    {
        public int skill;
        public bool hired;
        public int toolTier = 1;
        public string activityId;
        public double progress;
        public bool paused;
    }
}
