using Emberfall.Core;
using NUnit.Framework;

namespace Emberfall.Tests
{
    public class CoreTests
    {
        static EmberfallGame NewGame()
        {
            var game = new EmberfallGame(GameContent.Create(), 12345);
            game.NewGame();
            game.ConfirmAbilities();
            return game;
        }

        [Test]
        public void XpCurve_MatchesClassicCurve()
        {
            Assert.AreEqual(83, XpTable.XpForLevel(2));
            Assert.AreEqual(1154, XpTable.XpForLevel(10));
            Assert.AreEqual(13034431, XpTable.XpForLevel(99));
            Assert.AreEqual(1, XpTable.LevelForXp(82));
            Assert.AreEqual(2, XpTable.LevelForXp(83));
        }

        [Test]
        public void PointBuy_Spends45AcrossTenAbilities()
        {
            var c = new CharacterSheet();
            Assert.AreEqual(45, c.CreationPointsRemaining);
            // Five abilities at 15 cost 9 each = 45; nothing should be left.
            var five = new[] { Ability.Strength, Ability.Dexterity, Ability.Constitution, Ability.Perception, Ability.Luck };
            foreach (var a in five)
                for (int i = 0; i < 7; i++) c.Increase(a);
            Assert.AreEqual(15, c.BaseScore(Ability.Strength));
            Assert.AreEqual(0, c.CreationPointsRemaining);
            Assert.IsFalse(c.CanIncrease(Ability.Wisdom));
            Assert.IsFalse(c.Increase(Ability.Strength));
        }

        [Test]
        public void LevelUp_GrantsPendingPointsThatConfirm()
        {
            var c = new CharacterSheet();
            c.Confirm();
            c.AddXp(XpTable.XpForLevel(3));
            Assert.AreEqual(3, c.Level);
            Assert.AreEqual(2, c.AvailablePoints);
            c.Increase(Ability.Wisdom);
            Assert.AreEqual(9, c.DisplayScore(Ability.Wisdom));
            Assert.AreEqual(8, c.BaseScore(Ability.Wisdom));
            c.Confirm();
            Assert.AreEqual(9, c.BaseScore(Ability.Wisdom));
            Assert.AreEqual(1, c.AvailablePoints);
        }

        [Test]
        public void Modifier_FollowsDnDRules()
        {
            Assert.AreEqual(-1, AbilityInfo.Modifier(8));
            Assert.AreEqual(0, AbilityInfo.Modifier(10));
            Assert.AreEqual(0, AbilityInfo.Modifier(11));
            Assert.AreEqual(2, AbilityInfo.Modifier(15));
        }

        [Test]
        public void Mining_ProducesOreAndXp()
        {
            var game = NewGame();
            Assert.IsTrue(game.StartActivity("mine_copper"));
            game.Tick(60);
            Assert.Greater(game.Backpack.Count("copper_ore"), 0);
            Assert.Greater(game.Skills.Xp(SkillId.Mining), 0);
            Assert.Greater(game.Character.Xp, 0);
        }

        [Test]
        public void Mining_WithoutPickaxe_Fails()
        {
            var game = NewGame();
            game.Toolbelt.Set(ToolType.Pickaxe, null);
            Assert.IsFalse(game.StartActivity("mine_copper"));
        }

        [Test]
        public void Training_RequiresConfirmedCharacter()
        {
            var game = new EmberfallGame(GameContent.Create(), 1);
            game.NewGame();
            Assert.IsFalse(game.StartActivity("mine_copper"));
        }

        [Test]
        public void FullBackpack_OverflowsToBank_WhenBankLinkOn()
        {
            var game = NewGame();
            game.BankLink = true;
            game.StartActivity("chop_birch");
            game.Tick(60 * 60);
            Assert.AreEqual(0, game.Backpack.FreeSlots);
            Assert.Greater(game.Bank.Count("birch_logs"), 0);
            Assert.IsNotNull(game.CurrentActivity);
        }

        [Test]
        public void FullBackpack_StopsActivity_WhenBankLinkOff()
        {
            var game = NewGame();
            game.BankLink = false;
            game.StartActivity("chop_birch");
            game.Tick(60 * 60);
            Assert.IsNull(game.CurrentActivity);
            Assert.AreEqual(0, game.Bank.Count("birch_logs"));
        }

