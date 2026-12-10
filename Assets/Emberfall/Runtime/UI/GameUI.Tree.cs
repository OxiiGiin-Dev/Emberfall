using System;
using System.Collections.Generic;
using System.Text;
using Emberfall.Core;
using UnityEngine.UIElements;

namespace Emberfall.UI
{
    /// <summary>The Skill tree tab: the Path of Exile-style passive tree, node details, totals and prestige.</summary>
    public sealed partial class GameUI
    {
        PassiveTreeView _treeView;
        Label _treePointsLabel;
        Label _treeNodeTitle;
        Label _treeNodeBody;
        Button _treeAllocateButton;
        Button _treeRefundButton;
        Button _treeResetButton;
        Label _treeTotals;
        string _treeSelected;
        bool _confirmTreeReset;

        void BuildTree()
        {
            _treePointsLabel = _root.Q<Label>("talentPointsLabel");
            _treeNodeTitle = _root.Q<Label>("treeNodeTitle");
            _treeNodeBody = _root.Q<Label>("treeNodeBody");
            _treeAllocateButton = _root.Q<Button>("treeAllocateButton");
            _treeRefundButton = _root.Q<Button>("treeRefundButton");
            _treeResetButton = _root.Q<Button>("treeResetButton");
            _treeTotals = _root.Q<Label>("treeTotals");

            _treeView = new PassiveTreeView(_game);
            _root.Q<VisualElement>("treeViewport").Add(_treeView);
            _treeView.NodeHovered += id => ShowTreeNode(id ?? _treeSelected);
            _treeView.NodeClicked += id =>
            {
                _treeSelected = id;
                if (!_game.Tree.IsAllocated(id)) _game.AllocatePassive(id);
                ShowTreeNode(id);
            };
            _treeView.NodeRightClicked += id =>
            {
                _treeSelected = id;
                if (_game.Tree.IsAllocated(id)) _game.RefundPassive(id);
                ShowTreeNode(id);
            };

            _treeAllocateButton.clicked += () =>
            {
                if (_treeSelected != null) _game.AllocatePassive(_treeSelected);
            };
            _treeRefundButton.clicked += () =>
            {
                if (_treeSelected != null) _game.RefundPassive(_treeSelected);
            };
            _root.Q<Button>("treeCenterButton").clicked += () => _treeView.Centre();
            _root.Q<Button>("treeZoomIn").clicked += () => _treeView.ZoomBy(1.2f);
            _root.Q<Button>("treeZoomOut").clicked += () => _treeView.ZoomBy(1 / 1.2f);
            _treeResetButton.clicked += OnTreeResetClicked;
            ShowTreeNode(null);
        }

        void OnTreeResetClicked()
        {
            if (_game.Tree.AllocatedCount == 0) return;
            if (!_confirmTreeReset)
            {
                _confirmTreeReset = true;
                _treeResetButton.text = "Click again: " + _game.ResetTreeCost.ToString("N0") + " gold";
                _treeResetButton.schedule.Execute(() =>
                {
                    _confirmTreeReset = false;
                    _seenRevision = -1;
                }).StartingIn(5000);
                return;
            }
            _confirmTreeReset = false;
            _game.ResetTree();
        }

        void RefreshTree()
        {
            var tree = _game.Tree;
            _treePointsLabel.text = tree.Points + " skill point" + (tree.Points == 1 ? "" : "s") + " unspent  ·  "
                                    + tree.AllocatedCount + " nodes allocated";
            if (!_confirmTreeReset) _treeResetButton.text = "Reset tree";
            _treeResetButton.SetEnabled(tree.AllocatedCount > 0);
            _treeView.Refresh();
            ShowTreeNode(_treeView.Hovered ?? _treeSelected);
            _treeTotals.text = TreeTotalsText();
        }

