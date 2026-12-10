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
            new Metal { Key = "bronze", Name = "Bronze", Icon = "Br", Tier = 1, SmithLevel = 1, WearLevel = 1, ToolLevel = 1, XpPerBar = 12 },
            new Metal { Key = "iron", Name = "Iron", Icon = "Fe", Tier = 2, SmithLevel = 14, WearLevel = 5, ToolLevel = 10, XpPerBar = 24 },
            new Metal { Key = "cindersteel", Name = "Cindersteel", Icon = "Cs", Tier = 3, SmithLevel = 30, WearLevel = 12, ToolLevel = 22, XpPerBar = 36 },
            new Metal { Key = "moonsilver", Name = "Moonsilver", Icon = "Ms", Tier = 4, SmithLevel = 48, WearLevel = 22, ToolLevel = 35, XpPerBar = 50 },
            new Metal { Key = "starmetal", Name = "Starmetal", Icon = "Sm", Tier = 5, SmithLevel = 66, WearLevel = 32, ToolLevel = 52, XpPerBar = 64 },
            new Metal { Key = "emberheart", Name = "Emberheart", Icon = "Eh", Tier = 6, SmithLevel = 82, WearLevel = 42, ToolLevel = 70, XpPerBar = 80 },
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
            c.StarterBank.Add(new ItemAmount("cooked_minnow", 10));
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
            Resource("iron_ore", "Iron ore", "Fe", 8, "Smelts into iron, or cindersteel with coal.");
            Resource("coal", "Coal", "C", 12, "Fuel for the hotter forges: cindersteel and beyond.");
            Resource("gold_ore", "Gold ore", "Au", 40, "Smelts into gold ingots for jewellery.");
            Resource("moonsilver_ore", "Moonsilver ore", "Ms", 30, "Pale ore that glows faintly at night.");
            Resource("starmetal_ore", "Starmetal ore", "Sm", 80, "Fragments of a fallen star, still warm.");
            Resource("emberheart_ore", "Emberheart ore", "Eh", 200, "A deep-red ore that never quite cools. Found only near Emberfall's old vents.");

            Resource("birch_logs", "Birch logs", "Bir", 2, "Pale, papery birch.");
            Resource("ash_logs", "Ash logs", "Ash", 6, "Tough, springy ash.");
            Resource("cedar_logs", "Cedar logs", "Ced", 12, "Fragrant cedar.");
            Resource("ironwood_logs", "Ironwood logs", "Irw", 25, "Dense enough to blunt a cheap hatchet.");
            Resource("duskwood_logs", "Duskwood logs", "Dsk", 60, "Dark wood prized by bowyers.");
            Resource("glimmerwood_logs", "Glimmerwood logs", "Glm", 150, "The grain shimmers with tiny sparks.");

            Resource("raw_minnow", "Raw minnows", "Min", 2, "Needs cooking.");
            Resource("raw_perch", "Raw perch", "Per", 6, "Needs cooking.");
            Resource("raw_pike", "Raw pike", "Pik", 10, "Needs cooking.");
            Resource("raw_glowfin", "Raw glowfin", "Glw", 20, "A cave fish with luminous fins. Needs cooking.");
            Resource("raw_sailfish", "Raw sailfish", "Sai", 40, "Needs cooking.");
            Resource("raw_ember_eel", "Raw ember eel", "Eel", 90, "Lives in the hot springs below Emberfall. Needs cooking.");

            Items.Add(new ItemDef
            {
                Id = "arrow_shafts", Name = "Arrow shafts", Icon = "/", Type = ItemType.Material, Stackable = true, Value = 1,
                Description = "Combine with ingots in Fletching to make arrows."
            });

            Items.Add(new ItemDef
            {
                Id = "small_net", Name = "Small fishing net", Icon = "Net", Type = ItemType.Tool, Value = 5,
                Tool = ToolType.FishingGear, ToolTier = 1, Description = "Catches minnows in shallow water."
            });
            Items.Add(new ItemDef
            {
                Id = "fishing_rod", Name = "Ash fishing rod", Icon = "Rod", Type = ItemType.Tool, Tier = 2, Value = 40,
                Tool = ToolType.FishingGear, ToolTier = 2,
                HasSkillRequirement = true, RequiredSkill = SkillId.Fishing, RequiredSkillLevel = 18,
                Description = "Reaches perch and pike."
            });
            Items.Add(new ItemDef
            {
                Id = "cindersteel_harpoon", Name = "Cindersteel harpoon", Icon = "Hrp", Type = ItemType.Tool, Tier = 3, Value = 120,
                Tool = ToolType.FishingGear, ToolTier = 3,
                HasSkillRequirement = true, RequiredSkill = SkillId.Fishing, RequiredSkillLevel = 35,
                Description = "Heavy enough for glowfin and sailfish."
            });
            Items.Add(new ItemDef
            {
                Id = "moonsilver_harpoon", Name = "Moonsilver harpoon", Icon = "Hrp", Type = ItemType.Tool, Tier = 4, Value = 400,
                Tool = ToolType.FishingGear, ToolTier = 4,
                HasSkillRequirement = true, RequiredSkill = SkillId.Fishing, RequiredSkillLevel = 65,
                Description = "Light and strong enough to spear ember eels."
            });
        }

        void AddMining()
        {
            Activity("mine_copper", "Mine copper", SkillId.Mining, 1, 3.0, 15, null, Amounts("copper_ore", 1), ToolType.Pickaxe, 1);
            Activity("mine_tin", "Mine tin", SkillId.Mining, 1, 3.0, 15, null, Amounts("tin_ore", 1), ToolType.Pickaxe, 1);
            Activity("mine_iron", "Mine iron", SkillId.Mining, 12, 3.6, 32, null, Amounts("iron_ore", 1), ToolType.Pickaxe, 1);
            Activity("mine_coal", "Mine coal", SkillId.Mining, 22, 4.2, 45, null, Amounts("coal", 1), ToolType.Pickaxe, 2);
            Activity("mine_gold", "Mine gold", SkillId.Mining, 28, 5.0, 60, null, Amounts("gold_ore", 1), ToolType.Pickaxe, 2);
            Activity("mine_moonsilver", "Mine moonsilver", SkillId.Mining, 35, 5.0, 75, null, Amounts("moonsilver_ore", 1), ToolType.Pickaxe, 3);
            Activity("mine_starmetal", "Mine starmetal", SkillId.Mining, 55, 6.0, 100, null, Amounts("starmetal_ore", 1), ToolType.Pickaxe, 4);
            Activity("mine_emberheart", "Mine emberheart", SkillId.Mining, 75, 7.5, 135, null, Amounts("emberheart_ore", 1), ToolType.Pickaxe, 5);
        }

        void AddWoodcutting()
        {
            Activity("chop_birch", "Chop birches", SkillId.Woodcutting, 1, 3.0, 22, null, Amounts("birch_logs", 1), ToolType.Hatchet, 1);
            Activity("chop_ash", "Chop ash trees", SkillId.Woodcutting, 12, 3.8, 36, null, Amounts("ash_logs", 1), ToolType.Hatchet, 1);
            Activity("chop_cedar", "Chop cedars", SkillId.Woodcutting, 28, 4.4, 62, null, Amounts("cedar_logs", 1), ToolType.Hatchet, 2);
            Activity("chop_ironwood", "Chop ironwoods", SkillId.Woodcutting, 44, 5.0, 95, null, Amounts("ironwood_logs", 1), ToolType.Hatchet, 3);
            Activity("chop_duskwood", "Chop duskwoods", SkillId.Woodcutting, 60, 6.0, 160, null, Amounts("duskwood_logs", 1), ToolType.Hatchet, 4);
            Activity("chop_glimmerwood", "Chop glimmerwoods", SkillId.Woodcutting, 78, 7.0, 240, null, Amounts("glimmerwood_logs", 1), ToolType.Hatchet, 5);
        }

        void AddFishing()
        {
            Activity("fish_minnow", "Net minnows", SkillId.Fishing, 1, 3.0, 10, null, Amounts("raw_minnow", 1), ToolType.FishingGear, 1);
            Activity("fish_perch", "Fish for perch", SkillId.Fishing, 18, 3.6, 45, null, Amounts("raw_perch", 1), ToolType.FishingGear, 2);
            Activity("fish_pike", "Fish for pike", SkillId.Fishing, 30, 4.0, 65, null, Amounts("raw_pike", 1), ToolType.FishingGear, 2);
            Activity("fish_glowfin", "Harpoon glowfin", SkillId.Fishing, 42, 4.8, 85, null, Amounts("raw_glowfin", 1), ToolType.FishingGear, 3);
            Activity("fish_sailfish", "Harpoon sailfish", SkillId.Fishing, 55, 5.4, 105, null, Amounts("raw_sailfish", 1), ToolType.FishingGear, 3);
            Activity("fish_ember_eel", "Spear ember eels", SkillId.Fishing, 72, 6.0, 120, null, Amounts("raw_ember_eel", 1), ToolType.FishingGear, 4);
        }

        void AddCooking()
        {
            AddFood("minnow", "Minnows", "Min", 1, 28, 3, 5);
            AddFood("perch", "Perch", "Per", 12, 65, 7, 15);
            AddFood("pike", "Pike", "Pik", 24, 85, 9, 25);
            AddFood("glowfin", "Glowfin", "Glw", 38, 115, 12, 50);
            AddFood("sailfish", "Sailfish", "Sai", 50, 140, 14, 90);
            AddFood("ember_eel", "Ember eel", "Eel", 72, 200, 20, 180);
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
            Resource("bronze_ingot", "Bronze ingot", "Ing", 8, "Copper and tin, smelted together.", ItemType.Material, 1);
            Resource("iron_ingot", "Iron ingot", "Ing", 20, "An ingot of iron.", ItemType.Material, 2);
            Resource("cindersteel_ingot", "Cindersteel ingot", "Ing", 50, "Iron folded in a coal fire until it glows ember-red.", ItemType.Material, 3);
            Resource("moonsilver_ingot", "Moonsilver ingot", "Ing", 120, "Light, bright and very hard to tarnish.", ItemType.Material, 4);
            Resource("gold_ingot", "Gold ingot", "Ing", 100, "Soft, gleaming gold for jewellery.", ItemType.Material, 3);
            Resource("starmetal_ingot", "Starmetal ingot", "Ing", 300, "Starmetal smelted with plenty of coal.", ItemType.Material, 5);
            Resource("emberheart_ingot", "Emberheart ingot", "Ing", 800, "Warm to the touch, forever.", ItemType.Material, 6);

            Activity("smelt_bronze", "Smelt bronze ingot", SkillId.Smithing, 1, 2.4, 6, Amounts("copper_ore", 1, "tin_ore", 1), Amounts("bronze_ingot", 1));
            Activity("smelt_iron", "Smelt iron ingot", SkillId.Smithing, 14, 2.4, 12, Amounts("iron_ore", 1), Amounts("iron_ingot", 1));
            Activity("smelt_cindersteel", "Smelt cindersteel ingot", SkillId.Smithing, 30, 2.4, 18, Amounts("iron_ore", 1, "coal", 2), Amounts("cindersteel_ingot", 1));
            Activity("smelt_gold", "Smelt gold ingot", SkillId.Smithing, 28, 2.4, 22, Amounts("gold_ore", 1), Amounts("gold_ingot", 1));
            Activity("smelt_moonsilver", "Smelt moonsilver ingot", SkillId.Smithing, 48, 2.4, 30, Amounts("moonsilver_ore", 1, "coal", 3), Amounts("moonsilver_ingot", 1));
            Activity("smelt_starmetal", "Smelt starmetal ingot", SkillId.Smithing, 66, 2.4, 40, Amounts("starmetal_ore", 1, "coal", 5), Amounts("starmetal_ingot", 1));
            Activity("smelt_emberheart", "Smelt emberheart ingot", SkillId.Smithing, 82, 2.4, 52, Amounts("emberheart_ore", 1, "coal", 7), Amounts("emberheart_ingot", 1));

            foreach (var m in Metals) AddMetalGear(m);

            Activity("smith_cindersteel_harpoon", "Forge cindersteel harpoon", SkillId.Smithing, 34, 3.0, 2 * 36,
                Amounts("cindersteel_ingot", 2), Amounts("cindersteel_harpoon", 1));
            Activity("smith_moonsilver_harpoon", "Forge moonsilver harpoon", SkillId.Smithing, 58, 3.0, 2 * 50,
                Amounts("moonsilver_ingot", 2), Amounts("moonsilver_harpoon", 1));
        }

        void AddMetalGear(Metal m)
        {
            // key, name, icon, slot, bars, level offset, attack, defense, tool
            AddForged(m, "hatchet", "hatchet", "Hx", EquipSlot.MainHand, 1, 0, 2 * m.Tier, 0, ToolType.Hatchet);
            AddForged(m, "pickaxe", "pickaxe", "Pk", EquipSlot.MainHand, 2, 1, 2 * m.Tier, 0, ToolType.Pickaxe);
            AddForged(m, "boots", "boots", "Bt", EquipSlot.Feet, 1, 2, 0, 1 * m.Tier, ToolType.None);
            AddForged(m, "gauntlets", "gauntlets", "Gl", EquipSlot.Hands, 1, 3, 0, 1 * m.Tier, ToolType.None);
            AddForged(m, "sword", "sword", "Sw", EquipSlot.MainHand, 2, 4, 6 * m.Tier, 0, ToolType.None);
            AddForged(m, "helm", "helm", "Hm", EquipSlot.Head, 2, 6, 0, 2 * m.Tier, ToolType.None);
            AddForged(m, "shield", "shield", "Sh", EquipSlot.OffHand, 3, 8, 0, 3 * m.Tier, ToolType.None);
            AddForged(m, "greaves", "greaves", "Gv", EquipSlot.Legs, 3, 10, 0, 4 * m.Tier, ToolType.None);
            AddForged(m, "breastplate", "breastplate", "Bp", EquipSlot.Body, 5, 12, 0, 5 * m.Tier, ToolType.None);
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
            if (m.Tier >= 3 && (key == "breastplate" || key == "sword"))
            {
                def.AbilityBonus = new int[AbilityInfo.Count];
                def.AbilityBonus[(int)(key == "sword" ? Ability.Strength : Ability.Constitution)] = m.Tier - 2;
            }

            Items.Add(def);
            Activity("smith_" + def.Id, "Forge " + def.Name.ToLowerInvariant(), SkillId.Smithing,
                m.SmithLevel + levelOffset, 3.0, bars * m.XpPerBar,
                Amounts(m.Key + "_ingot", bars), Amounts(def.Id, 1));
        }

        void AddFletching()
        {
            Activity("fletch_shafts", "Carve arrow shafts", SkillId.Fletching, 1, 2.4, 5, Amounts("birch_logs", 1), Amounts("arrow_shafts", 15));

            AddBow("birch_shortbow", "Birch shortbow", "Bow", "birch_logs", 5, 10, 1, 6, 0);
            AddBow("ash_shortbow", "Ash shortbow", "Bow", "ash_logs", 18, 32, 2, 12, 1);
            AddBow("cedar_shortbow", "Cedar shortbow", "Bow", "cedar_logs", 33, 62, 3, 18, 2);
            AddBow("ironwood_shortbow", "Ironwood shortbow", "Bow", "ironwood_logs", 48, 95, 4, 24, 2);
            AddBow("duskwood_shortbow", "Duskwood shortbow", "Bow", "duskwood_logs", 64, 130, 5, 30, 3);
            AddBow("glimmerwood_shortbow", "Glimmerwood shortbow", "Bow", "glimmerwood_logs", 82, 170, 6, 38, 4);

            Activity("fletch_fishing_rod", "Carve ash fishing rod", SkillId.Fletching, 18, 3.0, 30,
                Amounts("ash_logs", 2), Amounts("fishing_rod", 1));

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
                Amounts("arrow_shafts", 15, m.Key + "_ingot", 1), Amounts(id, 15));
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
            new Gem { Key = "lapis", Name = "Lapis", Tier = 3, CutLevel = 1, CutXp = 48, Value = 60, Weight = 50,
                      RingAbility = Ability.Wisdom, RingBonus = 1, AmuletAbilityA = Ability.Intelligence, AmuletAbilityB = Ability.Wisdom },
            new Gem { Key = "jade", Name = "Jade", Tier = 4, CutLevel = 20, CutXp = 66, Value = 120, Weight = 30,
                      RingAbility = Ability.Perception, RingBonus = 1, AmuletAbilityA = Ability.Dexterity, AmuletAbilityB = Ability.Agility },
            new Gem { Key = "garnet", Name = "Garnet", Tier = 5, CutLevel = 35, CutXp = 84, Value = 250, Weight = 15,
                      RingAbility = Ability.Strength, RingBonus = 1, AmuletAbilityA = Ability.Strength, AmuletAbilityB = Ability.Endurance },
            new Gem { Key = "opal", Name = "Opal", Tier = 6, CutLevel = 50, CutXp = 105, Value = 600, Weight = 5,
                      RingAbility = Ability.Luck, RingBonus = 2, AmuletAbilityA = Ability.Constitution, AmuletAbilityB = Ability.Luck },
            new Gem { Key = "sunstone", Name = "Sunstone", Tier = 7, CutLevel = 65, CutXp = 135, Value = 1500, Weight = 2,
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
            AddJewellery("gold_ring", "Gold ring", "Rg", EquipSlot.Ring, 2, 5, 15, "gold_ingot", null, 1,
                Ability.Charisma, 1, Ability.Charisma, 0, 0);
            AddJewellery("gold_amulet", "Gold amulet", "Am", EquipSlot.Neck, 2, 8, 25, "gold_ingot", null, 1,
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
                    "gold_ingot", g.Key, wear, g.RingAbility, g.RingBonus, g.RingAbility, 0, 0);
                AddJewellery(g.Key + "_amulet", g.Name + " amulet", "Am", EquipSlot.Neck, g.Tier, g.CutLevel + 10, g.CutXp + 30,
                    "gold_ingot", g.Key, wear, g.AmuletAbilityA, 1, g.AmuletAbilityB, 1, g.Tier - 2);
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

        /// <summary>
        /// Item ids from saves made before Emberfall got its own names (v1-v3). Loaders translate them.
        /// </summary>
        public static Dictionary<string, string> LegacyItemIds() => new Dictionary<string, string>
        {
            { "mithril_ore", "moonsilver_ore" }, { "adamantite_ore", "starmetal_ore" }, { "runite_ore", "emberheart_ore" },
            { "logs", "birch_logs" }, { "oak_logs", "ash_logs" }, { "willow_logs", "cedar_logs" },
            { "maple_logs", "ironwood_logs" }, { "yew_logs", "duskwood_logs" }, { "magic_logs", "glimmerwood_logs" },
            { "raw_shrimp", "raw_minnow" }, { "raw_trout", "raw_perch" }, { "raw_salmon", "raw_pike" },
            { "raw_lobster", "raw_glowfin" }, { "raw_swordfish", "raw_sailfish" }, { "raw_shark", "raw_ember_eel" },
            { "cooked_shrimp", "cooked_minnow" }, { "cooked_trout", "cooked_perch" }, { "cooked_salmon", "cooked_pike" },
            { "cooked_lobster", "cooked_glowfin" }, { "cooked_swordfish", "cooked_sailfish" }, { "cooked_shark", "cooked_ember_eel" },
            { "fly_rod", "fishing_rod" }, { "steel_harpoon", "cindersteel_harpoon" }, { "mithril_harpoon", "moonsilver_harpoon" },
            { "shortbow", "birch_shortbow" }, { "oak_shortbow", "ash_shortbow" }, { "willow_shortbow", "cedar_shortbow" },
            { "maple_shortbow", "ironwood_shortbow" }, { "yew_shortbow", "duskwood_shortbow" }, { "magic_shortbow", "glimmerwood_shortbow" },
            { "uncut_sapphire", "uncut_lapis" }, { "uncut_emerald", "uncut_jade" }, { "uncut_ruby", "uncut_garnet" },
            { "uncut_diamond", "uncut_opal" }, { "uncut_dragonstone", "uncut_sunstone" },
            { "sapphire", "lapis" }, { "emerald", "jade" }, { "ruby", "garnet" }, { "diamond", "opal" }, { "dragonstone", "sunstone" },
        };

        /// <summary>Maps an old id to its current one, including metal, ingot and gear renames.</summary>
        public static string MigrateItemId(string id)
        {
            if (string.IsNullOrEmpty(id)) return id;
            var legacy = LegacyItemIds();
            string mapped;
            if (legacy.TryGetValue(id, out mapped)) return mapped;
            foreach (var g in new[] { "sapphire", "emerald", "ruby", "diamond", "dragonstone" })
            {
                if (id.StartsWith(g + "_") && legacy.TryGetValue(g, out mapped)) return mapped + id.Substring(g.Length);
            }
            var oldMetals = new[] { "steel", "mithril", "adamant", "rune" };
            var newMetals = new[] { "cindersteel", "moonsilver", "starmetal", "emberheart" };
            string result = id;
            for (int i = 0; i < oldMetals.Length; i++)
            {
                if (!result.StartsWith(oldMetals[i] + "_")) continue;
                result = newMetals[i] + result.Substring(oldMetals[i].Length);
                break;
            }
            if (result.EndsWith("_bar")) result = result.Substring(0, result.Length - 4) + "_ingot";
            return result.Replace("_full_helm", "_helm").Replace("_kiteshield", "_shield")
                         .Replace("_platelegs", "_greaves").Replace("_platebody", "_breastplate");
        }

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
                    Id = SkillcapeId(skill), Name = SkillInfo.Name(skill) + " mastery cloak", Icon = "Cp", Type = ItemType.Armour,
                    Tier = 7, Value = 9900, Slot = EquipSlot.Cape, Defense = 6,
                    HasSkillRequirement = true, RequiredSkill = skill, RequiredSkillLevel = XpTable.MaxLevel,
                    AbilityBonus = new int[AbilityInfo.Count],
                    Description = "Woven for those who reach 99 " + SkillInfo.Name(skill) + ". +2 " + AbilityInfo.ShortName(ability) + "."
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