        [Test]
        public void Smelting_ConsumesOreFromBank()
        {
            var game = NewGame();
            game.Bank.Add("copper_ore", 5);
            game.Bank.Add("tin_ore", 5);
            Assert.IsTrue(game.StartActivity("smelt_bronze"));
            game.Tick(600);
            Assert.AreEqual(5, game.Backpack.Count("bronze_ingot") + game.Bank.Count("bronze_ingot"));
            Assert.AreEqual(0, game.Bank.Count("copper_ore"));
            Assert.IsNull(game.CurrentActivity);
        }

        [Test]
        public void Equip_SwapsWithBackpack()
        {
            var game = NewGame();
            game.Backpack.Add("bronze_sword", 1);
            int swordIndex = -1;
            for (int i = 0; i < game.Backpack.Size; i++)
                if (game.Backpack.Get(i).itemId == "bronze_sword") swordIndex = i;
            Assert.IsTrue(game.Equip(swordIndex));
            Assert.AreEqual("bronze_sword", game.Equipment.Get(EquipSlot.MainHand));
            Assert.AreEqual(0, game.Backpack.Count("bronze_sword"));
            Assert.Greater(game.AttackRating, 0);
        }

        [Test]
        public void Equip_RespectsLevelRequirement()
        {
            var game = NewGame();
            game.Backpack.Add("moonsilver_breastplate", 1);
            int index = -1;
            for (int i = 0; i < game.Backpack.Size; i++)
                if (game.Backpack.Get(i).itemId == "moonsilver_breastplate") index = i;
            Assert.IsFalse(game.Equip(index));
        }

        [Test]
        public void DepositAndWithdraw_RoundTrip()
        {
            var game = NewGame();
            game.Backpack.Add("birch_logs", 5);
            int index = -1;
            for (int i = 0; i < game.Backpack.Size; i++)
                if (game.Backpack.Get(i).itemId == "birch_logs") { index = i; break; }
            Assert.IsTrue(game.Deposit(index));
            Assert.AreEqual(0, game.Backpack.Count("birch_logs"));
            Assert.AreEqual(5, game.Bank.Count("birch_logs"));
            int bankIndex = game.Bank.IndexOf("birch_logs");
            Assert.AreEqual(3, game.Withdraw(bankIndex, 3));
            Assert.AreEqual(2, game.Bank.Count("birch_logs"));
        }

        [Test]
        public void SaveLoad_RoundTrip()
        {
            var game = NewGame();
            game.StartActivity("mine_copper");
            game.Tick(120);
            var save = game.ToSave(System.DateTime.UtcNow);

            var loaded = new EmberfallGame(GameContent.Create(), 1);
            loaded.Load(save);
            Assert.AreEqual(game.Skills.Xp(SkillId.Mining), loaded.Skills.Xp(SkillId.Mining));
            Assert.AreEqual(game.Backpack.Count("copper_ore"), loaded.Backpack.Count("copper_ore"));
            Assert.AreEqual("mine_copper", loaded.CurrentActivity.Id);
            Assert.IsTrue(loaded.Character.CreationComplete);
        }

        [Test]
        public void OfflineProgress_ReturnsSummary()
        {
            var game = NewGame();
            game.StartActivity("fish_minnow");
            string summary = game.ApplyOfflineProgress(600);
            Assert.IsNotNull(summary);
            StringAssert.Contains("Fishing", summary);
        }

        [Test]
        public void EveryActivity_ReferencesRealItems()
        {
            var content = GameContent.Create();
            foreach (var a in content.Activities.All)
            {
                foreach (var i in a.Inputs) Assert.IsTrue(content.Items.Contains(i.ItemId), a.Id + " input " + i.ItemId);
                foreach (var o in a.Outputs) Assert.IsTrue(content.Items.Contains(o.ItemId), a.Id + " output " + o.ItemId);
            }
        }
            [Test]
        public void LevelUps_GrantSkillPoints_AndTalentsCostRankNumber()
        {
            var game = NewGame();
            game.StartActivity("mine_copper");
            game.Tick(600);
            int levels = game.Skills.TotalLevel - SkillInfo.Count;
            Assert.Greater(levels, 0);
            Assert.AreEqual(levels, game.Talents.Points);

            game.Talents.AddPoints(10);
            int before = game.Talents.Points;
            Assert.IsTrue(game.BuyTalent(TalentId.SwiftHands));
            Assert.IsTrue(game.BuyTalent(TalentId.SwiftHands));
            Assert.AreEqual(before - 3, game.Talents.Points);
            Assert.AreEqual(2, game.Talents.Rank(TalentId.SwiftHands));
        }

