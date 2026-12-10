using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// Adventure content: leather and cloth armour, boss uniques, monster special abilities, bosses and quests.
    /// </summary>
    public sealed partial class GameContent
    {
        // ------------------------------------------------------------------ armour sets

        sealed class ArmourSet
        {
            public string Key;          // id prefix
            public string Name;         // display prefix
            public int Tier;
            public int CraftLevel;
            public string Material;     // hide or linen
            public string Gem;          // robes from tier 2 also need a gem in the big pieces
        }

        sealed class ArmourPiece
        {
            public string Key;
            public string Name;
            public string Icon;
            public EquipSlot Slot;
            public int Count;
            public int LevelOffset;
            public int DefensePerTier;
            public int PowerPerTier;
            public bool NeedsGem;
        }

        static ArmourSet[] LeatherSets => new[]
        {
            new ArmourSet { Key = "rough_leather", Name = "Rough leather", Tier = 1, CraftLevel = 1, Material = "rough_hide" },
            new ArmourSet { Key = "wolfhide", Name = "Wolfhide", Tier = 2, CraftLevel = 12, Material = "wolf_pelt" },
            new ArmourSet { Key = "boarhide", Name = "Boarhide", Tier = 3, CraftLevel = 25, Material = "boar_hide" },
            new ArmourSet { Key = "trollhide", Name = "Trollhide", Tier = 4, CraftLevel = 40, Material = "troll_hide" },
            new ArmourSet { Key = "drakescale", Name = "Drakescale", Tier = 5, CraftLevel = 55, Material = "drake_scale" },
            new ArmourSet { Key = "wyrmscale", Name = "Wyrmscale", Tier = 6, CraftLevel = 70, Material = "wyrm_scale" },
        };

        static ArmourPiece[] LeatherPieces => new[]
        {
            new ArmourPiece { Key = "vambraces", Name = "vambraces", Icon = "Vb", Slot = EquipSlot.Hands, Count = 1, LevelOffset = 0, DefensePerTier = 1, PowerPerTier = 1 },
            new ArmourPiece { Key = "boots", Name = "boots", Icon = "Bt", Slot = EquipSlot.Feet, Count = 2, LevelOffset = 1, DefensePerTier = 1, PowerPerTier = 0 },
            new ArmourPiece { Key = "coif", Name = "coif", Icon = "Cf", Slot = EquipSlot.Head, Count = 2, LevelOffset = 3, DefensePerTier = 1, PowerPerTier = 1 },
            new ArmourPiece { Key = "chaps", Name = "chaps", Icon = "Ch", Slot = EquipSlot.Legs, Count = 4, LevelOffset = 5, DefensePerTier = 3, PowerPerTier = 0 },
            new ArmourPiece { Key = "jerkin", Name = "jerkin", Icon = "Jk", Slot = EquipSlot.Body, Count = 5, LevelOffset = 7, DefensePerTier = 4, PowerPerTier = 2 },
        };

        static ArmourSet[] RobeSets => new[]
        {
            new ArmourSet { Key = "linen", Name = "Linen", Tier = 1, CraftLevel = 1, Material = "linen" },
            new ArmourSet { Key = "lapis", Name = "Lapis", Tier = 2, CraftLevel = 12, Material = "linen", Gem = "lapis" },
            new ArmourSet { Key = "jade", Name = "Jade", Tier = 3, CraftLevel = 26, Material = "linen", Gem = "jade" },
            new ArmourSet { Key = "garnet", Name = "Garnet", Tier = 4, CraftLevel = 40, Material = "linen", Gem = "garnet" },
            new ArmourSet { Key = "opal", Name = "Opal", Tier = 5, CraftLevel = 55, Material = "linen", Gem = "opal" },
            new ArmourSet { Key = "sunstone", Name = "Sunstone", Tier = 6, CraftLevel = 70, Material = "linen", Gem = "sunstone" },
        };

        static ArmourPiece[] RobePieces => new[]
        {
            new ArmourPiece { Key = "gloves", Name = "gloves", Icon = "Gv", Slot = EquipSlot.Hands, Count = 1, LevelOffset = 0, DefensePerTier = 0, PowerPerTier = 1 },
            new ArmourPiece { Key = "slippers", Name = "slippers", Icon = "Sl", Slot = EquipSlot.Feet, Count = 2, LevelOffset = 1, DefensePerTier = 1, PowerPerTier = 0 },
            new ArmourPiece { Key = "hood", Name = "hood", Icon = "Hd", Slot = EquipSlot.Head, Count = 2, LevelOffset = 3, DefensePerTier = 1, PowerPerTier = 1, NeedsGem = true },
            new ArmourPiece { Key = "robe_skirt", Name = "robe skirt", Icon = "Rs", Slot = EquipSlot.Legs, Count = 4, LevelOffset = 5, DefensePerTier = 1, PowerPerTier = 1, NeedsGem = true },
            new ArmourPiece { Key = "robe_top", Name = "robe top", Icon = "Rb", Slot = EquipSlot.Body, Count = 5, LevelOffset = 7, DefensePerTier = 2, PowerPerTier = 2, NeedsGem = true },
        };

        void AddArmourSets()
        {
            // Materials: hides drop from beasts; flax is gathered with Woodcutting and spun into linen with Crafting.
            Resource("rough_hide", "Rough hide", "Hd1", 4, "A scrappy hide. Craft it into rough leather armour.", ItemType.Material, 1);
            Resource("wolf_pelt", "Wolf pelt", "Hd2", 12, "Thick grey fur. Ash wolves and goblin chiefs carry them.", ItemType.Material, 2);
            Resource("boar_hide", "Thornback hide", "Hd3", 30, "Spiny and tough. Dropped by thornback boars.", ItemType.Material, 3);
            Resource("troll_hide", "Troll hide", "Hd4", 70, "It still twitches now and then.", ItemType.Material, 4);
            Resource("drake_scale", "Drake scales", "Hd5", 160, "Heat-proof scales from magma drakes.", ItemType.Material, 5);
            Resource("wyrm_scale", "Wyrm scales", "Hd6", 500, "Scales from the Cinder Wyrm itself.", ItemType.Material, 6);
            Resource("flax", "Flax", "Flx", 2, "Pull it in the fields with Woodcutting. Spin it into linen.");
            Resource("linen", "Linen", "Lin", 6, "Cloth for robes.", ItemType.Material, 1);

            Activity("gather_flax", "Pull flax", SkillId.Woodcutting, 1, 2.6, 12, null, Amounts("flax", 1));
            Activity("spin_linen", "Spin linen", SkillId.Crafting, 1, 2.0, 8, Amounts("flax", 2), Amounts("linen", 1));

            foreach (var set in LeatherSets)
                foreach (var piece in LeatherPieces)
                    AddArmourPiece(set, piece, ArmourWeight.Medium);
            foreach (var set in RobeSets)
                foreach (var piece in RobePieces)
                    AddArmourPiece(set, piece, ArmourWeight.Light);
        }

        void AddArmourPiece(ArmourSet set, ArmourPiece piece, ArmourWeight weight)
        {
            bool robe = weight == ArmourWeight.Light;
            int t = set.Tier;
            var def = new ItemDef
            {
                Id = set.Key + "_" + piece.Key,
                Name = set.Name + " " + piece.Name,
                Icon = piece.Icon,
                Type = ItemType.Armour,
                Tier = t,
                Slot = piece.Slot,
                Weight = weight,
                Defense = piece.DefensePerTier * t,
                Attack = piece.PowerPerTier * t,
                Value = 8 * piece.Count * t * t,
                HasSkillRequirement = true,
                RequiredSkill = robe ? SkillId.Magic : SkillId.Archery,
                RequiredSkillLevel = CombatLevelForTier(t),
                RequiredDefenseLevel = CombatLevelForTier(t),
                Description = robe
                    ? "Light robes. Keep your full DEX bonus to AC and add spell power."
                    : "Medium leather armour. DEX bonus to AC is capped at +2; adds archery power."
            };
            if (robe) def.Style = CombatStyle.Magic;
            else def.Ranged = true;

            // D&D magic-item style bonuses on the better pieces.
            if (piece.Slot == EquipSlot.Body && t >= 3)
            {
                def.AbilityBonus = new int[AbilityInfo.Count];
                def.AbilityBonus[(int)(robe ? Ability.Intelligence : Ability.Dexterity)] = t - 2;
            }
            if (piece.Slot == EquipSlot.Head && t >= 4)
            {
                def.AbilityBonus = new int[AbilityInfo.Count];
                def.AbilityBonus[(int)(robe ? Ability.Wisdom : Ability.Perception)] = 1;
            }
            Items.Add(def);

            int count = robe ? piece.Count + (t - 1) : piece.Count;
            var inputs = robe && piece.NeedsGem && set.Gem != null
                ? Amounts(set.Material, count, set.Gem, 1)
                : Amounts(set.Material, count);
            Activity("craft_" + def.Id, (robe ? "Sew " : "Stitch ") + def.Name.ToLowerInvariant(), SkillId.Crafting,
                set.CraftLevel + piece.LevelOffset, 3.0, count * (8 + 10 * t), inputs, Amounts(def.Id, 1));
        }

        // ------------------------------------------------------------------ boss uniques

        void AddBossUniques()
        {
            var cleaver = new ItemDef
            {
                Id = "grimtooth_cleaver", Name = "Grimtooth's cleaver", Icon = "Clv", Type = ItemType.Weapon, Tier = 3, Value = 600,
                Slot = EquipSlot.MainHand, Attack = 16, Style = CombatStyle.Melee, DiceCount = 1, DiceSides = 12, AttackSeconds = 2.8,
                HasSkillRequirement = true, RequiredSkill = SkillId.Attack, RequiredSkillLevel = 15,
                AbilityBonus = Bonus(Ability.Strength, 1),
                Description = "Boss unique. A notched goblin cleaver: 1d12, slow but heavy."
            };
            Items.Add(cleaver);

            Items.Add(new ItemDef
            {
                Id = "thornweave_longbow", Name = "Thornweave longbow", Icon = "LBw", Type = ItemType.Weapon, Tier = 4, Value = 2000,
                Slot = EquipSlot.MainHand, TwoHanded = true, Ranged = true, Attack = 26, Style = CombatStyle.Ranged,
                DiceCount = 2, DiceSides = 6, AttackSeconds = 2.2,
                HasSkillRequirement = true, RequiredSkill = SkillId.Archery, RequiredSkillLevel = 30,
                AbilityBonus = Bonus(Ability.Dexterity, 1, Ability.Agility, 1),
                Description = "Boss unique. Living wood that still flowers. Needs arrows."
            });
            Items.Add(new ItemDef
            {
                Id = "bramble_cloak", Name = "Bramble cloak", Icon = "Brm", Type = ItemType.Armour, Tier = 4, Value = 1500,
                Slot = EquipSlot.Cape, Defense = 4, AbilityBonus = Bonus(Ability.Agility, 1, Ability.Constitution, 1),
                RequiredCharacterLevel = 15, Description = "Boss unique. Thorns that only prick your enemies."
            });
            Items.Add(new ItemDef
            {
                Id = "gloamwood_staff", Name = "Gloamwood staff", Icon = "GSt", Type = ItemType.Weapon, Tier = 5, Value = 5000,
                Slot = EquipSlot.MainHand, TwoHanded = true, Attack = 24, Style = CombatStyle.Magic, AttackSeconds = 2.8,
                HasSkillRequirement = true, RequiredSkill = SkillId.Magic, RequiredSkillLevel = 45,
                AbilityBonus = Bonus(Ability.Intelligence, 2, Ability.Wisdom, 1),
                Description = "Boss unique. The hag's own staff. Casts a little faster than most."
            });
            Items.Add(new ItemDef
            {
                Id = "hag_eye_amulet", Name = "Hag-eye amulet", Icon = "Eye", Type = ItemType.Armour, Tier = 5, Value = 4000,
                Slot = EquipSlot.Neck, Defense = 3, AbilityBonus = Bonus(Ability.Perception, 2),
                RequiredCharacterLevel = 20, Description = "Boss unique. It blinks when nobody is looking."
            });
            Items.Add(new ItemDef
            {
                Id = "wyrmfang", Name = "Wyrmfang", Icon = "WFg", Type = ItemType.Weapon, Tier = 7, Value = 40000,
                Slot = EquipSlot.MainHand, Attack = 48, Style = CombatStyle.Melee, DiceCount = 3, DiceSides = 8,
                HasSkillRequirement = true, RequiredSkill = SkillId.Attack, RequiredSkillLevel = 75,
                AbilityBonus = Bonus(Ability.Strength, 3),
                Description = "Boss unique. A blade ground from the Cinder Wyrm's tooth: 3d8."
            });
            Items.Add(new ItemDef
            {
                Id = "wyrmheart_amulet", Name = "Wyrmheart amulet", Icon = "WHt", Type = ItemType.Armour, Tier = 7, Value = 40000,
                Slot = EquipSlot.Neck, Defense = 8, AbilityBonus = Bonus(Ability.Constitution, 2, Ability.Endurance, 2),
                RequiredCharacterLevel = 40, Description = "Boss unique. Still beating, faintly."
            });
        }

        static int[] Bonus(Ability a, int aValue, Ability b = Ability.Strength, int bValue = 0)
        {
            var bonus = new int[AbilityInfo.Count];
            bonus[(int)a] += aValue;
            bonus[(int)b] += bValue;
            return bonus;
        }

        // ------------------------------------------------------------------ monster abilities and bosses

        static MonsterAbility Poison(string name, double chance, int dc, int count, int sides, double seconds) => new MonsterAbility
        { Kind = MonsterAbilityKind.Poison, Name = name, Chance = chance, DC = dc, Save = Ability.Constitution, DiceCount = count, DiceSides = sides, Seconds = seconds };

        static MonsterAbility Regenerate(string name, double perSecond, CombatStyle stoppedBy, double stopSeconds) => new MonsterAbility
        { Kind = MonsterAbilityKind.Regenerate, Name = name, Value = perSecond, StopStyle = stoppedBy, Seconds = stopSeconds };

        static MonsterAbility Enrage(string name, double belowShare) => new MonsterAbility
        { Kind = MonsterAbilityKind.Enrage, Name = name, Value = belowShare };

        static MonsterAbility Breath(string name, double every, int dc, Ability save, int count, int sides) => new MonsterAbility
        { Kind = MonsterAbilityKind.Breath, Name = name, Seconds = every, DC = dc, Save = save, DiceCount = count, DiceSides = sides };

        static MonsterAbility Stun(string name, double chance, int dc, Ability save, double seconds) => new MonsterAbility
        { Kind = MonsterAbilityKind.Stun, Name = name, Chance = chance, DC = dc, Save = save, Seconds = seconds };

        static MonsterAbility Drain(string name, double share) => new MonsterAbility
        { Kind = MonsterAbilityKind.Drain, Name = name, Value = share };

        static MonsterAbility Multiattack(string name, int attacks) => new MonsterAbility
        { Kind = MonsterAbilityKind.Multiattack, Name = name, Value = attacks };

        void AddMonsterAbilities()
        {
            Give("field_rat", null, Drop("rough_hide", 1, 1, 0.3));
            Give("goblin_skulker", null, Drop("rough_hide", 1, 1, 0.2), Drop("flax", 2, 5, 0.25));
            Give("ash_wolf", Stun("Trip", 0.2, 11, Ability.Dexterity, 1.5), Drop("wolf_pelt", 1, 2, 0.35));
            Give("bandit_cutthroat", Poison("Poisoned blade", 0.3, 12, 1, 4, 8), Drop("wolf_pelt", 1, 2, 0.2), Drop("linen", 2, 4, 0.2));
            Give("thornback_boar", Enrage("Gore", 0.3), Drop("boar_hide", 1, 2, 0.4));
            Give("ember_sprite", Breath("Flare", 10, 13, Ability.Dexterity, 2, 6));
            Give("bog_troll", Regenerate("Troll blood", 2, CombatStyle.Magic, 6), Drop("troll_hide", 1, 2, 0.35));
            Give("duskmire_witch", Stun("Hex", 0.25, 15, Ability.Wisdom, 2), Drop("linen", 3, 6, 0.25));
            Give("ironhide_golem", Enrage("Overheat", 0.3));
            Give("magma_drake", Breath("Lava spit", 12, 16, Ability.Dexterity, 4, 8), Drop("drake_scale", 1, 2, 0.35));
            Give("ashen_revenant", Drain("Soul burn", 0.5));
        }

        void Give(string monsterId, MonsterAbility ability, params DropDef[] drops)
        {
            var m = Monsters.Get(monsterId);
            if (m == null) return;
            if (ability != null) m.Abilities.Add(ability);
            m.Drops.AddRange(drops);
        }

        void AddBosses()
        {
            const CombatStyle none = CombatStyle.None, melee = CombatStyle.Melee, ranged = CombatStyle.Ranged, magic = CombatStyle.Magic;

            var grimtooth = Monster("Ashfield Outskirts", "grimtooth", "Grimtooth, Goblin Chief", 14, 140, 13, 4, 1, 6, 1, 2.4, 2,
                magic, none, 40, 90, "BOSS. The goblins' chief, twice their size and twice as mean.",
                Drop("grimtooth_cleaver", 1, 1, 0.12), Drop("wolf_pelt", 2, 4, 1.0), Drop("iron_ingot", 2, 4, 0.5),
                Drop("uncut_lapis", 1, 1, 0.25));
            grimtooth.Abilities.Add(Multiattack("Frenzied chops", 2));
            grimtooth.Abilities.Add(Enrage("Blood rage", 0.3));
            MakeBoss(grimtooth, "goblin_trouble", 20);

            var thornmother = Monster("Cinderwood", "thornmother", "The Thornmother", 34, 380, 15, 7, 2, 6, 2, 2.6, 4,
                magic, ranged, 120, 260, "BOSS. The heart of the Cinderwood brambles. Fire stops her healing.",
                Drop("thornweave_longbow", 1, 1, 0.12), Drop("bramble_cloak", 1, 1, 0.1), Drop("boar_hide", 3, 6, 1.0),
                Drop("cedar_logs", 10, 20, 0.5), Drop("uncut_jade", 1, 1, 0.25));
            thornmother.Abilities.Add(Regenerate("Rootmend", 3, CombatStyle.Magic, 5));
            thornmother.Abilities.Add(Poison("Barbed thorns", 0.4, 13, 1, 6, 8));
            MakeBoss(thornmother, "embers_in_the_wood", 25);

            var gloam = Monster("Duskmire", "old_mother_gloam", "Old Mother Gloam", 58, 650, 16, 10, 3, 6, 4, 2.6, 7,
                melee, magic, 300, 600, "BOSS. The hag who rules the mire. Wards against spells; steel bites deep.",
                Drop("gloamwood_staff", 1, 1, 0.12), Drop("hag_eye_amulet", 1, 1, 0.1), Drop("troll_hide", 3, 6, 1.0),
                Drop("uncut_opal", 1, 1, 0.2));
            gloam.Abilities.Add(Stun("Hex", 0.3, 16, Ability.Wisdom, 2));
            gloam.Abilities.Add(Drain("Siphon", 0.5));
            gloam.Abilities.Add(Breath("Bog gas", 14, 16, Ability.Constitution, 6, 6));
            MakeBoss(gloam, "mire_lights", 30);

            var wyrm = Monsters.Get("cinder_wyrm");
            wyrm.Description = "BOSS. The ancient dragon beneath Emberfall.";
            wyrm.Abilities.Add(Breath("Fire breath", 12, 19, Ability.Dexterity, 10, 8));
            wyrm.Abilities.Add(Enrage("Wrath of the deep", 0.25));
            wyrm.Drops.Add(Drop("wyrmfang", 1, 1, 0.08));
            wyrm.Drops.Add(Drop("wyrmheart_amulet", 1, 1, 0.08));
            wyrm.Drops.Add(Drop("wyrm_scale", 3, 6, 1.0));
            MakeBoss(wyrm, "into_the_vents", 30);
        }

        static void MakeBoss(MonsterDef m, string questId, double respawn)
        {
            m.IsBoss = true;
            m.UnlockedByQuest = questId;
            m.RespawnSeconds = respawn;
        }

        // ------------------------------------------------------------------ quests

        static QuestObjective Kill(string monster, int amount) => new QuestObjective { Kind = QuestObjectiveKind.Kill, Target = monster, Amount = amount };
        static QuestObjective Deliver(string item, int amount) => new QuestObjective { Kind = QuestObjectiveKind.Deliver, Target = item, Amount = amount };
        static QuestObjective Reach(SkillId skill, int level) => new QuestObjective { Kind = QuestObjectiveKind.ReachLevel, Skill = skill, Amount = level };

        QuestDef Quest(string id, string name, string area, string giver, string description, string[] requires,
                       QuestObjective[] objectives, int gold, double combatXp, int skillPoints, int questPoints)
        {
            var q = new QuestDef
            {
                Id = id, Name = name, Area = area, Giver = giver, Description = description,
                RewardGold = gold, RewardCombatXp = combatXp, RewardSkillPoints = skillPoints, QuestPoints = questPoints
            };
            if (requires != null) q.Requires.AddRange(requires);
            q.Objectives.AddRange(objectives);
            return Quests.Add(q);
        }

        static string[] After(params string[] ids) => ids;
        static QuestObjective[] Do(params QuestObjective[] o) => o;

        void AddQuests()
        {
            const string ash = "Ashfield Outskirts", wood = "Cinderwood", mire = "Duskmire", vents = "Emberdeep Vents";

            var q = Quest("rats_in_the_grain", "Rats in the Grain", ash, "Captain Hale",
                "The grain stores are crawling with rats. Clear some out and the watch will pay.",
                null, Do(Kill("field_rat", 10)), 60, 400, 0, 1);
            q.RewardItems.Add(new ItemAmount("cooked_perch", 5));

            q = Quest("arming_the_watch", "Arming the Watch", ash, "Smith Brenna",
                "The watch needs bronze and firewood before the goblins get bolder.",
                null, Do(Deliver("bronze_ingot", 5), Deliver("birch_logs", 10)), 80, 0, 0, 1);
            q.RewardXp.Add(new KeyValuePair<SkillId, double>(SkillId.Smithing, 300));
            q.RewardXp.Add(new KeyValuePair<SkillId, double>(SkillId.Mining, 200));
            q.RewardItems.Add(new ItemAmount("bronze_sword", 1));

            q = Quest("threads_and_thimbles", "Threads and Thimbles", ash, "Weaver Ilsa",
                "Ilsa will teach you to sew robes and stitch leather, if you bring her some linen. (Pull flax with Woodcutting, spin it with Crafting.)",
                null, Do(Deliver("linen", 6)), 50, 0, 0, 1);
            q.RewardXp.Add(new KeyValuePair<SkillId, double>(SkillId.Crafting, 400));
            q.RewardItems.Add(new ItemAmount("linen_gloves", 1));
            q.RewardItems.Add(new ItemAmount("rough_leather_vambraces", 1));

            q = Quest("a_fishers_favour", "A Fisher's Favour", ash, "Old Pell",
                "Pell's hands shake too much to fish these days. Bring him a proper meal.",
                null, Do(Reach(SkillId.Fishing, 20), Deliver("cooked_perch", 15)), 200, 0, 0, 1);
            q.RewardXp.Add(new KeyValuePair<SkillId, double>(SkillId.Fishing, 2000));
            q.RewardXp.Add(new KeyValuePair<SkillId, double>(SkillId.Cooking, 1000));

            q = Quest("goblin_trouble", "Goblin Trouble", ash, "Captain Hale",
                "Goblins and wolves have been raiding the farms. Thin them out and find out who leads them.",
                After("rats_in_the_grain"), Do(Kill("goblin_skulker", 15), Kill("ash_wolf", 5)), 150, 1500, 1, 2);
            q.Unlocks = "Boss: Grimtooth, Goblin Chief";

            Quest("grimtooths_end", "Grimtooth's End", ash, "Captain Hale",
                "Grimtooth leads the raids. End him.",
                After("goblin_trouble"), Do(Kill("grimtooth", 1)), 400, 3000, 1, 3)
                .RewardXp.Add(new KeyValuePair<SkillId, double>(SkillId.Defense, 1000));

            q = Quest("deep_veins", "Deep Veins", ash, "Foreman Dagny",
                "The old gold seam is open again. Prove you can work it.",
                null, Do(Reach(SkillId.Mining, 30), Deliver("gold_ingot", 5)), 500, 0, 1, 2);
            q.RewardXp.Add(new KeyValuePair<SkillId, double>(SkillId.Mining, 8000));
            q.RewardItems.Add(new ItemAmount("uncut_jade", 2));

            q = Quest("bandit_bounty", "Bandit Bounty", wood, "Ranger Coll",
                "Cutthroats are ambushing travellers on the Cinderwood road.",
                After("goblin_trouble"), Do(Kill("bandit_cutthroat", 20)), 400, 4000, 0, 2);
            q.RewardItems.Add(new ItemAmount("iron_arrows", 100));

            q = Quest("embers_in_the_wood", "Embers in the Wood", wood, "Ranger Coll",
                "Something is waking deep in the brambles. The sprites and boars are only the start.",
                After("bandit_bounty"), Do(Kill("ember_sprite", 15), Kill("thornback_boar", 10)), 600, 6000, 1, 2);
            q.Unlocks = "Boss: The Thornmother";

            Quest("the_thornmother", "The Thornmother", wood, "Ranger Coll",
                "Burn out the heart of the brambles. She heals fast, so bring fire.",
                After("embers_in_the_wood"), Do(Kill("thornmother", 1)), 1200, 12000, 1, 3)
                .RewardXp.Add(new KeyValuePair<SkillId, double>(SkillId.Woodcutting, 5000));

            q = Quest("mire_lights", "Lights in the Mire", mire, "Sister Maren",
                "Lights dance over the Duskmire at night. Maren needs the trolls and witches dealt with, and food for the refugees.",
                After("the_thornmother"), Do(Kill("bog_troll", 15), Kill("duskmire_witch", 10), Deliver("cooked_pike", 20)), 2000, 25000, 1, 2);
            q.Unlocks = "Boss: Old Mother Gloam";

            Quest("old_mother_gloam", "Old Mother Gloam", mire, "Sister Maren",
                "The hag behind it all. Her wards turn spells, so steel works best.",
                After("mire_lights"), Do(Kill("old_mother_gloam", 1)), 4000, 40000, 2, 3)
                .RewardXp.Add(new KeyValuePair<SkillId, double>(SkillId.Defense, 15000));

            q = Quest("into_the_vents", "Into the Vents", vents, "Archivist Orren",
                "The old records speak of a wyrm beneath Emberfall. Reach it, and bring starmetal for the wards.",
                After("old_mother_gloam"),
                Do(Kill("magma_drake", 20), Kill("ashen_revenant", 15), Deliver("starmetal_ingot", 10), Reach(SkillId.Defense, 60)),
                8000, 80000, 2, 3);
            q.Unlocks = "Boss: The Cinder Wyrm";

            Quest("wyrmslayer", "Wyrmslayer", vents, "Archivist Orren",
                "Slay the Cinder Wyrm and end the burning.",
                After("into_the_vents"), Do(Kill("cinder_wyrm", 1)), 25000, 200000, 3, 5);
        }
    }
}
