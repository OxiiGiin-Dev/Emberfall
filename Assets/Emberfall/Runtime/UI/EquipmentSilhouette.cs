using UnityEngine;
using UnityEngine.UIElements;

namespace Emberfall.UI
{
    /// <summary>A faint body outline drawn behind the worn-equipment slots, like a paper doll.</summary>
    public sealed class EquipmentSilhouette : VisualElement
    {
        static Color Fill => new Color(1f, 0.55f, 0.25f, 0.07f);

        public EquipmentSilhouette()
        {
            pickingMode = PickingMode.Ignore;
            generateVisualContent += Draw;
        }

        void Draw(MeshGenerationContext ctx)
        {
            float w = contentRect.width;
            float h = contentRect.height;
            if (w < 1f || h < 1f) return;

            var p = ctx.painter2D;
            p.fillColor = Fill;
            p.strokeColor = Fill;
            p.lineCap = LineCap.Round;
            p.lineJoin = LineJoin.Round;

            // Head
            p.BeginPath();
            p.Arc(new Vector2(w * 0.5f, h * 0.09f), w * 0.12f, Angle.Degrees(0f), Angle.Degrees(360f));
            p.Fill();

            // Torso
            p.BeginPath();
            p.MoveTo(new Vector2(w * 0.24f, h * 0.22f));
            p.LineTo(new Vector2(w * 0.76f, h * 0.22f));
            p.LineTo(new Vector2(w * 0.68f, h * 0.56f));
            p.LineTo(new Vector2(w * 0.32f, h * 0.56f));
            p.ClosePath();
            p.Fill();

            // Arms
            p.lineWidth = w * 0.11f;
            p.BeginPath();
            p.MoveTo(new Vector2(w * 0.26f, h * 0.25f));
            p.LineTo(new Vector2(w * 0.1f, h * 0.62f));
            p.Stroke();
            p.BeginPath();
            p.MoveTo(new Vector2(w * 0.74f, h * 0.25f));
            p.LineTo(new Vector2(w * 0.9f, h * 0.62f));
            p.Stroke();

            // Legs
            p.lineWidth = w * 0.13f;
            p.BeginPath();
            p.MoveTo(new Vector2(w * 0.41f, h * 0.56f));
            p.LineTo(new Vector2(w * 0.38f, h * 0.93f));
            p.Stroke();
            p.BeginPath();
            p.MoveTo(new Vector2(w * 0.59f, h * 0.56f));
            p.LineTo(new Vector2(w * 0.62f, h * 0.93f));
            p.Stroke();
        }
    }
}
