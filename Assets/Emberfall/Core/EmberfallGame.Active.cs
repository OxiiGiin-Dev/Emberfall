using System;
using System.Collections.Generic;

namespace Emberfall.Core
{
    /// <summary>
    /// Active skills unlocked on the passive tree. Idle-friendly: each one fires automatically when it's useful
    /// (toggle per skill), and can also be used by hand.
    /// </summary>
    public sealed partial class EmberfallGame
    {
        public const double SecondWindThreshold = 0.4;
        public const double SecondWindHeal = 0.35;

        readonly Dictionary<string, double> _cooldowns = new Dictionary<string, double>();
        readonly Dictionary<string, double> _buffs = new Dictionary<string, double>();
        readonly HashSet<string> _manualOnly = new HashSet<string>();

        /// <summary>True if the passive tree has this skill's node allocated.</summary>
        public bool HasActiveSkill(string id)
        {
            var node = Content.Tree.FindSkillNode(id);
            return node != null && Tree.IsAllocated(node.Id);
        }

        public IEnumerable<ActiveSkillDef> UnlockedActiveSkills
        {
            get
            {
                foreach (var id in ActiveSkills.Ids)
                    if (HasActiveSkill(id)) yield return ActiveSkills.Get(id);
            }
        }

        public bool IsActive(string id)
        {
            double t;
            return _buffs.TryGetValue(id, out t) && t > 0;
        }

        public double BuffLeft(string id)
        {
            double t;
            return _buffs.TryGetValue(id, out t) ? Math.Max(0, t) : 0;
        }

        public double CooldownLeft(string id)
        {
            double t;
            return _cooldowns.TryGetValue(id, out t) ? Math.Max(0, t) : 0;
        }

        public bool IsAutoUse(string id) => !_manualOnly.Contains(id);

        public void SetAutoUse(string id, bool auto)
        {
            if (auto) _manualOnly.Remove(id);
            else _manualOnly.Add(id);
            Touch();
        }

        public bool CanUseActiveSkill(string id, out string reason)
        {
            reason = null;
            var def = ActiveSkills.Get(id);
            if (def == null || !HasActiveSkill(id)) { reason = "Unlock it on the passive tree first."; return false; }
            if (CooldownLeft(id) > 0) { reason = def.Name + " is ready in " + Math.Ceiling(CooldownLeft(id)) + "s."; return false; }
            if (def.Style != CombatStyle.None && Style != def.Style)
            {
                reason = def.Name + " needs a " + CombatStyles.Name(def.Style).ToLowerInvariant() + " weapon.";
                return false;
            }
            switch (def.Trigger)
            {
                case ActiveSkillTrigger.Gathering:
                    if (CurrentActivity == null || !CurrentActivity.IsGathering) { reason = "Use it while gathering."; return false; }
                    return true;
                case ActiveSkillTrigger.Production:
                    if (CurrentActivity == null || CurrentActivity.IsGathering) { reason = "Use it while making things."; return false; }
                    return true;
                default:
                    if (!InCombat) { reason = "Use it in a fight."; return false; }
                    if (id == ActiveSkills.Volley && Equipment.IsEmpty(EquipSlot.Ammo)) { reason = "No arrows."; return false; }
                    if (id != ActiveSkills.SecondWind && !MonsterAlive) { reason = "Wait for the next monster."; return false; }
                    return true;
            }
        }

        /// <summary>Uses a skill by hand.</summary>
        public bool UseActiveSkill(string id)
        {
            string reason;
            if (!CanUseActiveSkill(id, out reason))
            {
                Say(reason);
                return false;
            }
            Activate(ActiveSkills.Get(id));
            Touch();
            return true;
        }

