using System;
using System.Diagnostics;
using System.Drawing;
using System.Linq;
using System.Net.Sockets;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using static HelmetSelect.Hotkeys.Strings;

namespace HelmetSelect.Hotkeys
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            using (var single = new Mutex(true, @"Local\HelmetSelectHotkeys", out bool first))
            {
                Settings.Load();
                Strings.Pt = Settings.Pt;
                if (!first)
                {
                    MessageBox.Show(T("Helmet Select Hotkeys is already open (look near the clock)."), Protocol.AppName,
                        MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new TrayApp(args.Contains(Settings.StartupArg)));
            }
        }
    }

    /// <summary>The icon near the clock: the link to the panel, the keyboard hook and the menu.</summary>
    internal sealed class TrayApp : ApplicationContext
    {
        private static readonly string Version = Assembly.GetExecutingAssembly().GetName().Version.ToString(3);

        private readonly SynchronizationContext _ui;
        private readonly NotifyIcon _tray;
        private readonly ContextMenuStrip _menu = new ContextMenuStrip();
        private readonly ToolStripMenuItem _status = new ToolStripMenuItem { Enabled = false };
        private readonly ToolStripMenuItem _on = new ToolStripMenuItem { CheckOnClick = false };
        private readonly ToolStripMenuItem _startup = new ToolStripMenuItem();
        private readonly ToolStripMenuItem _lang = new ToolStripMenuItem("Language / Idioma");
        private readonly ToolStripMenuItem _en = new ToolStripMenuItem("English");
        private readonly ToolStripMenuItem _pt = new ToolStripMenuItem("Português");
        private readonly ToolStripMenuItem _help = new ToolStripMenuItem();
        private readonly ToolStripMenuItem _logs = new ToolStripMenuItem();
        private readonly ToolStripMenuItem _exit = new ToolStripMenuItem();

        private Bridge _bridge;
        private KeyboardHook _keys;
        private string _error; // English text, translated when shown

        public TrayApp(bool fromStartup)
        {
            _ui = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
            Log.Write("started " + Version + (fromStartup ? " (with Windows)" : ""));
            Settings.FixStartupPath();

            var title = new ToolStripMenuItem(Protocol.AppName + " " + Version) { Enabled = false };
            title.Font = new Font(title.Font, FontStyle.Bold);
            _lang.DropDownItems.AddRange(new ToolStripItem[] { _en, _pt });
            _menu.Items.AddRange(new ToolStripItem[]
            {
                title, _status, new ToolStripSeparator(),
                _on, _startup, _lang, new ToolStripSeparator(),
                _help, _logs, new ToolStripSeparator(), _exit,
            });
            _on.Click += (s, e) => { Settings.On = !Settings.On; Settings.Save(); Apply(); };
            _startup.Click += (s, e) => { Settings.StartsWithWindows = !Settings.StartsWithWindows; Refresh(); };
            _en.Click += (s, e) => SetLanguage(false);
            _pt.Click += (s, e) => SetLanguage(true);
            _help.Click += (s, e) => ShowHelp();
            _logs.Click += (s, e) => { try { Process.Start("explorer.exe", "\"" + Settings.Folder + "\""); } catch { } };
            _exit.Click += (s, e) => ExitThread();
            _menu.Opening += (s, e) => Refresh();

            _tray = new NotifyIcon { Icon = LoadIcon(), ContextMenuStrip = _menu, Visible = true };
            _tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) ShowHelp(); };

            Apply();
            if (!fromStartup)
                _tray.ShowBalloonTip(5000, T("Helmet Select Hotkeys is running near the clock."),
                    T("With Premiere in front, Ctrl+Alt+1 to 9 use the Helmet Select items with a shortcut."), ToolTipIcon.Info);
        }

        private static Icon LoadIcon()
        {
            try
            {
                using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("icone.ico"))
                    if (s != null) return new Icon(s, SystemInformation.SmallIconSize);
            }
            catch { }
            return SystemIcons.Application;
        }

        // ---------- on / off ----------

        private void Apply()
        {
            if (Settings.On) Start(); else Stop();
            Refresh();
        }

        private void Start()
        {
            if (_bridge != null) return;
            _error = null;
            var bridge = new Bridge(Version) { OnText = OnPanelText };
            try { bridge.Start(); }
            catch (SocketException ex)
            {
                _error = "Port {0} is in use by another program.";
                Log.Write("port " + Protocol.Port + " busy: " + ex.Message);
                _tray?.ShowBalloonTip(8000, Protocol.AppName, StatusText(), ToolTipIcon.Warning);
                return;
            }
            bridge.ClientsChanged += n =>
            {
                Log.Write(n + " panel(s) connected");
                _ui.Post(_ => Refresh(), null);
            };
            bridge.Refused += origin => Log.Write("refused a connection from " + origin);
            _bridge = bridge;
            _keys = new KeyboardHook(OnDigit);
            if (!_keys.Start()) _error = "Windows didn't let this program listen to the keyboard.";
            Log.Write("on (port " + Protocol.Port + ")");
        }

        private void Stop()
        {
            _keys?.Dispose();
            _keys = null;
            if (_bridge != null) Log.Write("off");
            _bridge?.Stop();
            _bridge = null;
            _error = null;
        }

        private void OnDigit(int n)
        {
            var bridge = _bridge;
            if (bridge == null) return;
            // off the hook: the keyboard callback must return quickly
            Task.Run(async () =>
            {
                int got = await bridge.Send(Protocol.HotkeyMessage(n));
                Log.Write("Ctrl+Alt+" + n + (got > 0 ? " sent to the panel" : " — no panel connected"));
            });
        }

        /// <summary>The panel is copying an item's sequence and asks for one of Premiere's keys.</summary>
        private static async Task<string> OnPanelText(string text)
        {
            var r = Protocol.ParsePaste(text);
            if (r == null) return null;
            string why = await PasteKeys.Press(r);
            Log.Write("Key " + r.Key + (why == "" ? " pressed" : " not pressed: " + why));
            return Protocol.PastedMessage(r.Id, why);
        }

        // ---------- menu ----------

        private string StatusText()
        {
            if (_error != null) return TF(_error, Protocol.Port); // kept in English, shown in the chosen language
            if (_bridge == null) return T("Off.");
            return _bridge.Clients > 0 ? T("Helmet Select panel connected.") : T("Waiting for the Helmet Select panel.");
        }

        private void Refresh()
        {
            string status = StatusText();
            _status.Text = status;
            // an action, not a checkmark: the text says what a click does (the checkmark alone went unnoticed)
            _on.Text = Settings.On ? T("Turn the hotkeys off") : T("Turn the hotkeys on");
            _startup.Text = T("Start with Windows");
            _startup.Checked = Settings.StartsWithWindows;
            _en.Checked = !Strings.Pt;
            _pt.Checked = Strings.Pt;
            _help.Text = T("How it works");
            _logs.Text = T("Open the log folder");
            _exit.Text = T("Exit");
            string tip = Protocol.AppName + "\n" + status;
            _tray.Text = tip.Length > 63 ? tip.Substring(0, 63) : tip; // Windows limit for the icon tooltip
        }

        private void SetLanguage(bool pt)
        {
            Strings.Pt = Settings.Pt = pt;
            Settings.Save();
            Refresh();
        }

        private void ShowHelp()
        {
            MessageBox.Show(T("Help text") + "\n\n" + StatusText(), Protocol.AppName + " " + Version + " — " + T("HOW IT WORKS"),
                MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        protected override void ExitThreadCore()
        {
            Stop();
            _tray.Visible = false;
            _tray.Dispose();
            Log.Write("exit");
            base.ExitThreadCore();
        }
    }
}
