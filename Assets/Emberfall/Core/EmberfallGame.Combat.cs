using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// Idle combat: RuneScape-style (pick a monster, fight it automatically, collect drops, train combat skills)
    /// with D&amp;D mechanics (d20 + bonus vs Armor Class, damage dice, natural 20 crits, saving throws for spells).
    /// </summary>
    public sealed partial class EmberfallGame
    {
        public const double XpPerDamage = 4.0;
        public const double DefenseXpPerDamage = 1.33;
        public const double RespawnSeconds = 1.5;
        public const double ArrowRecoverChance = 0.25;

        public MonsterDef CombatTarget { get; private set; }
        public int MonsterHp { get; private set; }
        public bool MonsterAlive { get; private set; }
        public int PlayerHp { get; private set; } = 1;
        public double Mana { get; private set; }

        /// <summary>Spell to cast when wielding a staff. Falls back to the free cantrip without enough mana.</summary>
        public string SelectedSpellId = "ember_bolt";

        /// <summary>Eat food from the backpack when HP falls below this fraction (0 = never).</summary>
        public double AutoEatThreshold = 0.5;

        readonly Dictionary<string, int> _kills = new Dictionary<string, int>();

        double _playerTimer;
        double _monsterTimer;
        double _respawnTimer;
        double _regen;

        /// <summary>HP regained per second in combat: 0.5% of max HP, +10% per CON modifier.</summary>
        public double HpRegenPerSecond => MaxHitpoints * 0.005 * Math.Max(0.5, 1 + 0.1 * Mod(Ability.Constitution));

        /// <summary>Share of max HP recovered after each kill while you catch your breath.</summary>
        public const double HealOnKill = 0.10;

        /// <summary>One line per attack, for the battle log. Not saved.</summary>
        public event Action<string> CombatLog;

        public bool InCombat => CombatTarget != null;
        public int Kills(string monsterId)
        {
            int n;
            return _kills.TryGetValue(monsterId, out n) ? n : 0;
        }

        public double PlayerAttackSeconds
        {
            get
            {
                var w = Weapon;
                double baseSeconds = w != null && w.Style != CombatStyle.None ? w.AttackSeconds : 2.4;
                return baseSeconds / AttackSpeed;
            }
        }

        /// <summary>Progress (0..1) toward the next player swing, for the UI.</summary>
        public float PlayerSwingProgress => InCombat ? (float)Clamp(1 - _playerTimer / PlayerAttackSeconds, 0, 1) : 0f;
        public float MonsterSwingProgress => InCombat && MonsterAlive ? (float)Clamp(1 - _monsterTimer / CombatTarget.AttackSeconds, 0, 1) : 0f;

        void Log(string line)
        {
            CombatLog?.Invoke(line);
        }

        void ResetVitals()
        {
            PlayerHp = MaxHitpoints;
            Mana = MaxMana;
        }

        // ------------------------------------------------------------------ start / stop

        public bool StartCombat(string monsterId)
        {
            var m = Content.Monsters.Get(monsterId);
            if (m == null) return false;
            if (!Character.CreationComplete)
            {
                Say("Finish creating your character first (Character tab).");
                return false;
            }
            string reason;
            if (!CanFight(out reason))
            {
                Say(reason);
                return false;
            }
            StopActivity(null);
            CombatTarget = m;
            SpawnMonster();
            _playerTimer = PlayerAttackSeconds;
            if (PlayerHp <= 0) PlayerHp = MaxHitpoints;
            Say("You head out to fight: " + m.Name + " (level " + m.Level + ").");
            Touch();
            return true;
        }

        public void StopCombat(string reason)
        {
            if (!InCombat) return;
            CombatTarget = null;
            MonsterAlive = false;
            PlayerHp = MaxHitpoints;
            if (!string.IsNullOrEmpty(reason)) Say(reason);
            Touch();
        }

        bool CanFight(out string reason)
        {
            reason = null;
            if (Style == CombatStyle.Ranged && Equipment.IsEmpty(EquipSlot.Ammo))
            {
                reason = "You need arrows in your ammo slot to fight with a bow.";
                return false;
            }
            return true;
        }

        void SpawnMonster()
        {
            MonsterHp = CombatTarget.Hitpoints;
            MonsterAlive = true;
            _monsterTimer = CombatTarget.AttackSeconds;
        }

        // ------------------------------------------------------------------ the fight loop

        void TickCombat(double deltaSeconds)
        {
            Mana = Math.Min(MaxMana, Mana + ManaRegen * deltaSeconds);
            if (!InCombat)
            {
                PlayerHp = MaxHitpoints;
                return;
            }

            double remaining = deltaSeconds;
            int guard = 0;
            while (remaining > 0 && InCombat && guard++ < 500000)
            {
                if (!MonsterAlive)
                {
                    double wait = Math.Min(remaining, _respawnTimer);
                    _respawnTimer -= wait;
                    remaining -= wait;
                    Regenerate(wait);
                    if (_respawnTimer <= 0) SpawnMonster();
                    continue;
                }

                double step = Math.Min(remaining, Math.Min(_playerTimer, _monsterTimer));
                _playerTimer -= step;
                _monsterTimer -= step;
                remaining -= step;
                Regenerate(step);

                if (_playerTimer <= 0)
                {
                    _playerTimer += PlayerAttackSeconds;
                    PlayerAttack();
                    if (!InCombat || !MonsterAlive) continue;
                }
                if (_monsterTimer <= 0)
                {
                    _monsterTimer += CombatTarget.AttackSeconds;
                    MonsterAttack();
                }
            }
        }

        void Regenerate(double seconds)
        {
            _regen += seconds * HpRegenPerSecond;
            if (_regen < 1) return;
            int whole = (int)_regen;
            _regen -= whole;
            PlayerHp = Math.Min(MaxHitpoints, PlayerHp + whole);
        }

        double StyleMultiplier(CombatStyle style)
        {
            if (CombatTarget.Weakness == style) return 1.25;
            if (CombatTarget.Resistance == style) return 0.75;
            return 1.0;
        }

        /// <summary>d20 + bonus vs AC. Natural 1 always misses; rolls in the crit range always hit and crit.</summary>
        bool RollAttack(int bonus, int ac, out bool crit, out int roll)
        {
            roll = _rng.Next(1, 21);
            crit = roll >= 21 - CritRange;
            if (roll == 1) return false;
            if (crit) return true;
            return roll + bonus >= ac;
        }

        void PlayerAttack()
        {
            var style = Style;
            if (style == CombatStyle.Ranged)
            {
                var ammo = Equipment.GetStack(EquipSlot.Ammo);
                if (ammo.IsEmpty)
                {
                    StopCombat("You've run out of arrows. You retreat.");
                    return;
                }
                if (_rng.NextDouble() >= ArrowRecoverChance)
                {
                    int left = ammo.count - 1;
                    Equipment.Set(EquipSlot.Ammo, left > 0 ? new ItemStack(ammo.itemId, left) : ItemStack.Empty);
                }
            }

            if (style == CombatStyle.Magic)
            {
                CastSpell();
                return;
            }

            var w = Weapon;
            int count = w != null && w.Style == style ? w.DiceCount : 1;
            int sides = w != null && w.Style == style ? w.DiceSides : 2;
            if (count <= 0) { count = 1; sides = 2; }

            bool crit;
            int roll;
            int bonus = ToHit(style);
            if (!RollAttack(bonus, CombatTarget.ArmorClass, out crit, out roll))
            {
                Log("You miss the " + CombatTarget.Name + " (" + roll + "+" + bonus + " vs AC " + CombatTarget.ArmorClass + ").");
                return;
            }
            int damage = Math.Max(1, Dice.Roll(_rng, count, sides) + DamageBonus(style));
            if (crit) damage = (int)Math.Round(damage * CritDamage);
            damage = Math.Max(1, (int)Math.Round(damage * StyleMultiplier(style)));
            Log((crit ? "CRITICAL! " : "") + "You hit the " + CombatTarget.Name + " for " + damage
                + " (" + roll + "+" + bonus + " vs AC " + CombatTarget.ArmorClass + ").");
            DealDamage(style, damage);
        }

        public SpellDef ActiveSpell
        {
            get
            {
                var chosen = Content.Spells.Get(SelectedSpellId);
                if (chosen == null || Skills.Level(SkillId.Magic) < chosen.Level) chosen = Content.Spells.Cantrip;
                if (chosen != null && Mana < chosen.Mana) chosen = Content.Spells.Cantrip;
                return chosen;
            }
        }

        public bool SelectSpell(string spellId)
        {
            var s = Content.Spells.Get(spellId);
            if (s == null) return false;
            if (Skills.Level(SkillId.Magic) < s.Level)
            {
                Say(s.Name + " needs Magic level " + s.Level + ".");
                return false;
            }
            SelectedSpellId = s.Id;
            Touch();
            return true;
        }

        void CastSpell()
        {
            var spell = ActiveSpell;
            if (spell == null) return;
            Mana -= spell.Mana;

            int attackBonus = ToHit(CombatStyle.Magic);
            int flat = DamageBonus(CombatStyle.Magic);
            int total = 0;
            var parts = new List<string>();
            for (int i = 0; i < spell.Hits; i++)
            {
                int dmg = Dice.Roll(_rng, spell.DiceCount, spell.DiceSides) + spell.PerHitBonus + (i == 0 ? flat : 0);
                bool crit = false;
                if (spell.SaveForHalf)
                {
                    int save = _rng.Next(1, 21) + CombatTarget.SaveBonus;
                    if (save >= SpellSaveDC)
                    {
                        dmg /= 2;
                        parts.Add("saved (" + save + " vs DC " + SpellSaveDC + ")");
                    }
                    else parts.Add("failed save (" + save + " vs DC " + SpellSaveDC + ")");
                }
                else if (!spell.AutoHit)
                {
                    int roll;
                    if (!RollAttack(attackBonus, CombatTarget.ArmorClass, out crit, out roll))
                    {
                        parts.Add("miss (" + roll + "+" + attackBonus + ")");
                        continue;
                    }
                    parts.Add((crit ? "crit " : "hit ") + "(" + roll + "+" + attackBonus + ")");
                }
                if (crit) dmg = (int)Math.Round(dmg * CritDamage);
                total += Math.Max(0, dmg);
            }

            total = (int)Math.Round(total * StyleMultiplier(CombatStyle.Magic));
            string detail = parts.Count > 0 ? " [" + string.Join(", ", parts) + "]" : "";
            if (total <= 0)
            {
                Log("Your " + spell.Name + " fizzles against the " + CombatTarget.Name + detail + ".");
                return;
            }
            Log("Your " + spell.Name + " hits the " + CombatTarget.Name + " for " + total + detail + ".");
            DealDamage(CombatStyle.Magic, total);
        }

        void DealDamage(CombatStyle style, int damage)
        {
            int dealt = Math.Min(damage, MonsterHp);
            MonsterHp -= dealt;
            AwardCombatXp(CombatStyles.Skill(style), dealt * XpPerDamage);
            AwardCombatXp(SkillId.Defense, dealt * DefenseXpPerDamage);
            if (MonsterHp <= 0) KillMonster();
            Touch();
        }

        void AwardCombatXp(SkillId skill, double baseXp)
        {
            double xp = baseXp * XpMultiplier;
            int levels = Skills.AddXp(skill, xp);
            XpGained?.Invoke(skill, xp);
            if (levels > 0)
            {
                Talents.AddPoints(levels);
                Say("Level up! " + SkillInfo.Name(skill) + " is now level " + Skills.Level(skill)
                    + ". +" + levels + " skill point" + (levels > 1 ? "s" : "") + ".");
            }
            int charLevels = Character.AddXp(xp * CharacterSheet.CharacterXpShare);
            if (charLevels > 0)
                Say("Character level " + Character.Level + "! You gained " + charLevels * CharacterSheet.PointsPerLevel + " ability point(s).");
        }

        void KillMonster()
        {
            var m = CombatTarget;
            MonsterAlive = false;
            _respawnTimer = RespawnSeconds;
            int k;
            _kills.TryGetValue(m.Id, out k);
            _kills[m.Id] = k + 1;

            PlayerHp = Math.Min(MaxHitpoints, PlayerHp + (int)Math.Ceiling(MaxHitpoints * HealOnKill));
            int gold = _rng.Next(m.GoldMin, m.GoldMax + 1);
            Gold += gold;
            var loot = new List<string> { gold + " gold" };
            double luck = Math.Max(0.5, 1 + 0.1 * Mod(Ability.Luck));
            foreach (var d in m.Drops)
            {
                if (_rng.NextDouble() >= d.Chance * luck) continue;
                int amount = _rng.Next(d.Min, d.Max + 1);
                Store(d.ItemId, amount, null);
                var def = Def(d.ItemId);
                loot.Add(amount + " x " + (def != null ? def.Name : d.ItemId));
            }
            Log("The " + m.Name + " is defeated! Loot: " + string.Join(", ", loot) + ".");
        }

        void MonsterAttack()
        {
            var m = CombatTarget;
            if (_rng.NextDouble() < Evasion)
            {
                Log("You dodge the " + m.Name + "'s attack.");
                return;
            }
            int roll = _rng.Next(1, 21);
            bool crit = roll == 20;
            if (roll == 1 || (!crit && roll + m.ToHit < ArmorClass))
            {
                Log("The " + m.Name + " misses you (" + roll + "+" + m.ToHit + " vs your AC " + ArmorClass + ").");
                return;
            }
            int damage = Dice.Roll(_rng, m.DiceCount, m.DiceSides) + m.DamageBonus;
            if (crit) damage += Dice.Roll(_rng, m.DiceCount, m.DiceSides);
            damage = Math.Max(1, (int)Math.Round(damage * (1 - DamageReduction)));
            PlayerHp -= damage;
            Log((crit ? "CRITICAL! " : "") + "The " + m.Name + " hits you for " + damage + ".");
            TryAutoEat();
            if (PlayerHp <= 0)
            {
                PlayerHp = 0;
                StopCombat("You were defeated by the " + m.Name + "! You stagger back to safety. (Nothing was lost.)");
            }
            Touch();
        }

        /// <summary>Eats from the backpack when HP falls below the threshold: the food that heals closest to what's missing.</summary>
        void TryAutoEat()
        {
            if (AutoEatThreshold <= 0) return;
            while (PlayerHp > 0 && PlayerHp < MaxHitpoints * AutoEatThreshold)
            {
                int missing = MaxHitpoints - PlayerHp;
                ItemDef best = null;
                for (int i = 0; i < Backpack.Size; i++)
                {
                    var s = Backpack.Get(i);
                    var def = s.IsEmpty ? null : Def(s.itemId);
                    if (def == null || def.Heals <= 0) continue;
                    bool better = best == null
                        || (def.Heals <= missing && (best.Heals > missing || def.Heals > best.Heals))
                        || (def.Heals > missing && best.Heals > missing && def.Heals < best.Heals);
                    if (better) best = def;
                }
                if (best == null) return;
                Backpack.Remove(best.Id, 1);
                PlayerHp = Math.Min(MaxHitpoints, PlayerHp + best.Heals);
                Log("You eat the " + best.Name.ToLowerInvariant() + " (+" + best.Heals + " HP).");
            }
        }

        public void SetAutoEat(double threshold)
        {
            AutoEatThreshold = Clamp(threshold, 0, 0.9);
            Touch();
        }

        // ------------------------------------------------------------------ save / load

        void WriteCombat(SaveData save)
        {
            save.playerHp = PlayerHp;
            save.mana = Mana;
            save.combatMonsterId = CombatTarget != null ? CombatTarget.Id : null;
            save.selectedSpellId = SelectedSpellId;
            save.autoEatThreshold = AutoEatThreshold;
            save.kills = new List<KillCount>();
            foreach (var kv in _kills) save.kills.Add(new KillCount { monster = kv.Key, count = kv.Value });
        }

        void ReadCombat(SaveData save)
        {
            _kills.Clear();
            if (save.kills != null)
                foreach (var k in save.kills)
                    if (k != null && !string.IsNullOrEmpty(k.monster)) _kills[k.monster] = k.count;
            SelectedSpellId = Content.Spells.Get(save.selectedSpellId) != null ? save.selectedSpellId : "ember_bolt";
            AutoEatThreshold = save.version >= 4 ? Clamp(save.autoEatThreshold, 0, 0.9) : 0.5;
            ResetVitals();
            if (save.version >= 4)
            {
                if (save.playerHp > 0) PlayerHp = Math.Min(MaxHitpoints, save.playerHp);
                Mana = Clamp(save.mana, 0, MaxMana);
            }
            CombatTarget = Content.Monsters.Get(save.combatMonsterId);
            if (CombatTarget != null)
            {
                CurrentActivity = null;
                SpawnMonster();
                _playerTimer = PlayerAttackSeconds;
            }
        }
    }
}