        void ShowTreeNode(string id)
        {
            var node = _game.Content.Tree.Get(id);
            if (node == null)
            {
                _treeNodeTitle.text = "Passive tree";
                _treeNodeBody.text = "Every skill level-up gives 1 skill point. Spend them on nodes connected to your tree, "
                                     + "starting from the centre.\n\nHover a node to see it. Click to allocate it: if it isn't connected yet, "
                                     + "the cheapest path to it is taken too. Right-click to refund (costs " + _game.RefundCost + " gold).\n\n"
                                     + "Small nodes cost 1, notables 3, active skills 4, keystones 6. Drag to pan, scroll to zoom.";
                _treeAllocateButton.EnableInClassList("hidden", true);
                _treeRefundButton.EnableInClassList("hidden", true);
                return;
            }

            var tree = _game.Tree;
            bool allocated = tree.IsAllocated(node.Id);
            _treeNodeTitle.text = node.Name;

            var sb = new StringBuilder();
            sb.Append(KindName(node.Kind));
            if (node.Kind != PassiveNodeKind.Start) sb.Append("  ·  ").Append(node.Cost).Append(" point").Append(node.Cost > 1 ? "s" : "");
            sb.Append('\n');
            foreach (var mod in node.Mods) sb.Append('\n').Append(PassiveStats.Describe(mod.Stat, mod.Value));
            if (node.ActiveSkillId != null)
            {
                var skill = ActiveSkills.Get(node.ActiveSkillId);
                sb.Append("\nUnlocks the active skill ").Append(skill.Name).Append(": ").Append(skill.Description)
                  .Append(" Cooldown ").Append(skill.Cooldown).Append("s.");
            }
            if (node.Kind == PassiveNodeKind.Start) sb.Append("\nWhere every path begins.");
            sb.Append("\n\n");

            if (allocated)
            {
                sb.Append(node.Kind == PassiveNodeKind.Start ? "Always allocated." : "Allocated.");
            }
            else
            {
                var path = tree.PathTo(node.Id);
                int cost = tree.PathCost(path);
                if (path.Count == 0) sb.Append("Can't be reached.");
                else if (path.Count == 1) sb.Append("Connected. Costs ").Append(cost).Append('.');
                else sb.Append("Not connected: allocating takes ").Append(path.Count).Append(" nodes for ").Append(cost).Append(" points.");
                if (cost > tree.Points) sb.Append(" You have ").Append(tree.Points).Append('.');
            }
            _treeNodeBody.text = sb.ToString();

            bool canRefund = allocated && tree.CanRefund(node.Id);
            _treeAllocateButton.EnableInClassList("hidden", allocated);
            _treeAllocateButton.text = "Allocate";
            _treeAllocateButton.SetEnabled(!allocated && tree.PathCost(tree.PathTo(node.Id)) <= tree.Points && tree.PathTo(node.Id).Count > 0);
            _treeRefundButton.EnableInClassList("hidden", !allocated || node.Kind == PassiveNodeKind.Start);
            _treeRefundButton.text = "Refund (" + _game.RefundCost + " gold)";
            _treeRefundButton.SetEnabled(canRefund && _game.Gold >= _game.RefundCost);
        }

        static string KindName(PassiveNodeKind kind)
        {
            switch (kind)
            {
                case PassiveNodeKind.Start: return "Starting point";
                case PassiveNodeKind.Notable: return "Notable passive";
                case PassiveNodeKind.Skill: return "Active skill";
                case PassiveNodeKind.Keystone: return "Keystone";
                default: return "Passive";
            }
        }

        string TreeTotalsText()
        {
            var sb = new StringBuilder();
            for (int i = 0; i < PassiveStats.Count; i++)
            {
                var stat = (PassiveStat)i;
                double v = _game.Tree.Value(stat);
                if (Math.Abs(v) < 1e-9) continue;
                if (sb.Length > 0) sb.Append('\n');
                sb.Append(PassiveStats.IsKeystone(stat) ? "Keystone: " : "").Append(PassiveStats.Describe(stat, v));
            }
            var skills = new List<string>();
            foreach (var s in _game.UnlockedActiveSkills) skills.Add(s.Name);
            if (skills.Count > 0) sb.Append(sb.Length > 0 ? "\n" : "").Append("Active skills: ").Append(string.Join(", ", skills));
            return sb.Length > 0 ? sb.ToString() : "Nothing yet. Start from the centre.";
        }
    }
}
