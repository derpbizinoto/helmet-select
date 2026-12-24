using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

namespace HelmetSelect.Hotkeys
{
    /// <summary>Which program is in front. The answer per process id is remembered.</summary>
    internal static class Foreground
    {
        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

        private static readonly Dictionary<uint, bool> Known = new Dictionary<uint, bool>();

        /// <summary>Premiere Pro is the window in front.</summary>
        public static bool IsPremiere()
        {
            var hwnd = GetForegroundWindow();
            if (hwnd == IntPtr.Zero) return false;
            GetWindowThreadProcessId(hwnd, out uint pid);
            if (pid == 0) return false;
            lock (Known)
            {
                if (Known.TryGetValue(pid, out bool yes)) return yes;
                try
                {
                    using (var p = Process.GetProcessById((int)pid))
                        yes = Protocol.IsPremiere(p.ProcessName);
                }
                catch { yes = false; }
                if (Known.Count > 200) Known.Clear();
                Known[pid] = yes;
                return yes;
            }
        }
    }

    /// <summary>
    /// Presses Premiere's copy and paste keys when the panel asks: the panel API can open an item's sequence but has no
    /// copy or paste. Only the five keys of Protocol.ParsePaste, and only with Premiere in front.
    /// </summary>
    internal static class PasteKeys
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)]
        private struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
        // MOUSEINPUT is the largest member: without it the size would be wrong and SendInput would refuse
        [StructLayout(LayoutKind.Explicit)]
        private struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)]
        private struct INPUT { public uint type; public InputUnion u; }

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
        [DllImport("user32.dll")]
        private static extern uint MapVirtualKey(uint uCode, uint uMapType);
        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        private const uint INPUT_KEYBOARD = 1, KEYEVENTF_KEYUP = 2;
        private const ushort VK_SHIFT = 0x10, VK_CONTROL = 0x11, VK_3 = 0x33, VK_A = 0x41, VK_C = 0x43, VK_V = 0x56;
        private static readonly int[] Modifiers = { 0x10, 0x11, 0x12, 0x5B, 0x5C }; // Shift, Ctrl, Alt, Windows

        /// <summary>Returns "" when the key was pressed, or why not: "front" (Premiere isn't in front),
        /// "held" (Ctrl, Alt, Shift or Windows still down) or "refused" (Windows refused).</summary>
        public static async Task<string> Press(Protocol.PasteRequest r)
        {
            // the item may have been called with Ctrl+Alt+number: with those still down it would be another shortcut
            for (int i = 0; AnyModifier(); i++)
            {
                if (i >= 60) return "held";
                await Task.Delay(50);
            }
            if (!Foreground.IsPremiere()) return "front";
            bool sent;
            switch (r.Key)
            {
                case "focus": sent = Chord(VK_SHIFT, VK_3); break;
                case "all": sent = Chord(VK_CONTROL, VK_A); break;
                case "copy": sent = Chord(VK_CONTROL, VK_C); break;
                case "overwrite": sent = Chord(VK_CONTROL, VK_V); break;
                case "insert": sent = Chord(VK_CONTROL, VK_SHIFT, VK_V); break;
                default: return "refused";
            }
            return sent ? "" : "refused";
        }

        private static bool AnyModifier()
        {
            foreach (int vk in Modifiers) if ((GetAsyncKeyState(vk) & 0x8000) != 0) return true;
            return false;
        }

        /// <summary>All down in order, then all up in reverse.</summary>
        private static bool Chord(params ushort[] vks)
        {
            var keys = new List<INPUT>();
            foreach (var vk in vks) keys.Add(Key(vk, false));
            for (int i = vks.Length - 1; i >= 0; i--) keys.Add(Key(vks[i], true));
            return Send(keys.ToArray());
        }

        private static INPUT Key(ushort vk, bool up)
        {
            var i = new INPUT { type = INPUT_KEYBOARD };
            i.u.ki = new KEYBDINPUT { wVk = vk, wScan = (ushort)MapVirtualKey(vk, 0), dwFlags = up ? KEYEVENTF_KEYUP : 0 };
            return i;
        }

        private static bool Send(params INPUT[] keys) =>
            SendInput((uint)keys.Length, keys, Marshal.SizeOf(typeof(INPUT))) == keys.Length;
    }
}