        [Test]
        public void Selling_AddsGold()
        {
            var game = NewGame();
            game.Bank.Add("copper_ore", 10);
            int earned = game.Sell(game.Bank.IndexOf("copper_ore"), 10);
            Assert.Greater(earned, 0);
            Assert.AreEqual(earned, (int)game.Gold);
            Assert.AreEqual(0, game.Bank.Count("copper_ore"));
        }

        [Test]
        public void OreBox_HoldsOreBeforeBackpack()
        {
            var game = NewGame();
            game.Gold = 1000;
            Assert.IsTrue(game.BuyContainer(SkillId.Mining));
            game.StartActivity("mine_copper");
            game.Tick(60);
            var box = game.GetContainer(SkillId.Mining);
            Assert.Greater(box.Count("copper_ore"), 0);
            Assert.AreEqual(0, game.Backpack.Count("copper_ore"));
        }

        [Test]
        public void Container_CraftsFromMaterials()
        {
            var game = NewGame();
            game.Skills.AddXp(SkillId.Smithing, XpTable.XpForLevel(5));
            game.Skills.AddXp(SkillId.Woodcutting, XpTable.XpForLevel(5));
            game.Bank.Add("birch_logs", 10);
            game.Bank.Add("bronze_ingot", 3);
            Assert.IsTrue(game.CraftContainer(SkillId.Woodcutting));
            Assert.AreEqual(1, game.GetContainer(SkillId.Woodcutting).Tier);
            Assert.AreEqual(0, game.Bank.Count("birch_logs"));
        }

        [Test]
        public void Worker_GathersIntoBank_AndChargesWages()
        {
            var game = NewGame();
            game.Gold = 1000;
            Assert.IsTrue(game.HireWorker(SkillId.Mining));
            game.Tick(600);
            Assert.Greater(game.Bank.Count("copper_ore") + game.Bank.Count("tin_ore"), 0);
            Assert.Less(game.Gold, 1000);
        }

        [Test]
        public void Worker_StopsWhenGoldRunsOut()
        {
            var game = NewGame();
            game.Gold = 200; // a little over one hour's wages (Charisma changes the exact rate)
            Assert.IsTrue(game.HireWorker(SkillId.Mining));
            game.Tick(3 * 3600);
            Assert.AreEqual(0, game.Gold, 0.001);
            Assert.IsTrue(game.GetWorker(SkillId.Mining).Paused);
        }

        [Test]
        public void Worker_UpgradesWithBetterTool()
        {
            var game = NewGame();
            game.Gold = 1000;
            game.HireWorker(SkillId.Mining);
            game.Bank.Add("iron_pickaxe", 1);
            Assert.IsTrue(game.UpgradeWorker(SkillId.Mining));
            Assert.AreEqual(2, game.GetWorker(SkillId.Mining).ToolTier);
            Assert.AreEqual(0, game.Bank.Count("iron_pickaxe"));
        }

        [Test]
        public void Prestige_ResetsRunButKeepsCharacter()
        {
            var game = NewGame();
            game.Skills.AddXp(SkillId.Mining, XpTable.XpForLevel(99));
            Assert.IsTrue(game.CanPrestige);
            game.Gold = 500;
            game.Talents.AddPoints(5);
            game.BuyTalent(TalentId.Scholar);
            Assert.IsTrue(game.Prestige());
            Assert.AreEqual(1, game.PrestigeLevel);
            Assert.AreEqual(SkillInfo.Count, game.Skills.TotalLevel);
            Assert.AreEqual(0, game.Talents.Rank(TalentId.Scholar));
            Assert.AreEqual(EmberfallGame.PrestigePointsPerLevel, game.Talents.Points);
            Assert.AreEqual(0, game.Gold);
            Assert.IsTrue(game.Character.CreationComplete);
        }

        [Test]
        public void SaveLoad_KeepsEconomyState()
        {
            var game = NewGame();
            game.Gold = 2000;
            game.BuyContainer(SkillId.Fishing);
            game.HireWorker(SkillId.Woodcutting);
            game.Talents.AddPoints(1);
            game.BuyTalent(TalentId.Merchant);
            var save = game.ToSave(System.DateTime.UtcNow);

            var loaded = new EmberfallGame(GameContent.Create(), 1);
            loaded.Load(save);
            Assert.AreEqual(game.Gold, loaded.Gold, 0.001);
            Assert.AreEqual(1, loaded.GetContainer(SkillId.Fishing).Tier);
            Assert.IsTrue(loaded.GetWorker(SkillId.Woodcutting).Hired);
            Assert.AreEqual(1, loaded.Talents.Rank(TalentId.Merchant));
        }
            static int IndexOf(EmberfallGame game, string itemId)
        {
            for (int i = 0; i < game.Backpack.Size; i++)
                if (game.Backpack.Get(i).itemId == itemId) return i;
            return -1;
        }

