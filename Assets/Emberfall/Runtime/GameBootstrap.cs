using UnityEngine;
using UnityEngine.UIElements;

namespace Emberfall
{
    /// <summary>
    /// Builds the game when Play starts, so no scene wiring is needed: press Play in any scene.
    /// Creates a UIDocument with runtime PanelSettings and the main UXML from Resources.
    /// </summary>
    public static class GameBootstrap
    {
        const string MainLayout = "EmberfallMain";
        const string Theme = "EmberfallTheme";

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Boot()
        {
            if (GameController.Instance != null) return;

            var layout = Resources.Load<VisualTreeAsset>(MainLayout);
            if (layout == null)
            {
                Debug.LogError("[Emberfall] Missing Resources/" + MainLayout + ".uxml");
                return;
            }

            var panel = ScriptableObject.CreateInstance<PanelSettings>();
            panel.name = "Emberfall Panel";
            panel.themeStyleSheet = Resources.Load<ThemeStyleSheet>(Theme);
            panel.scaleMode = PanelScaleMode.ScaleWithScreenSize;
            panel.referenceResolution = new Vector2Int(1600, 900);
            panel.screenMatchMode = PanelScreenMatchMode.MatchWidthOrHeight;
            panel.match = 0.5f;

            var go = new GameObject("Emberfall");
            go.SetActive(false);
            Object.DontDestroyOnLoad(go);

            var doc = go.AddComponent<UIDocument>();
            doc.panelSettings = panel;
            doc.visualTreeAsset = layout;
            go.AddComponent<GameController>();
            go.SetActive(true);
        }
    }
}
