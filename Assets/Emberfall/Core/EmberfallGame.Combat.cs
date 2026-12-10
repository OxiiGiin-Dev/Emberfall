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
        /// <summary>Combat XP per point of damage: 25% to Vitality, the rest split by your training stance.</summary>
        public const double XpPerDamage = 16.0 / 3.0;

        readonly int[] _stances = new int[4];

        public int Stance(CombatStyle style) => _stances[(int)(style == CombatStyle.None ? CombatStyle.Melee : style)];

        public void SetStance(CombatStyle style, int stance)
        {
            if (style == CombatStyle.None) style = CombatStyle.Melee;
            _stances[(int)style] = Math.Max(0, Math.Min(TrainingStances.Count(style) - 1, stance));
            Touch();
        }

        void SetStanceQuiet(CombatStyle style, int stance) =>
            _stances[(int)style] = Math.Max(0, Math.Min(TrainingStances.Count(style) - 1, stance));

        /// <summary>Gives combat XP: 25% to Vitality, the rest split evenly by the style's training stance.</summary>
        void GiveCombatXp(CombatStyle style, double total, bool quest)
        {
            if (total <= 0) return;
            if (style == CombatStyle.None) style = CombatStyle.Melee;
            double vitality = total * TrainingStances.VitalityShare;
            var skills = TrainingStances.Skills(style, Stance(style));
            double each = (total - vitality) / skills.Length;
            foreach (var s in skills)
            {
                if (quest) GrantQuestXp(s, each);
                else AwardCombatXp(s, each);
            }
            if (quest) GrantQuestXp(SkillId.Vitality, vitality);
            else AwardCombatXp(SkillId.Vitality, vitality);
        }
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

        // Monster ability state, reset on each spawn.
        double _breathTimer;
        double _monsterRegen;
        double _regenBlocked;
        public bool MonsterEnraged { get; private set; }

        // Your poison, from monster attacks.
        double _poisonLeft;
        double _poisonTick;
        int _poisonDiceCount;
        int _poisonDiceSides;
        public bool IsPoisoned => _poisonLeft > 0;

        bool _powerStrikeReady;

        /// <summary>HP regained per second in combat: 0.5% of max HP, +10% per CON modifier, plus passives.</summary>
        public double HpRegenPerSecond
        {
            get
            {
                if (Tree.Has(PassiveStat.KsVampiric)) return 0;
                double regen = MaxHitpoints * 0.005 * Math.Max(0.5, 1 + 0.1 * Mod(Ability.Constitution)) * (1 + Passive(PassiveStat.HpRegenPct));
                return Tree.Has(PassiveStat.KsArcaneOverflow) ? regen / 2 : regen;
            }
        }

        /// <summary>Share of max HP recovered after each kill while you catch your breath.</summary>
        public const double HealOnKill = 0.10;

        public const double VampiricShare = 0.08;
        public const double PoisonTickSeconds = 2.0;

        double MonsterAttackSeconds => MonsterEnraged ? CombatTarget.AttackSeconds / 1.3 : CombatTarget.AttackSeconds;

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
        public float MonsterSwingProgress => InCombat && MonsterAlive ? (float)Clamp(1 - _monsterTimer / MonsterAttackSeconds, 0, 1) : 0f;

        /// <summary>Seconds until the monster's breath attack, or -1 if it has none.</summary>
        public double BreathCountdown => InCombat && MonsterAlive && CombatTarget.FindAbility(MonsterAbilityKind.Breath) != null ? _breathTimer : -1;

        /// <summary>Bosses stay locked until their quest is complete.</summary>
        public bool IsUnlocked(MonsterDef m, out string reason)
        {
            reason = null;
            if (m == null || string.IsNullOrEmpty(m.UnlockedByQuest)) return true;
            if (QuestState(m.UnlockedByQuest) == QuestStatus.Complete) return true;
            var q = Content.Quests.Get(m.UnlockedByQuest);
            reason = "Complete the quest \"" + (q != null ? q.Name : m.UnlockedByQuest) + "\" to face " + m.Name + ".";
            return false;
        }

        void Log(string line)
        {
            CombatLog?.Invoke(line);
        }

        void ResetVitals()
        {
            PlayerHp = MaxHitpoints;
            Mana = MaxMana;
            _poisonLeft = 0;
        }

        /// <summary>Keeps HP and mana inside their maximums after gear or passives change.</summary>
        void ClampVitals()
        {
            if (PlayerHp > MaxHitpoints) PlayerHp = MaxHitpoints;
            if (Mana > MaxMana) Mana = MaxMana;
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
            if (!IsUnlocked(m, out reason) || !CanFight(out reason))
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
            _poisonLeft = 0;
            EndCombatBuffs();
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
            MonsterEnraged = false;
            _monsterTimer = CombatTarget.AttackSeconds;
            _monsterRegen = 0;
            _regenBlocked = 0;
            var breath = CombatTarget.FindAbility(MonsterAbilityKind.Breath);
            _breathTimer = breath != null ? breath.Seconds : double.MaxValue;
            if (CombatTarget.IsBoss) Log(CombatTarget.Name + " appears!");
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
            while (remaining > 0 && InCombat && guard++ < 1000000)
            {
                UseCombatSkills();
                if (!InCombat) break;

                if (!MonsterAlive)
                {
                    double wait = Math.Min(remaining, _respawnTimer);
                    if (IsPoisoned) wait = Math.Min(wait, _poisonTick);
                    _respawnTimer -= wait;
                    remaining -= wait;
                    Regenerate(wait);
                    TickPoison(wait);
                    if (InCombat && _respawnTimer <= 0) SpawnMonster();
                    continue;
                }

                double step = Math.Min(remaining, Math.Min(_playerTimer, _monsterTimer));
                step = Math.Min(step, _breathTimer);
                if (IsPoisoned) step = Math.Min(step, _poisonTick);
                step = Math.Max(0, Math.Min(step, NextActiveSkillEvent()));
                _playerTimer -= step;
                _monsterTimer -= step;
                _breathTimer -= step;
                remaining -= step;
                Regenerate(step);
                TickPoison(step);
                if (!InCombat) break;

                if (_playerTimer <= 0)
                {
                    _playerTimer += PlayerAttackSeconds;
                    PlayerAttack();
                    if (!InCombat || !MonsterAlive) continue;
                }
                if (_breathTimer <= 0)
                {
                    var breath = CombatTarget.FindAbility(MonsterAbilityKind.Breath);
                    _breathTimer = breath.Seconds;
                    BreathAttack(breath);
                    if (!InCombat) continue;
                }
                if (_monsterTimer <= 0)
                {
                    _monsterTimer += MonsterAttackSeconds;
                    MonsterTurn();
                }
            }
        }

        /// <summary>Seconds of combat time until a buff or cooldown changes (keeps active skills responsive).</summary>
        double NextActiveSkillEvent()
        {
            double next = double.MaxValue;
            foreach (var kv in _cooldowns) if (kv.Value > 0 && kv.Value < next) next = kv.Value;
            foreach (var kv in _buffs) if (kv.Value > 0 && kv.Value < next) next = kv.Value;
            return next < 0.05 ? 0.05 : next;
        }

        void Regenerate(double seconds)
        {
            TickActiveSkills(seconds);

            _regen += seconds * HpRegenPerSecond;
            if (_regen >= 1)
            {
                int whole = (int)_regen;
                _regen -= whole;
                PlayerHp = Math.Min(MaxHitpoints, PlayerHp + whole);
            }

            if (!MonsterAlive || CombatTarget == null) return;
            var regen = CombatTarget.FindAbility(MonsterAbilityKind.Regenerate);
            if (regen == null) return;
            if (_regenBlocked > 0)
            {
                _regenBlocked -= seconds;
                return;
            }
            _monsterRegen += seconds * regen.Value;
            if (_monsterRegen < 1) return;
            int heal = (int)_monsterRegen;
            _monsterRegen -= heal;
            MonsterHp = Math.Min(CombatTarget.Hitpoints, MonsterHp + heal);
        }

        void TickPoison(double seconds)
        {
            if (!IsPoisoned) return;
            _poisonLeft -= seconds;
            _poisonTick -= seconds;
            if (_poisonTick > 0) return;
            _poisonTick += PoisonTickSeconds;
            int dmg = Math.Max(1, Dice.Roll(_rng, _poisonDiceCount, _poisonDiceSides));
            TakeDamage(dmg, "Poison burns you for " + dmg + ".", "the poison");
        }

        /// <summary>A saving throw: d20 + ability modifier + Defense proficiency vs DC. Natural 20 always saves.</summary>
        bool PlayerSave(Ability ability, int dc, out int total)
        {
            int roll = _rng.Next(1, 21);
            total = roll + SaveBonus(ability);
            return roll == 20 || (roll != 1 && total >= dc);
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
            if (style == CombatStyle.Ranged && !SpendArrow())
            {
                StopCombat("You've run out of arrows. You retreat.");
                return;
            }

            if (style == CombatStyle.Magic)
            {
                CastSpell();
                return;
            }

            bool power = style == CombatStyle.Melee && _powerStrikeReady;
            _powerStrikeReady = false;
            WeaponAttack(style, power ? "Power Strike: " : "", power);
        }

        /// <summary>One weapon attack roll. Power Strike adds +5 to hit and rolls the damage dice twice.</summary>
        void WeaponAttack(CombatStyle style, string prefix, bool power)
        {
            if (!MonsterAlive) return;
            var w = Weapon;
            int count = w != null && w.Style == style ? w.DiceCount : 1;
            int sides = w != null && w.Style == style ? w.DiceSides : 2;
            if (count <= 0) { count = 1; sides = 2; }

            bool crit;
            int roll;
            int bonus = ToHit(style) + (power ? 5 : 0) + (IsActive(ActiveSkills.WarCry) ? 2 : 0);
            if (!RollAttack(bonus, CombatTarget.ArmorClass, out crit, out roll))
            {
                Log(prefix + "You miss the " + CombatTarget.Name + " (" + roll + "+" + bonus + " vs AC " + CombatTarget.ArmorClass + ").");
                return;
            }
            int dice = Dice.Roll(_rng, count, sides);
            if (power) dice += Dice.Roll(_rng, count, sides);
            int damage = Math.Max(1, dice + DamageBonus(style));
            if (crit) damage = (int)Math.Round(damage * CritDamage);
            damage = Math.Max(1, (int)Math.Round(damage * StyleMultiplier(style) * DamageMultiplier));
            Log(prefix + (crit ? "CRITICAL! " : "") + "You hit the " + CombatTarget.Name + " for " + damage
                + " (" + roll + "+" + bonus + " vs AC " + CombatTarget.ArmorClass + ").");
            DealDamage(style, damage);
        }

        /// <summary>Uses one arrow (a quarter are recovered). False if the quiver is empty.</summary>
        bool SpendArrow()
        {
            var ammo = Equipment.GetStack(EquipSlot.Ammo);
            if (ammo.IsEmpty) return false;
            if (_rng.NextDouble() >= ArrowRecoverChance)
            {
                int left = ammo.count - 1;
                Equipment.Set(EquipSlot.Ammo, left > 0 ? new ItemStack(ammo.itemId, left) : ItemStack.Empty);
            }
            return true;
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

            int attackBonus = ToHit(CombatStyle.Magic) + (IsActive(ActiveSkills.WarCry) ? 2 : 0);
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

            total = (int)Math.Round(total * StyleMultiplier(CombatStyle.Magic) * DamageMultiplier);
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
            GiveCombatXp(style, dealt * XpPerDamage, false);

            if (Tree.Has(PassiveStat.KsVampiric) && dealt > 0)
                PlayerHp = Math.Min(MaxHitpoints, PlayerHp + Math.Max(1, (int)Math.Round(dealt * VampiricShare)));

            var regen = CombatTarget.FindAbility(MonsterAbilityKind.Regenerate);
            if (regen != null && regen.StopStyle == style && style != CombatStyle.None && dealt > 0)
            {
                if (_regenBlocked <= 0) Log("The " + CombatTarget.Name + " stops regenerating!");
                _regenBlocked = regen.Seconds;
            }

            if (MonsterHp <= 0)
            {
                KillMonster();
            }
            else
            {
                var enrage = CombatTarget.FindAbility(MonsterAbilityKind.Enrage);
                if (enrage != null && !MonsterEnraged && MonsterHp <= CombatTarget.Hitpoints * enrage.Value)
                {
                    MonsterEnraged = true;
                    Log(enrage.Name + "! The " + CombatTarget.Name + " becomes enraged.");
                }
            }
            Touch();
        }

        void AwardCombatXp(SkillId skill, double baseXp)
        {
            double xp = baseXp * (XpMultiplier + Passive(PassiveStat.CombatXpPct));
            int levels = Skills.AddXp(skill, xp);
            XpGained?.Invoke(skill, xp);
            if (levels > 0)
            {
                Tree.AddPoints(levels);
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
            _respawnTimer = m.RespawnSeconds;
            MonsterEnraged = false;
            int k;
            _kills.TryGetValue(m.Id, out k);
            _kills[m.Id] = k + 1;

            PlayerHp = Math.Min(MaxHitpoints, PlayerHp + (int)Math.Ceiling(MaxHitpoints * (HealOnKill + Passive(PassiveStat.HealOnKill))));
            int gold = (int)Math.Round(_rng.Next(m.GoldMin, m.GoldMax + 1) * (1 + Passive(PassiveStat.GoldFind)));
            Gold += gold;
            var loot = new List<string> { gold + " gold" };
            double luck = Math.Max(0.5, 1 + 0.1 * Mod(Ability.Luck) + Passive(PassiveStat.DropChance));
            foreach (var d in m.Drops)
            {
                if (_rng.NextDouble() >= d.Chance * luck) continue;
                int amount = _rng.Next(d.Min, d.Max + 1);
                Store(d.ItemId, amount, null);
                var def = Def(d.ItemId);
                loot.Add(amount + " x " + (def != null ? def.Name : d.ItemId));
            }
            Log("The " + m.Name + " is defeated! Loot: " + string.Join(", ", loot) + ".");
            if (m.IsBoss) Say(m.Name + " is defeated! Loot: " + string.Join(", ", loot) + ".");
            CheckQuestProgress();
        }

        /// <summary>The monster's turn: one attack, or several with Multiattack.</summary>
        void MonsterTurn()
        {
            var multi = CombatTarget.FindAbility(MonsterAbilityKind.Multiattack);
            int attacks = multi != null ? Math.Max(1, (int)multi.Value) : 1;
            for (int i = 0; i < attacks && InCombat && MonsterAlive; i++) MonsterAttack();
        }

        void MonsterAttack()
        {
            var m = CombatTarget;
            if (_rng.NextDouble() < Evasion)
            {
                Log("You dodge the " + m.Name + "'s attack.");
                return;
            }
            int toHit = m.ToHit - (IsActive(ActiveSkills.WarCry) ? 2 : 0);
            int roll = _rng.Next(1, 21);
            bool crit = roll == 20;
            if (roll == 1 || (!crit && roll + toHit < ArmorClass))
            {
                Log("The " + m.Name + " misses you (" + roll + "+" + toHit + " vs your AC " + ArmorClass + ").");
                return;
            }
            int damage = Dice.Roll(_rng, m.DiceCount, m.DiceSides) + m.DamageBonus;
            if (crit) damage += Dice.Roll(_rng, m.DiceCount, m.DiceSides);
            if (MonsterEnraged) damage = (int)Math.Round(damage * 1.5);
            damage = Math.Max(1, (int)Math.Round(damage * (1 - DamageReduction)));
            int taken = TakeDamage(damage, (crit ? "CRITICAL! " : "") + "The " + m.Name + " hits you for " + damage + ".", "the " + m.Name);
            if (!InCombat) return;

            var drain = m.FindAbility(MonsterAbilityKind.Drain);
            if (drain != null && taken > 0)
            {
                int heal = Math.Max(1, (int)Math.Round(taken * drain.Value));
                MonsterHp = Math.Min(m.Hitpoints, MonsterHp + heal);
                Log(drain.Name + ": the " + m.Name + " heals " + heal + ".");
            }
            var poison = m.FindAbility(MonsterAbilityKind.Poison);
            if (poison != null && _rng.NextDouble() < poison.Chance)
            {
                int save;
                if (PlayerSave(poison.Save, poison.DC, out save))
                    Log("You resist the " + poison.Name.ToLowerInvariant() + " (" + AbilityInfo.ShortName(poison.Save) + " save " + save + " vs DC " + poison.DC + ").");
                else
                {
                    if (!IsPoisoned) _poisonTick = PoisonTickSeconds;
                    _poisonLeft = poison.Seconds;
                    _poisonDiceCount = poison.DiceCount;
                    _poisonDiceSides = poison.DiceSides;
                    Log(poison.Name + ": you are poisoned (" + AbilityInfo.ShortName(poison.Save) + " save " + save + " vs DC " + poison.DC + ").");
                }
            }
            var stun = m.FindAbility(MonsterAbilityKind.Stun);
            if (stun != null && _rng.NextDouble() < stun.Chance)
            {
                int save;
                if (Tree.Has(PassiveStat.KsUnwavering))
                    Log(stun.Name + " has no effect: your stance is unwavering.");
                else if (PlayerSave(stun.Save, stun.DC, out save))
                    Log("You shrug off the " + stun.Name.ToLowerInvariant() + " (" + AbilityInfo.ShortName(stun.Save) + " save " + save + " vs DC " + stun.DC + ").");
                else
                {
                    _playerTimer += stun.Seconds;
                    Log(stun.Name + ": you are stunned for " + stun.Seconds + "s (" + AbilityInfo.ShortName(stun.Save) + " save " + save + " vs DC " + stun.DC + ").");
                }
            }
        }

        void BreathAttack(MonsterAbility breath)
        {
            int damage = Dice.Roll(_rng, breath.DiceCount, breath.DiceSides);
            int save;
            bool saved = PlayerSave(breath.Save, breath.DC, out save);
            if (saved) damage /= 2;
            damage = Math.Max(1, (int)Math.Round(damage * (1 - DamageReduction)));
            TakeDamage(damage, breath.Name + "! You take " + damage + " (" + AbilityInfo.ShortName(breath.Save) + " save " + save
                               + " vs DC " + breath.DC + (saved ? ", half" : ", failed") + ").", "the " + CombatTarget.Name);
        }

        /// <summary>Applies damage to you (through Mana Shield), eats food if needed, and handles defeat. Returns HP lost.</summary>
        int TakeDamage(int damage, string logLine, string source)
        {
            if (IsActive(ActiveSkills.ManaShield) && Mana >= 1)
            {
                int absorbed = (int)Math.Min(damage, Math.Floor(Mana));
                Mana -= absorbed;
                damage -= absorbed;
                logLine += " (Mana Shield absorbs " + absorbed + ")";
            }
            PlayerHp -= damage;
            Log(logLine);
            UseLowHealthSkills();
            TryAutoEat();
            if (PlayerHp <= 0)
            {
                PlayerHp = 0;
                StopCombat("You were defeated by " + source + "! You stagger back to safety. (Nothing was lost.)");
            }
            Touch();
            return damage;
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
            save.meleeStance = _stances[(int)CombatStyle.Melee];
            save.rangedStance = _stances[(int)CombatStyle.Ranged];
            save.magicStance = _stances[(int)CombatStyle.Magic];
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
            SetStanceQuiet(CombatStyle.Melee, save.meleeStance);
            SetStanceQuiet(CombatStyle.Ranged, save.rangedStance);
            SetStanceQuiet(CombatStyle.Magic, save.magicStance);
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
            string locked;
            if (CombatTarget != null && !IsUnlocked(CombatTarget, out locked)) CombatTarget = null;
            if (CombatTarget != null)
            {
                CurrentActivity = null;
                SpawnMonster();
                _playerTimer = PlayerAttackSeconds;
            }
        }
    }
}