        [Test]
        public void StarterTools_AreOnTheToolbelt()
        {
            var game = NewGame();
            Assert.AreEqual(game.Backpack.Size, game.Backpack.FreeSlots);
            Assert.AreEqual("bronze_pickaxe", game.Toolbelt.Get(ToolType.Pickaxe));
            Assert.AreEqual(1, game.BestToolTier(ToolType.Pickaxe));
        }

        [Test]
        public void Toolbelt_AcceptsOnlyBetterTools()
        {
            var game = NewGame();
            game.Skills.AddXp(SkillId.Mining, XpTable.XpForLevel(10));
            game.Backpack.Add("iron_pickaxe", 1);
            Assert.IsTrue(game.AddToToolbelt(IndexOf(game, "iron_pickaxe")));
            Assert.AreEqual("iron_pickaxe", game.Toolbelt.Get(ToolType.Pickaxe));
            Assert.AreEqual(1, game.Backpack.Count("bronze_pickaxe"));
            Assert.IsFalse(game.AddToToolbelt(IndexOf(game, "bronze_pickaxe")));
        }

        [Test]
        public void TwoHandedBow_RemovesShield()
        {
            var game = NewGame();
            game.Backpack.Add("bronze_shield", 1);
            game.Backpack.Add("birch_shortbow", 1);
            Assert.IsTrue(game.Equip(IndexOf(game, "bronze_shield")));
            Assert.IsTrue(game.Equip(IndexOf(game, "birch_shortbow")));
            Assert.AreEqual("birch_shortbow", game.Equipment.Get(EquipSlot.MainHand));
            Assert.IsTrue(game.Equipment.IsEmpty(EquipSlot.OffHand));
            Assert.AreEqual(1, game.Backpack.Count("bronze_shield"));

            Assert.IsTrue(game.Equip(IndexOf(game, "bronze_shield")));
            Assert.IsTrue(game.Equipment.IsEmpty(EquipSlot.MainHand));
            Assert.AreEqual(1, game.Backpack.Count("birch_shortbow"));
        }

        [Test]
        public void Arrows_EquipAsAWholeStack()
        {
            var game = NewGame();
            game.Backpack.Add("bronze_arrows", 30);
            Assert.IsTrue(game.Equip(IndexOf(game, "bronze_arrows")));
            Assert.AreEqual(30, game.Equipment.GetStack(EquipSlot.Ammo).count);
            game.Backpack.Add("bronze_arrows", 15);
            Assert.IsTrue(game.Equip(IndexOf(game, "bronze_arrows")));
            Assert.AreEqual(45, game.Equipment.GetStack(EquipSlot.Ammo).count);
            Assert.IsTrue(game.Unequip(EquipSlot.Ammo, false));
            Assert.AreEqual(45, game.Backpack.Count("bronze_arrows"));
        }

        [Test]
        public void GoverningAbility_SpeedsUpItsSkill()
        {
            var game = new EmberfallGame(GameContent.Create(), 3);
            game.NewGame();
            double baseSpeed = game.SkillSpeed(SkillId.Mining);
            for (int i = 0; i < 7; i++) game.IncreaseAbility(Ability.Strength);
            game.ConfirmAbilities();
            // STR 8 -> 15 moves the modifier from -1 to +2: +12% Mining speed. Fishing (PER) is unchanged.
            Assert.AreEqual(baseSpeed + 0.12, game.SkillSpeed(SkillId.Mining), 1e-9);
            Assert.AreEqual(baseSpeed, game.SkillSpeed(SkillId.Fishing), 1e-9);
        }

        [Test]
        public void Sort_GroupsAndPacksTheBackpack()
        {
            var game = NewGame();
            game.Backpack.Set(10, new ItemStack("birch_logs", 1));
            game.Backpack.Set(3, new ItemStack("bronze_sword", 1));
            game.SortBackpack();
            Assert.AreEqual("bronze_sword", game.Backpack.Get(0).itemId);
            Assert.AreEqual("birch_logs", game.Backpack.Get(1).itemId);
            Assert.IsTrue(game.Backpack.Get(2).IsEmpty);
        }

