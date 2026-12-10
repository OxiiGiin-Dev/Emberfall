using System;
using Emberfall.Core;
using Emberfall.UI;
using Unity.Scripting.LifecycleManagement;
using UnityEngine;
using UnityEngine.UIElements;

namespace Emberfall
{
    /// <summary>Owns the simulation, ticks it every frame, autosaves, and drives the UI.</summary>
    [RequireComponent(typeof(UIDocument))]
    [AutoStaticsCleanup]
    public sealed partial class GameController : MonoBehaviour
    {
        const float AutosaveInterval = 30f;

        public static GameController Instance { get; private set; }

        public EmberfallGame Game { get; private set; }

        GameUI _ui;
        float _autosaveTimer;
        string _offlineSummary;

        void Awake()
        {
            Instance = this;
            Game = new EmberfallGame(GameContent.Create());

            var save = SaveStore.Load();
            if (save != null)
            {
                Game.Load(save);
                double away = (DateTime.UtcNow - new DateTime(save.savedUtcTicks, DateTimeKind.Utc)).TotalSeconds;
                _offlineSummary = Game.ApplyOfflineProgress(away);
            }
            else
            {
                Game.NewGame();
            }
        }

        void Start()
        {
            var doc = GetComponent<UIDocument>();
            _ui = new GameUI(doc.rootVisualElement, Game, this);
            if (_offlineSummary != null) _ui.Log(_offlineSummary);
            if (Game.LoadNotice != null) _ui.Log(Game.LoadNotice);
            if (!Game.Character.CreationComplete)
            {
                _ui.ShowTab(GameUI.Tab.Character);
                _ui.Log("Spend your ability points on the Character tab and confirm your character, then pick a skill to train.");
            }
        }

        void Update()
        {
            Game.Tick(Time.unscaledDeltaTime);
            _ui?.Refresh();

            _autosaveTimer += Time.unscaledDeltaTime;
            if (_autosaveTimer >= AutosaveInterval)
            {
                _autosaveTimer = 0f;
                Save();
            }
        }

        public void Save()
        {
            SaveStore.Save(Game.ToSave(DateTime.UtcNow));
        }

        public void ResetSave()
        {
            SaveStore.Delete();
            Game.NewGame();
            Save();
        }

        void OnApplicationPause(bool paused)
        {
            if (paused) Save();
        }

        void OnApplicationQuit()
        {
            Save();
        }

        void OnDestroy()
        {
            _ui?.Dispose();
            if (Instance == this) Instance = null;
        }
    }
}
