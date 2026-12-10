using System;
using System.IO;
using Emberfall.Core;
using UnityEngine;

namespace Emberfall
{
    /// <summary>Reads and writes the save file as JSON in Application.persistentDataPath.</summary>
    public static class SaveStore
    {
        const string FileName = "emberfall_save.json";

        public static string FilePath => Path.Combine(Application.persistentDataPath, FileName);

        public static SaveData Load()
        {
            try
            {
                if (!File.Exists(FilePath)) return null;
                var json = File.ReadAllText(FilePath);
                return JsonUtility.FromJson<SaveData>(json);
            }
            catch (Exception e)
            {
                Debug.LogWarning("[Emberfall] Could not read save, starting fresh: " + e.Message);
                return null;
            }
        }

        public static void Save(SaveData data)
        {
            try
            {
                var json = JsonUtility.ToJson(data, true);
                var temp = FilePath + ".tmp";
                File.WriteAllText(temp, json);
                if (File.Exists(FilePath)) File.Delete(FilePath);
                File.Move(temp, FilePath);
            }
            catch (Exception e)
            {
                Debug.LogWarning("[Emberfall] Save failed: " + e.Message);
            }
        }

        public static void Delete()
        {
            if (File.Exists(FilePath)) File.Delete(FilePath);
        }
    }
}
