using System;
using System.Collections.Generic;
using Emberfall.Core;
using UnityEngine;
using UnityEngine.UIElements;

namespace Emberfall.UI
{
    /// <summary>
    /// Path of Exile-style passive tree: a pannable, zoomable canvas. Links are drawn with Painter2D;
    /// nodes are small round elements on top. Drag to pan, scroll to zoom, hover to inspect,
    /// click to allocate (the whole path if needed), right-click to refund.
    /// </summary>
    public sealed class PassiveTreeView : VisualElement
    {
        public const float Unit = 64f;
        const float Extent = 8.6f;      // tree units from centre to edge of the canvas
        const float MinZoom = 0.25f;
        const float MaxZoom = 1.8f;

        readonly EmberfallGame _game;
        readonly VisualElement _canvas;
        readonly LinkLayer _links;
        readonly Dictionary<string, VisualElement> _nodes = new Dictionary<string, VisualElement>();

        float _zoom = 0.85f;
        Vector2 _pan;
        bool _dragging;
        bool _dragMoved;
        Vector2 _dragStart;
        Vector2 _panStart;
        bool _centred;

        string _hovered;
        readonly HashSet<string> _previewPath = new HashSet<string>();

        public event Action<string> NodeHovered;
        public event Action<string> NodeClicked;
        public event Action<string> NodeRightClicked;

        static float CanvasSize => Extent * 2 * Unit;

        public PassiveTreeView(EmberfallGame game)
        {
            _game = game;
            AddToClassList("tree-viewport-inner");
            style.flexGrow = 1;
            style.overflow = Overflow.Hidden;

            _canvas = new VisualElement { pickingMode = PickingMode.Position };
            _canvas.AddToClassList("tree-canvas");
            _canvas.style.position = Position.Absolute;
            _canvas.style.width = CanvasSize;
            _canvas.style.height = CanvasSize;
            _canvas.style.transformOrigin = new TransformOrigin(0, 0);
            Add(_canvas);

            _links = new LinkLayer(this);
            _links.style.position = Position.Absolute;
            _links.style.left = 0;
            _links.style.top = 0;
            _links.style.width = CanvasSize;
            _links.style.height = CanvasSize;
            _canvas.Add(_links);

            foreach (var node in game.Content.Tree.All) _canvas.Add(MakeNode(node));

            RegisterCallback<PointerDownEvent>(OnPointerDown);
            RegisterCallback<PointerMoveEvent>(OnPointerMove);
            RegisterCallback<PointerUpEvent>(OnPointerUp);
            RegisterCallback<WheelEvent>(OnWheel);
            RegisterCallback<GeometryChangedEvent>(_ =>
            {
                if (_centred || layout.width < 1) return;
                _centred = true;
                Centre();
            });
        }

        public string Hovered => _hovered;

        static Vector2 ToCanvas(PassiveNode n) => new Vector2((float)(n.X + Extent) * Unit, (float)(n.Y + Extent) * Unit);

        static float NodeSize(PassiveNodeKind kind)
        {
            switch (kind)
            {
                case PassiveNodeKind.Start: return 34f;
                case PassiveNodeKind.Notable: return 28f;
                case PassiveNodeKind.Skill: return 28f;
                case PassiveNodeKind.Keystone: return 40f;
                default: return 18f;
            }
        }

        VisualElement MakeNode(PassiveNode n)
        {
            var el = new VisualElement();
            el.AddToClassList("tree-node");
            el.AddToClassList("tree-node--" + n.Kind.ToString().ToLowerInvariant());
            el.AddToClassList("tree-branch--" + (n.Branch ?? "start"));
            float size = NodeSize(n.Kind);
            var p = ToCanvas(n);
            el.style.position = Position.Absolute;
            el.style.width = size;
            el.style.height = size;
            el.style.left = p.x - size / 2;
            el.style.top = p.y - size / 2;

            if (n.Kind != PassiveNodeKind.Skill)
            {
                // Round nodes; skill nodes stay as rotated squares (diamonds).
                el.style.borderTopLeftRadius = size / 2;
                el.style.borderTopRightRadius = size / 2;
                el.style.borderBottomLeftRadius = size / 2;
                el.style.borderBottomRightRadius = size / 2;
            }

            var id = n.Id;
            el.RegisterCallback<PointerEnterEvent>(_ => SetHovered(id));
            el.RegisterCallback<PointerLeaveEvent>(_ =>
            {
                if (_hovered == id) SetHovered(null);
            });
            el.RegisterCallback<PointerUpEvent>(evt =>
            {
                bool moved = _dragMoved;
                _dragging = false;
                if (moved) return;
                if (evt.button == 1) NodeRightClicked?.Invoke(id);
                else if (evt.button == 0) NodeClicked?.Invoke(id);
                evt.StopPropagation();
            });
            _nodes[id] = el;
            return el;
        }

        void SetHovered(string id)
        {
            _hovered = id;
            _previewPath.Clear();
            if (id != null && !_game.Tree.IsAllocated(id))
                foreach (var p in _game.Tree.PathTo(id)) _previewPath.Add(p);
            Refresh();
            NodeHovered?.Invoke(id);
        }

