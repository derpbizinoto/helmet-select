using System;
using System.IO;
using System.Text;
using Microsoft.Win32;

namespace HelmetSelect.Hotkeys
{
    /// <summary>The program's folder in %LocalAppData% (config.txt and log.txt) and the "Start with Windows" entry.</summary>
    internal static class Settings
    {
        public static readonly string Folder =
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Helmet Select Hotkeys");
        private static string ConfigFile => Path.Combine(Folder, "config.txt");

        public static bool Pt;
        public static bool On = true;

        public static void Load()
        {
            try
            {
                if (!File.Exists(ConfigFile)) return;
                foreach (var line in File.ReadAllLines(ConfigFile, Encoding.UTF8))
                {
                    int eq = line.IndexOf('=');
                    if (eq <= 0) continue;
                    string k = line.Substring(0, eq).Trim(), v = line.Substring(eq + 1).Trim();
                    if (k == "language") Pt = v == "pt";
                    if (k == "hotkeys") On = v != "off";
                }
            }
            catch (Exception ex) { Log.Write("config not read: " + ex.Message); }
        }

        public static void Save()
        {
            try
            {
                Directory.CreateDirectory(Folder);
                File.WriteAllText(ConfigFile, "language=" + (Pt ? "pt" : "en") + "\r\nhotkeys=" + (On ? "on" : "off") + "\r\n", Encoding.UTF8);
            }
            catch (Exception ex) { Log.Write("config not saved: " + ex.Message); }
        }

        // ---------- Start with Windows (current user only) ----------

        private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunName = "Helmet Select Hotkeys";
        public const string StartupArg = "--startup";

        private static string RunValue => "\"" + System.Windows.Forms.Application.ExecutablePath + "\" " + StartupArg;

        public static bool StartsWithWindows
        {
            get
            {
                try
                {
                    using (var k = Registry.CurrentUser.OpenSubKey(RunKey))
                        return k?.GetValue(RunName) is string;
                }
                catch { return false; }
            }
            set
            {
                try
                {
                    using (var k = Registry.CurrentUser.CreateSubKey(RunKey))
                    {
                        if (value) k.SetValue(RunName, RunValue);
                        else k.DeleteValue(RunName, false);
                    }
                }
                catch (Exception ex) { Log.Write("start with Windows not changed: " + ex.Message); }
            }
        }

        /// <summary>The entry points at another copy of the program (it was moved): point it here.</summary>
        public static void FixStartupPath()
        {
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(RunKey, true))
                {
                    if (k?.GetValue(RunName) is string v && v != RunValue) k.SetValue(RunName, RunValue);
                }
            }
            catch { }
        }
    }

    internal static class Log
    {
        private static readonly object Gate = new object();

        public static string FilePath => Path.Combine(Settings.Folder, "log.txt");

        public static void Write(string text)
        {
            lock (Gate)
            {
                try
                {
                    Directory.CreateDirectory(Settings.Folder);
                    var f = new FileInfo(FilePath);
                    if (f.Exists && f.Length > 512 * 1024) f.Delete();
                    File.AppendAllText(FilePath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + text + "\r\n", Encoding.UTF8);
                }
                catch { }
            }
        }
    }
}
