using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// All items and skill activities. Kept in code for now so it's easy to read and balance;
    /// it can move to ScriptableObjects or JSON once the item list grows.
    ///
    /// Progression chain:
    ///   Mining ore -> Smithing bars -> Smithing tools/weapons/armour -> better tools unlock better rocks/trees/fish.
    ///   Woodcutting logs -> Fletching bows and fly rods.   Fishing -> Cooking food.
    /// </summary>
    public sealed class GameContent
    {
        public readonly ItemDatabase Items = new ItemDatabase();
        public readonly ActivityDatabase Activities = new ActivityDatabase();
        public readonly List<ItemAmount> StarterBackpack = new List<ItemAmount>();
        public readonly List<ItemAmount> StarterBank = new List<ItemAmount>();
        public readonly List<string> StarterToolbelt = new List<string>();

        sealed class Metal
        {
            public string Key;
            public string Name;
            public string Icon;
            public int Tier;
            public int SmithLevel;      // smithing level for the bar and the first items
            public int WearLevel;       // character level to wear weapons/armour
            public int ToolLevel;       // gathering level to use the pickaxe/hatchet
            public double XpPerBar;
        }

        // A property (not a static field) keeps Unity 6.7's statics analyzer quiet in this engine-free assembly.
        static Metal[] Metals => new[]
        {
            new Metal { Key = "bronze", Name = "Bronze", Icon = "Br", Tier = 1, SmithLevel = 1, WearLevel = 1, ToolLevel = 1, XpPerBar = 12.5 },
            new Metal { Key = "iron", Name = "Iron", Icon = "Fe", Tier = 2, SmithLevel = 15, WearLevel = 5, ToolLevel = 10, XpPerBar = 25 },
            new Metal { Key = "steel", Name = "Steel", Icon = "St", Tier = 3, SmithLevel = 30, WearLevel = 10, ToolLevel = 20, XpPerBar = 37.5 },
            new Metal { Key = "mithril", Name = "Mithril", Icon = "Mi", Tier = 4, SmithLevel = 50, WearLevel = 20, ToolLevel = 30, XpPerBar = 50 },
            new Metal { Key = "adamant", Name = "Adamant", Icon = "Ad", Tier = 5, SmithLevel = 70, WearLevel = 30, ToolLevel = 40, XpPerBar = 62.5 },
            new Metal { Key = "rune", Name = "Rune", Icon = "Ru", Tier = 6, SmithLevel = 85, WearLevel = 40, ToolLevel = 50, XpPerBar = 75 },
        };

        public static GameContent Create()
        {
            var c = new GameContent();
            c.AddResources();
            c.AddMining();
            c.AddWoodcutting();
            c.AddFishing();
            c.AddCooking();
            c.AddSmithing();
            c.AddFletching();
            c.AddCrafting();
            c.AddRareFinds();
            c.AddSkillcapes();

            c.StarterToolbelt.Add("bronze_pickaxe");
            c.StarterToolbelt.Add("bronze_hatchet");
            c.StarterToolbelt.Add("small_net");
            c.StarterBank.Add(new ItemAmount("cooked_shrimp", 10));
            return c;
        }

        public string ToolTierName(ToolType tool, int tier)
        {
            foreach (var def in Items.All)
                if (def.Tool == tool && def.ToolTier == tier) return "a " + def.Name.ToLowerInvariant();
            return "a tier " + tier + " " + ToolInfo.Name(tool);
        }

        // ------------------------------------------------------------------ helpers

        ItemDef Resource(string id, string name, string icon, int value, string description, ItemType type = ItemType.Resource, int tier = 0)
        {
            return Items.Add(new ItemDef
            {
                Id = id, Name = name, Icon = icon, Type = type, Tier = tier, Value = value, Description = description
            });
        }

        static ItemAmount[] Amounts(params object[] pairs)
        {
            var list = new ItemAmount[pairs.Length / 2];
            for (int i = 0; i < list.Length; i++)
                list[i] = new ItemAmount((string)pairs[i * 2], (int)pairs[i * 2 + 1]);
            return list;
        }

        void Activity(string id, string name, SkillId skill, int level, double seconds, double xp,
                      ItemAmount[] inputs, ItemAmount[] outputs, ToolType tool = ToolType.None, int toolTier = 0)
        {
            Activities.Add(new ActivityDef
            {
                Id = id, Name = name, Skill = skill, Level = level, Seconds = seconds, Xp = xp,
                Inputs = inputs ?? new ItemAmount[0], Outputs = outputs ?? new ItemAmount[0],
                Tool = tool, ToolTier = toolTier
            });
        }

        // ------------------------------------------------------------------ content

        void AddResources()
        {
            Resource("copper_ore", "Copper ore", "Cu", 3, "Smelt with tin to make bronze.");
            Resource("tin_ore", "Tin ore", "Sn", 3, "Smelt with copper to make bronze.");
            Resource("iron_ore", "Iron ore", "Fe", 8, "Smelts into iron, or steel with coal.");
            Resource("coal", "Coal", "C", 12, "Fuel for smelting steel and mithril.");
            Resource("mithril_ore", "Mithril ore", "Mi", 30, "A light, blue-tinged ore.");
            Resource("gold_ore", "Gold ore", "Au", 40, "Smelts into gold bars for jewellery.");
            Resource("adamantite_ore", "Adamantite ore", "Ad", 80, "A hard, green-sheened ore.");
            Resource("runite_ore", "Runite ore", "Ru", 200, "The rarest ore. Faintly hums.");

            Resource("logs", "Logs", "Log", 2, "Plain logs.");
            Resource("oak_logs", "Oak logs", "Oak", 6, "Sturdy oak.");
            Resource("willow_logs", "Willow logs", "Wil", 12, "Flexible willow.");
            Resource("maple_logs", "Maple logs", "Map", 25, "Dense, straight-grained maple.");
            Resource("yew_logs", "Yew logs", "Yew", 60, "Prized by bowyers.");
            Resource("magic_logs", "Magic logs", "Mag", 150, "They shimmer faintly.");

            Resource("raw_shrimp", "Raw shrimp", "Shr", 2, "Needs cooking.");
            Resource("raw_trout", "Raw trout", "Tro", 6, "Needs cooking.");
            Resource("raw_salmon", "Raw salmon", "Sal", 10, "Needs cooking.");
            Resource("raw_lobster", "Raw lobster", "Lob", 20, "Needs cooking.");
            Resource("raw_swordfish", "Raw swordfish", "Swd", 40, "Needs cooking.");
            Resource("raw_shark", "Raw shark", "Shk", 90, "Needs cooking.");

            Items.Add(new ItemDef
            {
                Id = "arrow_shafts", Name = "Arrow shafts", Icon = "/", Type = ItemType.Material, Stackable = true, Value = 1,
                Description = "Will become arrows once fletching gets feathers and arrowheads."
            });

            Items.Add(new ItemDef
            {
                Id = "small_net", Name = "Small fishing net", Icon = "Net", Type = ItemType.Tool, Value = 5,
                Tool = ToolType.FishingGear, ToolTier = 1, Description = "Catches shrimp in shallow water."
            });
            Items.Add(new ItemDef
            {
                Id = "fly_rod", Name = "Fly fishing rod", Icon = "Rod", Type = ItemType.Tool, Tier = 2, Value = 40,
                Tool = ToolType.FishingGear, ToolTier = 2,
                HasSkillRequirement = true, RequiredSkill = SkillId.Fishing, RequiredSkillLevel = 20,
                Description = "Reaches trout and salmon."
            });
            Items.Add(new ItemDef
            {
                Id = "steel_harpoon", Name = "Steel harpoon", Icon = "Hrp", Type = ItemType.Tool, Tier = 3, Value = 120,
                Tool = ToolType.FishingGear, ToolTier = 3,
                HasSkillRequirement = true, RequiredSkill = SkillId.Fishing, RequiredSkillLevel = 35,
                Description = "Heavy enough for lobster and swordfish."
            });
            Items.Add(new ItemDef
            {
                Id = "mithril_harpoon", Name = "Mithril harpoon", Icon = "Hrp", Type = ItemType.Tool, Tier = 4, Value = 400,
                Tool = ToolType.FishingGear, ToolTier = 4,
                HasSkillRequirement = true, RequiredSkill = SkillId.Fishing, RequiredSkillLevel = 70,
                Description = "Light and strong enough to land sharks."
            });
        }

        void AddMining()
        {
            Activity("mine_copper", "Mine copper", SkillId.Mining, 1, 3.0, 17.5, null, Amounts("copper_ore", 1), ToolType.Pickaxe, 1);
            Activity("mine_tin", "Mine tin", SkillId.Mining, 1, 3.0, 17.5, null, Amounts("tin_ore", 1), ToolType.Pickaxe, 1);
            Activity("mine_iron", "Mine iron", SkillId.Mining, 10, 3.6, 35, null, Amounts("iron_ore", 1), ToolType.Pickaxe, 1);
            Activity("mine_coal", "Mine coal", SkillId.Mining, 20, 4.2, 50, null, Amounts("coal", 1), ToolType.Pickaxe, 2);
            Activity("mine_mithril", "Mine mithril", SkillId.Mining, 30, 5.0, 80, null, Amounts("mithril_ore", 1), ToolType.Pickaxe, 3);
            Activity("mine_gold", "Mine gold", SkillId.Mining, 25, 5.0, 65, null, Amounts("gold_ore", 1), ToolType.Pickaxe, 2);
            Activity("mine_adamantite", "Mine adamantite", SkillId.Mining, 55, 6.0, 95, null, Amounts("adamantite_ore", 1), ToolType.Pickaxe, 4);
            Activity("mine_runite", "Mine runite", SkillId.Mining, 75, 7.5, 125, null, Amounts("runite_ore", 1), ToolType.Pickaxe, 5);
        }

        void AddWoodcutting()
        {
            Activity("chop_tree", "Chop trees", SkillId.Woodcutting, 1, 3.0, 25, null, Amounts("logs", 1), ToolType.Hatchet, 1);
            Activity("chop_oak", "Chop oaks", SkillId.Woodcutting, 15, 3.8, 37.5, null, Amounts("oak_logs", 1), ToolType.Hatchet, 1);
            Activity("chop_willow", "Chop willows", SkillId.Woodcutting, 30, 4.4, 67.5, null, Amounts("willow_logs", 1), ToolType.Hatchet, 2);
            Activity("chop_maple", "Chop maples", SkillId.Woodcutting, 45, 5.0, 100, null, Amounts("maple_logs", 1), ToolType.Hatchet, 3);
            Activity("chop_yew", "Chop yews", SkillId.Woodcutting, 60, 6.0, 175, null, Amounts("yew_logs", 1), ToolType.Hatchet, 4);
            Activity("chop_magic", "Chop magic trees", SkillId.Woodcutting, 75, 7.0, 250, null, Amounts("magic_logs", 1), ToolType.Hatchet, 5);
        }

        void AddFishing()
        {
            Activity("fish_shrimp", "Net shrimp", SkillId.Fishing, 1, 3.0, 10, null, Amounts("raw_shrimp", 1), ToolType.FishingGear, 1);
            Activity("fish_trout", "Fly-fish trout", SkillId.Fishing, 20, 3.6, 50, null, Amounts("raw_trout", 1), ToolType.FishingGear, 2);
            Activity("fish_salmon", "Fly-fish salmon", SkillId.Fishing, 30, 4.0, 70, null, Amounts("raw_salmon", 1), ToolType.FishingGear, 2);
            Activity("fish_lobster", "Harpoon lobster", SkillId.Fishing, 40, 4.8, 90, null, Amounts("raw_lobster", 1), ToolType.FishingGear, 3);
            Activity("fish_swordfish", "Harpoon swordfish", SkillId.Fishing, 50, 5.4, 100, null, Amounts("raw_swordfish", 1), ToolType.FishingGear, 3);
            Activity("fish_shark", "Harpoon sharks", SkillId.Fishing, 76, 6.0, 110, null, Amounts("raw_shark", 1), ToolType.FishingGear, 4);
        }

        void AddCooking()
        {
            AddFood("shrimp", "Shrimp", "Shr", 1, 30, 3, 5);
            AddFood("trout", "Trout", "Tro", 15, 70, 7, 15);
            AddFood("salmon", "Salmon", "Sal", 25, 90, 9, 25);
            AddFood("lobster", "Lobster", "Lob", 40, 120, 12, 50);
            AddFood("swordfish", "Swordfish", "Swd", 45, 140, 14, 90);
            AddFood("shark", "Shark", "Shk", 80, 210, 20, 180);
        }

        void AddFood(string key, string name, string icon, int level, double xp, int heals, int value)
        {
            Items.Add(new ItemDef
            {
                Id = "cooked_" + key, Name = name, Icon = icon, Type = ItemType.Food, Value = value, Heals = heals,
                Description = "Heals " + heals + " hitpoints (combat coming soon)."
            });
            Activity("cook_" + key, "Cook " + name.ToLowerInvariant(), SkillId.Cooking, level, 2.4, xp,
                Amounts("raw_" + key, 1), Amounts("cooked_" + key, 1));
        }

        void AddSmithing()
        {
            Resource("bronze_bar", "Bronze bar", "Bar", 8, "Copper and tin, smelted together.", ItemType.Material, 1);
            Resource("iron_bar", "Iron bar", "Bar", 20, "A bar of iron.", ItemType.Material, 2);
            Resource("steel_bar", "Steel bar", "Bar", 50, "Iron hardened with coal.", ItemType.Material, 3);
            Resource("mithril_bar", "Mithril bar", "Bar", 120, "Light and strong.", ItemType.Material, 4);
            Resource("gold_bar", "Gold bar", "Bar", 100, "Soft, gleaming gold for jewellery.", ItemType.Material, 3);
            Resource("adamant_bar", "Adamant bar", "Bar", 300, "Adamantite smelted with plenty of coal.", ItemType.Material, 5);
            Resource("rune_bar", "Rune bar", "Bar", 800, "Runite smelted with a great deal of coal.", ItemType.Material, 6);

            Activity("smelt_bronze", "Smelt bronze bar", SkillId.Smithing, 1, 2.4, 6.2, Amounts("copper_ore", 1, "tin_ore", 1), Amounts("bronze_bar", 1));
            Activity("smelt_iron", "Smelt iron bar", SkillId.Smithing, 15, 2.4, 12.5, Amounts("iron_ore", 1), Amounts("iron_bar", 1));
            Activity("smelt_steel", "Smelt steel bar", SkillId.Smithing, 30, 2.4, 17.5, Amounts("iron_ore", 1, "coal", 2), Amounts("steel_bar", 1));
            Activity("smelt_mithril", "Smelt mithril bar", SkillId.Smithing, 50, 2.4, 30, Amounts("mithril_ore", 1, "coal", 4), Amounts("mithril_bar", 1));
            Activity("smelt_gold", "Smelt gold bar", SkillId.Smithing, 25, 2.4, 22.5, Amounts("gold_ore", 1), Amounts("gold_bar", 1));
            Activity("smelt_adamant", "Smelt adamant bar", SkillId.Smithing, 70, 2.4, 37.5, Amounts("adamantite_ore", 1, "coal", 6), Amounts("adamant_bar", 1));
            Activity("smelt_rune", "Smelt rune bar", SkillId.Smithing, 85, 2.4, 50, Amounts("runite_ore", 1, "coal", 8), Amounts("rune_bar", 1));

            foreach (var m in Metals) AddMetalGear(m);

            Activity("smith_steel_harpoon", "Forge steel harpoon", SkillId.Smithing, 35, 3.0, 2 * 37.5,
                Amounts("steel_bar", 2), Amounts("steel_harpoon", 1));
            Activity("smith_mithril_harpoon", "Forge mithril harpoon", SkillId.Smithing, 60, 3.0, 2 * 50,
                Amounts("mithril_bar", 2), Amounts("mithril_harpoon", 1));
        }

        void AddMetalGear(Metal m)
        {
            // key, name, icon, slot, bars, level offset, attack, defense, tool
            AddForged(m, "hatchet", "hatchet", "Hx", EquipSlot.MainHand, 1, 0, 2 * m.Tier, 0, ToolType.Hatchet);
            AddForged(m, "pickaxe", "pickaxe", "Pk", EquipSlot.MainHand, 2, 1, 2 * m.Tier, 0, ToolType.Pickaxe);
            AddForged(m, "boots", "boots", "Bt", EquipSlot.Feet, 1, 2, 0, 1 * m.Tier, ToolType.None);
            AddForged(m, "gauntlets", "gauntlets", "Gl", EquipSlot.Hands, 1, 3, 0, 1 * m.Tier, ToolType.None);
            AddForged(m, "sword", "sword", "Sw", EquipSlot.MainHand, 2, 4, 6 * m.Tier, 0, ToolType.None);
            AddForged(m, "full_helm", "full helm", "Hm", EquipSlot.Head, 2, 6, 0, 2 * m.Tier, ToolType.None);
            AddForged(m, "kiteshield", "kiteshield", "Sh", EquipSlot.OffHand, 3, 8, 0, 3 * m.Tier, ToolType.None);
            AddForged(m, "platelegs", "platelegs", "Lg", EquipSlot.Legs, 3, 10, 0, 4 * m.Tier, ToolType.None);
            AddForged(m, "platebody", "platebody", "Pb", EquipSlot.Body, 5, 12, 0, 5 * m.Tier, ToolType.None);
        }

        void AddForged(Metal m, string key, string name, string icon, EquipSlot slot, int bars, int levelOffset,
                       int attack, int defense, ToolType tool)
        {
            var def = new ItemDef
            {
                Id = m.Key + "_" + key,
                Name = m.Name + " " + name,
                Icon = icon,
                Type = tool != ToolType.None ? ItemType.Tool : (attack > 0 ? ItemType.Weapon : ItemType.Armour),
                Tier = m.Tier,
                Value = bars * 10 * m.Tier,
                Slot = slot,
                Attack = attack,
                Defense = defense,
                Tool = tool,
                ToolTier = tool != ToolType.None ? m.Tier : 0
            };

            if (tool == ToolType.Pickaxe || tool == ToolType.Hatchet)
            {
                def.HasSkillRequirement = true;
                def.RequiredSkill = tool == ToolType.Pickaxe ? SkillId.Mining : SkillId.Woodcutting;
                def.RequiredSkillLevel = m.ToolLevel;
                def.Description = "Better " + ToolInfo.Name(tool) + "s work faster and reach better resources.";
            }
            else
            {
                def.RequiredCharacterLevel = m.WearLevel;
                def.Description = attack > 0 ? "A one-handed blade." : "Metal armour.";
            }

            // Higher tiers carry small ability bonuses, D&D magic-item style.
            if (m.Tier >= 3 && (key == "platebody" || key == "sword"))
            {
                def.AbilityBonus = new int[AbilityInfo.Count];
                def.AbilityBonus[(int)(key == "sword" ? Ability.Strength : Ability.Constitution)] = m.Tier - 2;
            }

            Items.Add(def);
            Activity("smith_" + def.Id, "Forge " + def.Name.ToLowerInvariant(), SkillId.Smithing,
                m.SmithLevel + levelOffset, 3.0, bars * m.XpPerBar,
                Amounts(m.Key + "_bar", bars), Amounts(def.Id, 1));
        }

        void AddFletching()
        {
            Activity("fletch_shafts", "Carve arrow shafts", SkillId.Fletching, 1, 2.4, 5, Amounts("logs", 1), Amounts("arrow_shafts", 15));

            AddBow("shortbow", "Shortbow", "Bow", "logs", 5, 10, 1, 6, 0);
            AddBow("oak_shortbow", "Oak shortbow", "Bow", "oak_logs", 20, 33, 2, 12, 1);
            AddBow("willow_shortbow", "Willow shortbow", "Bow", "willow_logs", 35, 66, 3, 18, 2);
            AddBow("maple_shortbow", "Maple shortbow", "Bow", "maple_logs", 50, 100, 4, 24, 2);
            AddBow("yew_shortbow", "Yew shortbow", "Bow", "yew_logs", 65, 135, 5, 30, 3);
            AddBow("magic_shortbow", "Magic shortbow", "Bow", "magic_logs", 80, 166, 6, 38, 4);

            Activity("fletch_fly_rod", "Carve fly fishing rod", SkillId.Fletching, 20, 3.0, 30,
                Amounts("oak_logs", 2), Amounts("fly_rod", 1));

            foreach (var m in Metals) AddArrows(m);
        }

        void AddArrows(Metal m)
        {
            var id = m.Key + "_arrows";
            Items.Add(new ItemDef
            {
                Id = id, Name = m.Name + " arrows", Icon = ">>", Type = ItemType.Weapon, Tier = m.Tier, Value = 2 * m.Tier,
                Stackable = true, Slot = EquipSlot.Ammo, Ranged = true, Attack = 2 * m.Tier,
                RequiredCharacterLevel = m.WearLevel,
                Description = "Arrows for the ammo slot. The whole stack is worn at once."
            });
            int level = m.Tier == 1 ? 7 : m.SmithLevel + 7;
            Activity("fletch_" + id, "Fletch " + m.Name.ToLowerInvariant() + " arrows", SkillId.Fletching, level, 3.0, 20 * m.Tier,
                Amounts("arrow_shafts", 15, m.Key + "_bar", 1), Amounts(id, 15));
        }

        // ------------------------------------------------------------------ crafting: gems and jewellery

        sealed class Gem
        {
            public string Key;
            public string Name;
            public int Tier;
            public int CutLevel;
            public double CutXp;
            public int Value;
            public int Weight;          // relative chance of finding it while mining
            public Ability RingAbility;
            public int RingBonus;
            public Ability AmuletAbilityA;
            public Ability AmuletAbilityB;
        }

        static Gem[] Gems => new[]
        {
            new Gem { Key = "sapphire", Name = "Sapphire", Tier = 3, CutLevel = 1, CutXp = 50, Value = 60, Weight = 50,
                      RingAbility = Ability.Wisdom, RingBonus = 1, AmuletAbilityA = Ability.Intelligence, AmuletAbilityB = Ability.Wisdom },
            new Gem { Key = "emerald", Name = "Emerald", Tier = 4, CutLevel = 20, CutXp = 67.5, Value = 120, Weight = 30,
                      RingAbility = Ability.Perception, RingBonus = 1, AmuletAbilityA = Ability.Dexterity, AmuletAbilityB = Ability.Agility },
            new Gem { Key = "ruby", Name = "Ruby", Tier = 5, CutLevel = 35, CutXp = 85, Value = 250, Weight = 15,
                      RingAbility = Ability.Strength, RingBonus = 1, AmuletAbilityA = Ability.Strength, AmuletAbilityB = Ability.Endurance },
            new Gem { Key = "diamond", Name = "Diamond", Tier = 6, CutLevel = 50, CutXp = 107.5, Value = 600, Weight = 5,
                      RingAbility = Ability.Luck, RingBonus = 2, AmuletAbilityA = Ability.Constitution, AmuletAbilityB = Ability.Luck },
            new Gem { Key = "dragonstone", Name = "Dragonstone", Tier = 7, CutLevel = 65, CutXp = 137.5, Value = 1500, Weight = 2,
                      RingAbility = Ability.Strength, RingBonus = 2, AmuletAbilityA = Ability.Agility, AmuletAbilityB = Ability.Perception },
        };

        /// <summary>Uncut gem ids with their relative weights, for gem finds while mining.</summary>
        public List<KeyValuePair<string, int>> GemTable()
        {
            var list = new List<KeyValuePair<string, int>>();
            foreach (var g in Gems) list.Add(new KeyValuePair<string, int>("uncut_" + g.Key, g.Weight));
            return list;
        }

        void AddCrafting()
        {
            // Plain gold jewellery.
            AddJewellery("gold_ring", "Gold ring", "Rg", EquipSlot.Ring, 2, 5, 15, "gold_bar", null, 1,
                Ability.Charisma, 1, Ability.Charisma, 0, 0);
            AddJewellery("gold_amulet", "Gold amulet", "Am", EquipSlot.Neck, 2, 8, 25, "gold_bar", null, 1,
                Ability.Constitution, 1, Ability.Constitution, 0, 1);

            foreach (var g in Gems)
            {
                Resource("uncut_" + g.Key, "Uncut " + g.Name.ToLowerInvariant(), "u" + g.Name.Substring(0, 2), g.Value / 2,
                    "A rough gem found while mining. Cut it with Crafting.", ItemType.Resource, g.Tier);
                Resource(g.Key, g.Name, g.Name.Substring(0, 3), g.Value, "A cut gem, ready to set in gold.", ItemType.Material, g.Tier);
                Activity("cut_" + g.Key, "Cut " + g.Name.ToLowerInvariant(), SkillId.Crafting, g.CutLevel, 2.4, g.CutXp,
                    Amounts("uncut_" + g.Key, 1), Amounts(g.Key, 1));

                int wear = 10 * (g.Tier - 2);
                AddJewellery(g.Key + "_ring", g.Name + " ring", "Rg", EquipSlot.Ring, g.Tier, g.CutLevel + 5, g.CutXp + 15,
                    "gold_bar", g.Key, wear, g.RingAbility, g.RingBonus, g.RingAbility, 0, 0);
                AddJewellery(g.Key + "_amulet", g.Name + " amulet", "Am", EquipSlot.Neck, g.Tier, g.CutLevel + 10, g.CutXp + 30,
                    "gold_bar", g.Key, wear, g.AmuletAbilityA, 1, g.AmuletAbilityB, 1, g.Tier - 2);
            }
        }

        void AddJewellery(string id, string name, string icon, EquipSlot slot, int tier, int level, double xp,
                          string bar, string gem, int wearLevel, Ability a, int aBonus, Ability b, int bBonus, int defense)
        {
            var def = new ItemDef
            {
                Id = id, Name = name, Icon = icon, Type = ItemType.Armour, Tier = tier, Slot = slot, Defense = defense,
                Value = 40 * tier * tier, RequiredCharacterLevel = Math.Max(1, wearLevel),
                AbilityBonus = new int[AbilityInfo.Count],
                Description = slot == EquipSlot.Ring ? "A ring with a small enchantment." : "An amulet with a gentle enchantment."
            };
            def.AbilityBonus[(int)a] += aBonus;
            def.AbilityBonus[(int)b] += bBonus;
            Items.Add(def);
            var inputs = gem != null ? Amounts(bar, 1, gem, 1) : Amounts(bar, 1);
            Activity("craft_" + id, "Craft " + name.ToLowerInvariant(), SkillId.Crafting, level, 3.0, xp, inputs, Amounts(id, 1));
        }

        // ------------------------------------------------------------------ rare finds and skillcapes

        /// <summary>The trinket a gathering skill can rarely turn up (chance rises with Perception).</summary>
        public string RareFind(SkillId skill)
        {
            switch (skill)
            {
                case SkillId.Mining: return "lucky_nugget";
                case SkillId.Woodcutting: return "woodland_cloak";
                case SkillId.Fishing: return "pearl_charm";
                default: return null;
            }
        }

        void AddRareFinds()
        {
            Items.Add(Trinket("lucky_nugget", "Lucky nugget", "Nug", EquipSlot.Pocket, Ability.Luck, 0,
                "A gold nugget that seems to bring good fortune. Rarely found while mining."));
            Items.Add(Trinket("woodland_cloak", "Woodland cloak", "Clk", EquipSlot.Cape, Ability.Agility, 2,
                "A light cloak woven from bark and moss. Rarely found while woodcutting."));
            Items.Add(Trinket("pearl_charm", "Pearl charm", "Prl", EquipSlot.Pocket, Ability.Perception, 0,
                "A lustrous pearl on a cord. Rarely found while fishing."));
        }

        static ItemDef Trinket(string id, string name, string icon, EquipSlot slot, Ability ability, int defense, string description)
        {
            var def = new ItemDef
            {
                Id = id, Name = name, Icon = icon, Type = ItemType.Armour, Tier = 4, Value = 200,
                Slot = slot, Defense = defense, Description = description,
                AbilityBonus = new int[AbilityInfo.Count]
            };
            def.AbilityBonus[(int)ability] = 1;
            return def;
        }

        public static string SkillcapeId(SkillId skill) => "cape_" + skill.ToString().ToLowerInvariant();

        void AddSkillcapes()
        {
            foreach (var skill in SkillInfo.All)
            {
                var ability = SkillInfo.GoverningAbility(skill);
                var def = new ItemDef
                {
                    Id = SkillcapeId(skill), Name = SkillInfo.Name(skill) + " cape", Icon = "Cp", Type = ItemType.Armour,
                    Tier = 7, Value = 9900, Slot = EquipSlot.Cape, Defense = 6,
                    HasSkillRequirement = true, RequiredSkill = skill, RequiredSkillLevel = XpTable.MaxLevel,
                    AbilityBonus = new int[AbilityInfo.Count],
                    Description = "Proof of mastering " + SkillInfo.Name(skill) + ". +2 " + AbilityInfo.ShortName(ability) + "."
                };
                def.AbilityBonus[(int)ability] = 2;
                Items.Add(def);
            }
        }

        void AddBow(string id, string name, string icon, string logs, int level, double xp, int tier, int attack, int dexBonus)
        {
            var def = new ItemDef
            {
                Id = id, Name = name, Icon = icon, Type = ItemType.Weapon, Tier = tier, Value = 15 * tier,
                Slot = EquipSlot.MainHand, TwoHanded = true, Ranged = true, Attack = attack,
                RequiredCharacterLevel = 1 + (tier - 1) * 5,
                Description = "A two-handed bow. Pair it with arrows in the ammo slot. Ranged combat is coming soon."
            };
            if (dexBonus > 0)
            {
                def.AbilityBonus = new int[AbilityInfo.Count];
                def.AbilityBonus[(int)Ability.Dexterity] = dexBonus;
            }
            Items.Add(def);
            Activity("fletch_" + id, "Fletch " + name.ToLowerInvariant(), SkillId.Fletching, level, 2.4, xp,
                Amounts(logs, 1), Amounts(id, 1));
        }
    }
}