        /// <summary>Restyles nodes and redraws links for the current allocation.</summary>
        public void Refresh()
        {
            var tree = _game.Tree;
            foreach (var kv in _nodes)
            {
                bool allocated = tree.IsAllocated(kv.Key);
                bool reachable = !allocated && tree.IsReachable(kv.Key);
                kv.Value.EnableInClassList("tree-node--allocated", allocated);
                kv.Value.EnableInClassList("tree-node--reachable", reachable);
                kv.Value.EnableInClassList("tree-node--path", _previewPath.Contains(kv.Key));
                kv.Value.EnableInClassList("tree-node--hovered", kv.Key == _hovered);
            }
            _links.MarkDirtyRepaint();
        }

        // ------------------------------------------------------------------ pan and zoom

        public void Centre()
        {
            _zoom = Mathf.Clamp(Mathf.Min(layout.width, layout.height) / (CanvasSize * 0.9f), MinZoom, 1.1f);
            _pan = new Vector2(layout.width / 2 - CanvasSize / 2 * _zoom, layout.height / 2 - CanvasSize / 2 * _zoom);
            Apply();
        }

        public void ZoomBy(float factor) => ZoomAround(factor, new Vector2(layout.width / 2, layout.height / 2));

        void ZoomAround(float factor, Vector2 pivot)
        {
            float next = Mathf.Clamp(_zoom * factor, MinZoom, MaxZoom);
            // Keep the canvas point under the pivot fixed.
            var canvasPoint = (pivot - _pan) / _zoom;
            _zoom = next;
            _pan = pivot - canvasPoint * _zoom;
            Apply();
        }

        void Apply()
        {
            _canvas.style.left = _pan.x;
            _canvas.style.top = _pan.y;
            _canvas.style.scale = new Scale(new Vector3(_zoom, _zoom, 1));
        }

        void OnWheel(WheelEvent evt)
        {
            ZoomAround(evt.delta.y > 0 ? 0.9f : 1.1f, this.WorldToLocal(evt.mousePosition));
            evt.StopPropagation();
        }

        void OnPointerDown(PointerDownEvent evt)
        {
            if (evt.button != 0 && evt.button != 2) return;
            _dragging = true;
            _dragMoved = false;
            _dragStart = new Vector2(evt.position.x, evt.position.y);
            _panStart = _pan;
        }

        void OnPointerMove(PointerMoveEvent evt)
        {
            if (!_dragging) return;
            var delta = new Vector2(evt.position.x, evt.position.y) - _dragStart;
            if (!_dragMoved && delta.sqrMagnitude < 16f) return;
            if (!_dragMoved) this.CapturePointer(evt.pointerId);
            _dragMoved = true;
            _pan = _panStart + delta;
            Apply();
        }

        void OnPointerUp(PointerUpEvent evt)
        {
            if (!_dragging) return;
            _dragging = false;
            if (this.HasPointerCapture(evt.pointerId)) this.ReleasePointer(evt.pointerId);
            if (!_dragMoved) return;
            evt.StopPropagation();
        }

        // ------------------------------------------------------------------ links

        sealed class LinkLayer : VisualElement
        {
            readonly PassiveTreeView _owner;

            static Color Dim => new Color(0.42f, 0.36f, 0.30f, 0.55f);
            static Color Allocated => new Color(1f, 0.68f, 0.28f, 1f);
            static Color Reachable => new Color(0.85f, 0.72f, 0.5f, 0.85f);
            static Color Path => new Color(0.55f, 0.85f, 1f, 0.95f);

            public LinkLayer(PassiveTreeView owner)
            {
                _owner = owner;
                pickingMode = PickingMode.Ignore;
                generateVisualContent += Draw;
            }

            void Draw(MeshGenerationContext ctx)
            {
                var def = _owner._game.Content.Tree;
                var tree = _owner._game.Tree;
                var p = ctx.painter2D;
                p.lineCap = LineCap.Round;

                foreach (var n in def.All)
                {
                    foreach (var linkId in n.Links)
                    {
                        if (string.CompareOrdinal(n.Id, linkId) > 0) continue;   // draw each link once
                        var other = def.Get(linkId);
                        bool a = tree.IsAllocated(n.Id), b = tree.IsAllocated(linkId);
                        bool pathA = _owner._previewPath.Contains(n.Id) || a;
                        bool pathB = _owner._previewPath.Contains(linkId) || b;
                        if (a && b) { p.strokeColor = Allocated; p.lineWidth = 5f; }
                        else if (_owner._previewPath.Count > 0 && pathA && pathB) { p.strokeColor = Path; p.lineWidth = 4f; }
                        else if (a || b) { p.strokeColor = Reachable; p.lineWidth = 3f; }
                        else { p.strokeColor = Dim; p.lineWidth = 2.5f; }
                        p.BeginPath();
                        p.MoveTo(ToCanvas(n));
                        p.LineTo(ToCanvas(other));
                        p.Stroke();
                    }
                }
            }
        }
    }
}
