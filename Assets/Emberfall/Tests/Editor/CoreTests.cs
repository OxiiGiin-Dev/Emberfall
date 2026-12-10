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
        public void XpCurve_MatchesRuneScape()
        {
            Assert.AreEqual(83, XpTable.XpForLevel(2));
            Assert.AreEqual(1154, XpTable.XpForLevel(10));
            Assert.AreEqual(13034431, XpTable.XpForLevel(99));
            Assert.AreEqual(1, XpTable.LevelForXp(82));
            Assert.AreEqual(2, XpTable.LevelForXp(83));
        }

        [Test]
        public void PointBuy_SpendsExactly27()
        {
            var c = new CharacterSheet();
            Assert.AreEqual(27, c.CreationPointsRemaining);
            // 15, 15, 15 costs 27 points; nothing should be left.
            for (int i = 0; i < 7; i++) c.Increase(Ability.Strength);
            for (int i = 0; i < 7; i++) c.Increase(Ability.Dexterity);
            for (int i = 0; i < 7; i++) c.Increase(Ability.Constitution);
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
            game.Backpack.Remove("bronze_pickaxe", 1);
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
            game.StartActivity("chop_tree");
            game.Tick(60 * 60);
            Assert.AreEqual(0, game.Backpack.FreeSlots);
            Assert.Greater(game.Bank.Count("logs"), 0);
            Assert.IsNotNull(game.CurrentActivity);
        }

        [Test]
        public void FullBackpack_StopsActivity_WhenBankLinkOff()
        {
            var game = NewGame();
            game.BankLink = false;
            game.StartActivity("chop_tree");
            game.Tick(60 * 60);
            Assert.IsNull(game.CurrentActivity);
            Assert.AreEqual(0, game.Bank.Count("logs"));
        }

        [Test]
        public void Smelting_ConsumesOreFromBank()
        {
            var game = NewGame();
            game.Bank.Add("copper_ore", 5);
            game.Bank.Add("tin_ore", 5);
            Assert.IsTrue(game.StartActivity("smelt_bronze"));
            game.Tick(600);
            Assert.AreEqual(5, game.Backpack.Count("bronze_bar") + game.Bank.Count("bronze_bar"));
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
            game.Backpack.Add("mithril_platebody", 1);
            int index = -1;
            for (int i = 0; i < game.Backpack.Size; i++)
                if (game.Backpack.Get(i).itemId == "mithril_platebody") index = i;
            Assert.IsFalse(game.Equip(index));
        }

        [Test]
        public void DepositAndWithdraw_RoundTrip()
        {
            var game = NewGame();
            game.Backpack.Add("logs", 5);
            int index = -1;
            for (int i = 0; i < game.Backpack.Size; i++)
                if (game.Backpack.Get(i).itemId == "logs") { index = i; break; }
            Assert.IsTrue(game.Deposit(index));
            Assert.AreEqual(0, game.Backpack.Count("logs"));
            Assert.AreEqual(5, game.Bank.Count("logs"));
            int bankIndex = game.Bank.IndexOf("logs");
            Assert.AreEqual(3, game.Withdraw(bankIndex, 3));
            Assert.AreEqual(2, game.Bank.Count("logs"));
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
            game.StartActivity("fish_shrimp");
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
    }
}
