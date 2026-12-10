using UnityEngine;
using UnityEngine.UIElements;

namespace Emberfall.UI
{
    public enum SlotArea
    {
        None,
        Backpack,
        Bank,
        Equipment,
        Toolbelt
    }

    /// <summary>
    /// Identifies a slot in the UI. Index is the slot index, the EquipSlot for equipment or the ToolType for
    /// the toolbelt; -1 means "the area itself".
    /// </summary>
    public readonly struct SlotRef
    {
        public readonly SlotArea Area;
        public readonly int Index;

        public SlotRef(SlotArea area, int index)
        {
            Area = area;
            Index = index;
        }

        public static readonly SlotRef None = new SlotRef(SlotArea.None, -1);
    }

    /// <summary>
    /// Click-or-drag handling for an item slot. A press that moves less than a few pixels
    /// is a click; otherwise a ghost follows the pointer and the drop goes to the slot under it.
    /// Right-click opens the item's context menu.
    /// </summary>
    public sealed class SlotDragManipulator : PointerManipulator
    {
        const float DragThresholdSqr = 36f;

        readonly GameUI _ui;
        readonly SlotRef _slot;

        bool _pressed;
        bool _dragging;
        int _pointerId = -1;
        Vector2 _start;
        VisualElement _ghost;

        public SlotDragManipulator(GameUI ui, SlotRef slot)
        {
            _ui = ui;
            _slot = slot;
            activators.Add(new ManipulatorActivationFilter { button = MouseButton.LeftMouse });
        }

        protected override void RegisterCallbacksOnTarget()
        {
            target.RegisterCallback<PointerDownEvent>(OnPointerDown);
            target.RegisterCallback<PointerMoveEvent>(OnPointerMove);
            target.RegisterCallback<PointerUpEvent>(OnPointerUp);
            target.RegisterCallback<PointerCaptureOutEvent>(OnPointerCaptureOut);
        }

        protected override void UnregisterCallbacksFromTarget()
        {
            target.UnregisterCallback<PointerDownEvent>(OnPointerDown);
            target.UnregisterCallback<PointerMoveEvent>(OnPointerMove);
            target.UnregisterCallback<PointerUpEvent>(OnPointerUp);
            target.UnregisterCallback<PointerCaptureOutEvent>(OnPointerCaptureOut);
        }

        void OnPointerDown(PointerDownEvent evt)
        {
            if (evt.button == (int)MouseButton.RightMouse)
            {
                if (!_ui.IsEmpty(_slot)) _ui.ShowContextMenu(_slot, evt.position);
                evt.StopPropagation();
                return;
            }
            if (!CanStartManipulation(evt) || _ui.IsEmpty(_slot)) return;
            _pressed = true;
            _dragging = false;
            _pointerId = evt.pointerId;
            _start = evt.position;
            target.CapturePointer(_pointerId);
            evt.StopPropagation();
        }

        void OnPointerMove(PointerMoveEvent evt)
        {
            if (!_pressed || evt.pointerId != _pointerId || !target.HasPointerCapture(_pointerId)) return;
            Vector2 position = evt.position;
            if (!_dragging && (position - _start).sqrMagnitude > DragThresholdSqr)
            {
                _dragging = true;
                _ghost = _ui.CreateDragGhost(_slot);
                target.AddToClassList("slot--dragging");
            }
            if (_dragging && _ghost != null) _ui.MoveDragGhost(_ghost, position);
            evt.StopPropagation();
        }

        void OnPointerUp(PointerUpEvent evt)
        {
            if (!_pressed || evt.pointerId != _pointerId || !target.HasPointerCapture(_pointerId)) return;
            bool wasDragging = _dragging;
            Vector2 position = evt.position;
            target.ReleasePointer(_pointerId);
            Cleanup();

            if (wasDragging) _ui.HandleDrop(_slot, position);
            else _ui.HandleClick(_slot);
            evt.StopPropagation();
        }

        void OnPointerCaptureOut(PointerCaptureOutEvent evt)
        {
            Cleanup();
        }

        void Cleanup()
        {
            _pressed = false;
            _dragging = false;
            _pointerId = -1;
            target.RemoveFromClassList("slot--dragging");
            if (_ghost != null)
            {
                _ghost.RemoveFromHierarchy();
                _ghost = null;
            }
        }
    }
}
