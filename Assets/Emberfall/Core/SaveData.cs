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
        /// <summary>
        /// 2: gold, skill points, talents, prestige, containers, workers.
        /// 3: ten abilities, worn stacks (ammo), toolbelt.
        /// 4: combat (hit points, mana, target, spell, auto-eat, kill counts).
        /// 5: passive tree replaces talents, active skills, quests.
        /// 6: Melee becomes Attack + Strength, new Vitality skill, training stances.
        /// </summary>
        public const int CurrentVersion = 6;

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
        /// <summary>Version 1-2 worn items (ids only). Read for migration, no longer written.</summary>
        public string[] equipment;
        public ItemStack[] worn;
        public string[] toolbelt;

        public bool bankLink = true;
        public string activityId;
        public double activityProgress;

        public double gold;
        public int prestigeLevel;
        public int skillPoints;
        /// <summary>Version 2-4 talent ranks. Read once to refund their points into the passive tree.</summary>
        public int[] talentRanks;
        public List<string> passiveNodes = new List<string>();
        /// <summary>Active skills set to manual use (the rest fire automatically).</summary>
        public List<string> manualSkills = new List<string>();
        public List<QuestSave> quests = new List<QuestSave>();
        /// <summary>Training stance index per style (see TrainingStances).</summary>
        public int meleeStance;
        public int rangedStance;
        public int magicStance;
        public List<ContainerSave> containers = new List<ContainerSave>();
        public List<WorkerSave> workers = new List<WorkerSave>();

        public int playerHp;
        public double mana;
        public string combatMonsterId;
        public string selectedSpellId;
        public double autoEatThreshold = 0.5;
        public List<KillCount> kills = new List<KillCount>();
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