        [Test]
        public void OldSave_ReopensPointBuyForNewAbilities()
        {
            var save = new SaveData
            {
                version = 2, creationComplete = true, characterName = "Old",
                baseScores = new[] { 8, 15, 12, 14, 14, 8 },
                backpack = new[] { new ItemStack("bronze_pickaxe", 1) }
            };
            var game = new EmberfallGame(GameContent.Create(), 1);
            game.Load(save);
            Assert.IsFalse(game.Character.CreationComplete);
            Assert.AreEqual(15, game.Character.BaseScore(Ability.Dexterity));
            Assert.AreEqual(8, game.Character.BaseScore(Ability.Luck));
            Assert.AreEqual(45 - 27, game.Character.CreationPointsRemaining);
            Assert.IsNotNull(game.LoadNotice);
            Assert.AreEqual("bronze_pickaxe", game.Toolbelt.Get(ToolType.Pickaxe));
        }
            [Test]
        public void Mining_SometimesFindsGems()
        {
            var game = NewGame();
            game.StartActivity("mine_copper");
            game.Tick(3600);
            int gems = 0;
            foreach (var kv in game.Content.GemTable()) gems += game.CountAnywhere(kv.Key);
            Assert.Greater(gems, 0);
        }

        [Test]
        public void Crafting_CutsGemsAndMakesJewellery()
        {
            var game = NewGame();
            game.Skills.AddXp(SkillId.Crafting, XpTable.XpForLevel(6));
            game.Bank.Add("uncut_lapis", 1);
            game.Bank.Add("gold_ingot", 1);
            Assert.IsTrue(game.StartActivity("cut_lapis"));
            game.Tick(10);
            Assert.AreEqual(1, game.CountAnywhere("lapis"));
            Assert.IsTrue(game.StartActivity("craft_lapis_ring"));
            game.Tick(10);
            Assert.AreEqual(1, game.CountAnywhere("lapis_ring"));
            Assert.AreEqual(1, game.Content.Items.Get("lapis_ring").Bonus(Ability.Wisdom));
        }

        [Test]
        public void EverySkill_HasContentNearMaxLevel()
        {
            var content = GameContent.Create();
            foreach (var skill in SkillInfo.All)
            {
                if (SkillInfo.Category(skill) == SkillCategory.Combat) continue;
                int highest = 0;
                foreach (var a in content.Activities.ForSkill(skill)) highest = System.Math.Max(highest, a.Level);
                Assert.GreaterOrEqual(highest, 70, SkillInfo.Name(skill) + " tops out too early");
            }
        }
            [Test]
        public void OldItemIds_MigrateToEmberfallNames()
        {
            Assert.AreEqual("moonsilver_ingot", GameContent.MigrateItemId("mithril_bar"));
            Assert.AreEqual("emberheart_breastplate", GameContent.MigrateItemId("rune_platebody"));
            Assert.AreEqual("cindersteel_helm", GameContent.MigrateItemId("steel_full_helm"));
            Assert.AreEqual("bronze_ingot", GameContent.MigrateItemId("bronze_bar"));
            Assert.AreEqual("birch_logs", GameContent.MigrateItemId("logs"));
            Assert.AreEqual("garnet_amulet", GameContent.MigrateItemId("ruby_amulet"));
            Assert.AreEqual("iron_pickaxe", GameContent.MigrateItemId("iron_pickaxe"));

            var save = new SaveData
            {
                version = 3, creationComplete = true, baseScores = new int[AbilityInfo.Count],
                backpack = new[] { new ItemStack("bronze_bar", 1) },
                bank = new System.Collections.Generic.List<ItemStack> { new ItemStack("cooked_shrimp", 4), new ItemStack("mithril_ore", 2) },
                toolbelt = new[] { null, "bronze_pickaxe", "bronze_hatchet", "small_net" }
            };
            for (int i = 0; i < AbilityInfo.Count; i++) save.baseScores[i] = 10;
            var game = new EmberfallGame(GameContent.Create(), 1);
            game.Load(save);
            Assert.AreEqual(1, game.Backpack.Count("bronze_ingot"));
            Assert.AreEqual(4, game.Bank.Count("cooked_minnow"));
            Assert.AreEqual(2, game.Bank.Count("moonsilver_ore"));
        }
            static void Wield(EmberfallGame game, string itemId, int count = 1)
        {
            game.Backpack.Add(itemId, count);
            Assert.IsTrue(game.Equip(IndexOf(game, itemId)), "could not equip " + itemId);
        }

