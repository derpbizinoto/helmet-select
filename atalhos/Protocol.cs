using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace HelmetSelect.Hotkeys
{
    /// <summary>
    /// The parts of the link to the Helmet Select panel that need no network or Windows calls: the WebSocket
    /// handshake and frames (RFC 6455, only what a local text-message server needs), the messages sent to the panel,
    /// and which keys count. The panel connects to ws://localhost:8787 and receives {"type":"hotkey","n":3}
    /// when Ctrl+Alt+3 is pressed with Premiere in front.
    /// </summary>
    public static class Protocol
    {
        public const int Port = 8787;
        public const string AppName = "Helmet Select Hotkeys";
        private const string Guid = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

        // ---------- handshake ----------

        /// <summary>Sec-WebSocket-Accept for a client's Sec-WebSocket-Key.</summary>
        public static string AcceptKey(string key)
        {
            using (var sha = SHA1.Create())
                return Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(key.Trim() + Guid)));
        }

        /// <summary>Value of an HTTP header in a request head (case-insensitive name), or null.</summary>
        public static string HeaderValue(string head, string name)
        {
            foreach (var line in head.Split(new[] { "\r\n" }, StringSplitOptions.None))
            {
                int colon = line.IndexOf(':');
                if (colon > 0 && line.Substring(0, colon).Trim().Equals(name, StringComparison.OrdinalIgnoreCase))
                    return line.Substring(colon + 1).Trim();
            }
            return null;
        }

        public static string HandshakeResponse(string key) =>
            "HTTP/1.1 101 Switching Protocols\r\n" +
            "Upgrade: websocket\r\n" +
            "Connection: Upgrade\r\n" +
            "Sec-WebSocket-Accept: " + AcceptKey(key) + "\r\n\r\n";

        /// <summary>False for a web page: a site open in the browser can also reach localhost, and must not press keys in
        /// Premiere. Browsers always send the page's address in Origin, and pages can't change it.</summary>
        public static bool OriginAllowed(string origin)
        {
            if (!Uri.TryCreate(origin ?? "", UriKind.Absolute, out var uri)) return origin != "null";
            return (uri.Scheme != "http" && uri.Scheme != "https") || uri.IsLoopback;
        }

        // ---------- frames ----------

        public const int OpText = 1, OpClose = 8, OpPing = 9, OpPong = 10;

        /// <summary>A server frame (never masked), FIN set.</summary>
        public static byte[] Frame(int opcode, byte[] payload)
        {
            int n = payload.Length;
            int head = n < 126 ? 2 : n <= ushort.MaxValue ? 4 : 10;
            var f = new byte[head + n];
            f[0] = (byte)(0x80 | (opcode & 0x0F));
            if (n < 126) f[1] = (byte)n;
            else if (head == 4) { f[1] = 126; f[2] = (byte)(n >> 8); f[3] = (byte)n; }
            else { f[1] = 127; for (int i = 0; i < 8; i++) f[2 + i] = (byte)((long)n >> (8 * (7 - i))); }
            Buffer.BlockCopy(payload, 0, f, head, n);
            return f;
        }

        public static byte[] TextFrame(string text) => Frame(OpText, Encoding.UTF8.GetBytes(text));

        public struct WsFrame
        {
            public int Opcode;
            public byte[] Payload;
        }

        /// <summary>Reads one frame (client frames are masked; unmasked ones are accepted too).
        /// Returns null at the end of the stream. Payloads over 64 KB are refused (the panel only sends short texts).</summary>
        public static async Task<WsFrame?> ReadFrameAsync(Stream s, CancellationToken ct)
        {
            var h = new byte[2];
            if (!await ReadExactly(s, h, ct)) return null;
            int opcode = h[0] & 0x0F;
            bool masked = (h[1] & 0x80) != 0;
            long len = h[1] & 0x7F;
            if (len == 126)
            {
                var b = new byte[2];
                if (!await ReadExactly(s, b, ct)) return null;
                len = (b[0] << 8) | b[1];
            }
            else if (len == 127)
            {
                var b = new byte[8];
                if (!await ReadExactly(s, b, ct)) return null;
                len = 0;
                for (int i = 0; i < 8; i++) len = (len << 8) | b[i];
            }
            if (len < 0 || len > 65536) throw new InvalidDataException("frame too big");
            var mask = new byte[4];
            if (masked && !await ReadExactly(s, mask, ct)) return null;
            var payload = new byte[len];
            if (!await ReadExactly(s, payload, ct)) return null;
            if (masked) for (int i = 0; i < payload.Length; i++) payload[i] ^= mask[i % 4];
            return new WsFrame { Opcode = opcode, Payload = payload };
        }

        private static async Task<bool> ReadExactly(Stream s, byte[] buf, CancellationToken ct)
        {
            int got = 0;
            while (got < buf.Length)
            {
                int n = await s.ReadAsync(buf, got, buf.Length - got, ct);
                if (n <= 0) return false;
                got += n;
            }
            return true;
        }

        // ---------- messages to the panel ----------

        public static string HotkeyMessage(int n) => "{\"type\":\"hotkey\",\"n\":" + n + "}";

        public static string HelloMessage(string version) =>
            "{\"type\":\"hello\",\"app\":\"" + AppName + "\",\"version\":\"" + (version ?? "").Replace("\\", "").Replace("\"", "") + "\"}";

        // ---------- messages from the panel ----------

        /// <summary>{"type":"paste","id":1,"key":"focus"}: press one of Premiere's keys. "focus" is Shift+3 (timeline),
        /// "all" Ctrl+A, "copy" Ctrl+C, "overwrite" Ctrl+V and "insert" Ctrl+Shift+V.</summary>
        public sealed class PasteRequest
        {
            public int Id;
            public string Key;
        }

        /// <summary>The paste request in a panel message, or null for anything else.</summary>
        public static PasteRequest ParsePaste(string json)
        {
            json = json ?? "";
            if (!Regex.IsMatch(json, "\"type\"\\s*:\\s*\"paste\"")) return null;
            var id = Regex.Match(json, "\"id\"\\s*:\\s*([0-9]{1,9})\\b");
            var key = Regex.Match(json, "\"key\"\\s*:\\s*\"(focus|all|copy|overwrite|insert)\"");
            if (!id.Success || !key.Success) return null;
            return new PasteRequest { Id = int.Parse(id.Groups[1].Value), Key = key.Groups[1].Value };
        }

        /// <summary>why: "" when the key was pressed (see PasteKeys.Press).</summary>
        public static string PastedMessage(int id, string why) =>
            "{\"type\":\"pasted\",\"id\":" + id + ",\"ok\":" + (why == "" ? "true" : "false") + ",\"why\":\"" + why + "\"}";

        // ---------- keys ----------

        /// <summary>1–9 for Ctrl+Alt+1…9 on the number row (virtual keys 0x31–0x39) without Shift or Windows; else 0.</summary>
        public static int DigitFor(int vk, bool ctrl, bool alt, bool shift, bool win)
        {
            if (!ctrl || !alt || shift || win) return 0;
            return vk >= 0x31 && vk <= 0x39 ? vk - 0x30 : 0;
        }

        /// <summary>True for Premiere Pro's process ("Adobe Premiere Pro", also the Beta).</summary>
        public static bool IsPremiere(string processName) =>
            !string.IsNullOrEmpty(processName) && processName.StartsWith("Adobe Premiere Pro", StringComparison.OrdinalIgnoreCase);
    }
}