        void Activate(ActiveSkillDef def)
        {
            _cooldowns[def.Id] = def.Cooldown;
            if (def.Duration > 0) _buffs[def.Id] = def.Duration;

            switch (def.Id)
            {
                case ActiveSkills.PowerStrike:
                    _powerStrikeReady = true;
                    Log("You wind up a Power Strike.");
                    break;
                case ActiveSkills.Volley:
                    Log("You loose a Volley!");
                    for (int i = 0; i < 3 && InCombat && MonsterAlive; i++)
                    {
                        if (!SpendArrow()) break;
                        WeaponAttack(CombatStyle.Ranged, "Volley: ", false);
                    }
                    break;
                case ActiveSkills.SecondWind:
                    int heal = (int)Math.Ceiling(MaxHitpoints * SecondWindHeal);
                    PlayerHp = Math.Min(MaxHitpoints, PlayerHp + heal);
                    Log("Second Wind! You recover " + heal + " HP.");
                    break;
                case ActiveSkills.ArtisansFocus:
                case ActiveSkills.BountifulHarvest:
                    Say(def.Name + "! " + def.Description);
                    break;
                default:
                    Log(def.Name + "! " + def.Description);
                    break;
            }
        }

        void TickActiveSkills(double seconds)
        {
            if (_cooldowns.Count == 0 && _buffs.Count == 0) return;
            foreach (var key in new List<string>(_cooldowns.Keys))
            {
                double left = _cooldowns[key] - seconds;
                if (left <= 0) _cooldowns.Remove(key);
                else _cooldowns[key] = left;
            }
            foreach (var key in new List<string>(_buffs.Keys))
            {
                double left = _buffs[key] - seconds;
                if (left <= 0) _buffs.Remove(key);
                else _buffs[key] = left;
            }
        }

        /// <summary>Auto-uses combat skills that are ready. Second Wind waits for low health.</summary>
        void UseCombatSkills()
        {
            if (!InCombat) return;
            foreach (var id in ActiveSkills.Ids)
            {
                var def = ActiveSkills.Get(id);
                if (def.Trigger != ActiveSkillTrigger.InCombat || !IsAutoUse(id)) continue;
                if (id == ActiveSkills.PowerStrike && _powerStrikeReady) continue;
                string unused;
                if (CanUseActiveSkill(id, out unused)) Activate(def);
                if (!InCombat) return;
            }
            UseLowHealthSkills();
        }

        void UseLowHealthSkills()
        {
            if (!InCombat || PlayerHp <= 0 || PlayerHp >= MaxHitpoints * SecondWindThreshold) return;
            if (!IsAutoUse(ActiveSkills.SecondWind)) return;
            string unused;
            if (CanUseActiveSkill(ActiveSkills.SecondWind, out unused)) Activate(ActiveSkills.Get(ActiveSkills.SecondWind));
        }

        void UseSkillingSkills()
        {
            if (CurrentActivity == null) return;
            foreach (var id in new[] { ActiveSkills.ArtisansFocus, ActiveSkills.BountifulHarvest })
            {
                if (!IsAutoUse(id)) continue;
                string unused;
                if (CanUseActiveSkill(id, out unused)) Activate(ActiveSkills.Get(id));
            }
        }

        bool HasSkillingSkill => HasActiveSkill(ActiveSkills.ArtisansFocus) || HasActiveSkill(ActiveSkills.BountifulHarvest);

        /// <summary>Combat buffs end when the fight does. Cooldowns keep running.</summary>
        void EndCombatBuffs()
        {
            _powerStrikeReady = false;
            foreach (var id in new[] { ActiveSkills.ManaShield, ActiveSkills.HuntersMark, ActiveSkills.WarCry, ActiveSkills.Shadowstep })
                _buffs.Remove(id);
        }

        void ResetActiveSkills()
        {
            _cooldowns.Clear();
            _buffs.Clear();
            _powerStrikeReady = false;
        }

        void WriteActiveSkills(SaveData save)
        {
            save.manualSkills = new List<string>(_manualOnly);
        }

        void ReadActiveSkills(SaveData save)
        {
            ResetActiveSkills();
            _manualOnly.Clear();
            if (save.manualSkills != null)
                foreach (var id in save.manualSkills)
                    if (ActiveSkills.Get(id) != null) _manualOnly.Add(id);
        }
    }
}