        [Test]
        public void Melee_KillsRats_ForXpAndGold()
        {
            var game = NewGame();
            Wield(game, "bronze_sword");
            Assert.AreEqual(CombatStyle.Melee, game.Style);
            Assert.IsTrue(game.StartCombat("field_rat"));
            game.Tick(600);
            Assert.Greater(game.Kills("field_rat"), 0);
            Assert.Greater(game.Skills.Xp(SkillId.Melee), 0);
            Assert.Greater(game.Skills.Xp(SkillId.Defense), 0);
            Assert.Greater(game.Gold, 0);
            Assert.IsTrue(game.InCombat);
        }

        [Test]
        public void Archery_UsesUpArrows()
        {
            var game = NewGame();
            Wield(game, "birch_shortbow");
            Assert.IsFalse(game.StartCombat("field_rat"), "a bow without arrows should refuse to fight");
            Wield(game, "bronze_arrows", 200);
            Assert.AreEqual(CombatStyle.Ranged, game.Style);
            Assert.IsTrue(game.StartCombat("field_rat"));
            game.Tick(120);
            Assert.Less(game.Equipment.GetStack(EquipSlot.Ammo).count, 200);
            Assert.Greater(game.Skills.Xp(SkillId.Archery), 0);
        }

        [Test]
        public void Magic_FallsBackToTheFreeCantrip()
        {
            var game = NewGame();
            Wield(game, "birch_staff");
            Assert.AreEqual(CombatStyle.Magic, game.Style);
            Assert.IsFalse(game.SelectSpell("starfall"));
            Assert.AreEqual("ember_bolt", game.ActiveSpell.Id);
            Assert.IsTrue(game.StartCombat("field_rat"));
            game.Tick(300);
            Assert.Greater(game.Skills.Xp(SkillId.Magic), 0);
            Assert.Greater(game.Kills("field_rat"), 0);
        }

        [Test]
        public void Losing_RetreatsWithoutLosingItems()
        {
            var game = NewGame();
            game.Bank.Clear();
            Assert.IsTrue(game.StartCombat("cinder_wyrm"));
            game.Tick(600);
            Assert.IsFalse(game.InCombat);
            Assert.AreEqual(game.MaxHitpoints, game.PlayerHp);
        }

        [Test]
        public void AutoEat_UsesFoodFromTheBackpack()
        {
            var game = NewGame();
            game.Backpack.Add("cooked_minnow", 10);
            game.SetAutoEat(0.7);
            Assert.IsTrue(game.StartCombat("ash_wolf"));
            game.Tick(300);
            Assert.Less(game.Backpack.Count("cooked_minnow"), 10);
        }

        [Test]
        public void CritRange_WidensWithPerception()
        {
            var game = new EmberfallGame(GameContent.Create(), 5);
            game.NewGame();
            Assert.AreEqual(1, game.CritRange);
            for (int i = 0; i < 7; i++) game.IncreaseAbility(Ability.Perception);
            game.ConfirmAbilities();
            Assert.AreEqual(3, game.CritRange); // PER 15 = +2 modifier: crits on 18-20
        }

        [Test]
        public void EveryMonsterDrop_ReferencesRealItems()
        {
            var content = GameContent.Create();
            Assert.Greater(content.Monsters.All.Count, 0);
            foreach (var m in content.Monsters.All)
                foreach (var d in m.Drops) Assert.IsTrue(content.Items.Contains(d.ItemId), m.Id + " drops " + d.ItemId);
        }

        [Test]
        public void SaveLoad_ResumesCombat()
        {
            var game = NewGame();
            Wield(game, "bronze_sword");
            Assert.IsTrue(game.StartCombat("field_rat"));
            game.SetAutoEat(0.3);
            game.Tick(30);
            var save = game.ToSave(System.DateTime.UtcNow);
            var loaded = new EmberfallGame(GameContent.Create(), 2);
            loaded.Load(save);
            Assert.IsTrue(loaded.InCombat);
            Assert.AreEqual("field_rat", loaded.CombatTarget.Id);
            Assert.AreEqual(0.3, loaded.AutoEatThreshold, 1e-9);
            Assert.AreEqual(game.Kills("field_rat"), loaded.Kills("field_rat"));
        }
    }
}
