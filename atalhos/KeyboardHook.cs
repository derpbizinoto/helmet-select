using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace HelmetSelect.Hotkeys
{
    /// <summary>
    /// Watches the keyboard for Ctrl+Alt+1…9 while Premiere Pro is the window in front (Windows low-level keyboard
    /// hook). Those keys are kept from Premiere and reported to <c>onDigit</c>; every other key, and these keys in any
    /// other program, pass through untouched. Installed and removed on the UI thread (it needs its message loop).
    /// </summary>
    internal sealed class KeyboardHook : IDisposable
    {
        private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        private struct KBDLLHOOKSTRUCT { public uint vkCode, scanCode, flags, time; public IntPtr dwExtraInfo; }

        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);
        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool UnhookWindowsHookEx(IntPtr hhk);
        [DllImport("user32.dll")]
        private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);
        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr GetModuleHandle(string lpModuleName);

        private const int WH_KEYBOARD_LL = 13;
        private const int WM_KEYDOWN = 0x0100, WM_KEYUP = 0x0101, WM_SYSKEYDOWN = 0x0104, WM_SYSKEYUP = 0x0105;
        private const int VK_SHIFT = 0x10, VK_CONTROL = 0x11, VK_MENU = 0x12, VK_LWIN = 0x5B, VK_RWIN = 0x5C;
        private const uint LLKHF_INJECTED = 0x10;

        private readonly LowLevelKeyboardProc _proc; // kept in a field so the GC never collects the callback
        private readonly Action<int> _onDigit;
        private readonly bool[] _held = new bool[10];
        private readonly Dictionary<uint, bool> _isPremiere = new Dictionary<uint, bool>();
        private IntPtr _hook;

        public KeyboardHook(Action<int> onDigit)
        {
            _onDigit = onDigit;
            _proc = HookProc;
        }

        public bool Active => _hook != IntPtr.Zero;

        public bool Start()
        {
            if (_hook != IntPtr.Zero) return true;
            using (var self = Process.GetCurrentProcess())
                _hook = SetWindowsHookEx(WH_KEYBOARD_LL, _proc, GetModuleHandle(self.MainModule?.ModuleName), 0);
            if (_hook == IntPtr.Zero) Log.Write("keyboard hook failed (error " + Marshal.GetLastWin32Error() + ")");
            return _hook != IntPtr.Zero;
        }

        public void Dispose()
        {
            if (_hook == IntPtr.Zero) return;
            UnhookWindowsHookEx(_hook);
            _hook = IntPtr.Zero;
            for (int i = 0; i < _held.Length; i++) _held[i] = false;
        }

        private static bool Down(int vk) => (GetAsyncKeyState(vk) & 0x8000) != 0;

        private IntPtr HookProc(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                try
                {
                    var k = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
                    int msg = wParam.ToInt32();
                    int vk = (int)k.vkCode;
                    bool keyDown = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
                    bool keyUp = msg == WM_KEYUP || msg == WM_SYSKEYUP;
                    if (vk >= 0x31 && vk <= 0x39 && (k.flags & LLKHF_INJECTED) == 0)
                    {
                        int d = vk - 0x30;
                        if (keyDown)
                        {
                            int digit = Protocol.DigitFor(vk, Down(VK_CONTROL), Down(VK_MENU), Down(VK_SHIFT), Down(VK_LWIN) || Down(VK_RWIN));
                            if (digit > 0 && PremiereInFront())
                            {
                                bool repeat = _held[d];
                                _held[d] = true;
                                if (!repeat) _onDigit(digit); // holding the key down does not repeat the item
                                return (IntPtr)1;
                            }
                        }
                        else if (keyUp && _held[d])
                        {
                            _held[d] = false;
                            return (IntPtr)1;
                        }
                    }
                }
                catch (Exception ex) { Log.Write("keyboard error: " + ex.Message); }
            }
            return CallNextHookEx(_hook, nCode, wParam, lParam);
        }

        /// <summary>Premiere Pro is the window in front. The answer per process id is remembered.</summary>
        private bool PremiereInFront()
        {
            var hwnd = GetForegroundWindow();
            if (hwnd == IntPtr.Zero) return false;
            GetWindowThreadProcessId(hwnd, out uint pid);
            if (pid == 0) return false;
            if (_isPremiere.TryGetValue(pid, out bool yes)) return yes;
            try
            {
                using (var p = Process.GetProcessById((int)pid))
                    yes = Protocol.IsPremiere(p.ProcessName);
            }
            catch { yes = false; }
            if (_isPremiere.Count > 200) _isPremiere.Clear();
            _isPremiere[pid] = yes;
            return yes;
        }
    }
}
