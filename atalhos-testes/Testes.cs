using System;
using System.Collections.Generic;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace HelmetSelect.Hotkeys.Tests
{
    internal static class Testes
    {
        private static int _ok, _fail;

        private static void Test(string name, Action body)
        {
            try { body(); _ok++; Console.WriteLine("ok    " + name); }
            catch (Exception ex) { _fail++; Console.WriteLine("FALHA " + name + ": " + ex.Message); }
        }

        private static void Eq<T>(T expected, T actual)
        {
            if (!EqualityComparer<T>.Default.Equals(expected, actual))
                throw new Exception("esperado " + expected + ", veio " + actual);
        }

        private static void Yes(bool v, string what) { if (!v) throw new Exception(what); }

        private static int Main()
        {
            Test("chave de aceite do RFC 6455", () =>
                Eq("s3pPLMBiTxaQ9kYGzzhZRbK+xOo=", Protocol.AcceptKey("dGhlIHNhbXBsZSBub25jZQ==")));

            Test("lê o cabeçalho sem diferenciar maiúsculas", () =>
            {
                string head = "GET / HTTP/1.1\r\nHost: localhost:8787\r\nsec-websocket-key: abc==\r\n\r\n";
                Eq("abc==", Protocol.HeaderValue(head, "Sec-WebSocket-Key"));
                Eq(null, Protocol.HeaderValue(head, "Origin"));
            });

            Test("recusa página da web, aceita o painel", () =>
            {
                foreach (var ok in new[] { null, "", "file://", "uxp://com.derpbizinoto.helmetselect", "http://localhost:8787", "http://127.0.0.1" })
                    Yes(Protocol.OriginAllowed(ok), "devia aceitar: " + ok);
                foreach (var bad in new[] { "https://exemplo.com", "http://exemplo.com:8787", "https://localhost.exemplo.com", "null" })
                    Yes(!Protocol.OriginAllowed(bad), "devia recusar: " + bad);
            });

            Test("frames de 3 tamanhos", () =>
            {
                Eq(2 + 5, Protocol.Frame(Protocol.OpText, new byte[5]).Length);
                var mid = Protocol.Frame(Protocol.OpText, new byte[300]);
                Eq(126, (int)mid[1]); Eq(4 + 300, mid.Length);
                var big = Protocol.Frame(Protocol.OpText, new byte[70000]);
                Eq(127, (int)big[1]); Eq(10 + 70000, big.Length);
                Eq(0x81, (int)Protocol.TextFrame("x")[0]);
            });

            Test("lê frame mascarado do painel", () =>
            {
                var text = Encoding.UTF8.GetBytes("oi");
                var mask = new byte[] { 1, 2, 3, 4 };
                var f = new List<byte> { 0x81, (byte)(0x80 | text.Length) };
                f.AddRange(mask);
                for (int i = 0; i < text.Length; i++) f.Add((byte)(text[i] ^ mask[i % 4]));
                var got = Protocol.ReadFrameAsync(new MemoryStream(f.ToArray()), CancellationToken.None).Result;
                Eq(Protocol.OpText, got.Value.Opcode);
                Eq("oi", Encoding.UTF8.GetString(got.Value.Payload));
            });

            Test("recusa frame grande e devolve nada no fim", () =>
            {
                var big = new byte[] { 0x81, 127, 0, 0, 0, 0, 0, 1, 0, 1 };
                bool refused = false;
                try { Protocol.ReadFrameAsync(new MemoryStream(big), CancellationToken.None).Wait(); }
                catch (AggregateException ex) when (ex.InnerException is InvalidDataException) { refused = true; }
                Yes(refused, "devia recusar");
                Eq(false, Protocol.ReadFrameAsync(new MemoryStream(new byte[] { 0x81 }), CancellationToken.None).Result.HasValue);
            });

            Test("só Ctrl+Alt+1…9, sem Shift nem Windows", () =>
            {
                Eq(1, Protocol.DigitFor(0x31, true, true, false, false));
                Eq(9, Protocol.DigitFor(0x39, true, true, false, false));
                Eq(0, Protocol.DigitFor(0x30, true, true, false, false)); // 0
                Eq(0, Protocol.DigitFor(0x31, true, false, false, false));
                Eq(0, Protocol.DigitFor(0x31, false, true, false, false));
                Eq(0, Protocol.DigitFor(0x31, true, true, true, false));
                Eq(0, Protocol.DigitFor(0x31, true, true, false, true));
                Eq(0, Protocol.DigitFor(0x61, true, true, false, false)); // teclado numérico
            });

            Test("reconhece o Premiere", () =>
            {
                Yes(Protocol.IsPremiere("Adobe Premiere Pro"), "Premiere");
                Yes(Protocol.IsPremiere("Adobe Premiere Pro (Beta)"), "Beta");
                Yes(!Protocol.IsPremiere("Adobe After Effects"), "After Effects");
                Yes(!Protocol.IsPremiere(null), "nada");
            });

            Test("mensagens para o painel", () =>
            {
                Eq("{\"type\":\"hotkey\",\"n\":3}", Protocol.HotkeyMessage(3));
                Eq("{\"type\":\"hello\",\"app\":\"Helmet Select Hotkeys\",\"version\":\"0.4.0\"}", Protocol.HelloMessage("0.4.0"));
                Eq("{\"type\":\"hello\",\"app\":\"Helmet Select Hotkeys\",\"version\":\"x\"}", Protocol.HelloMessage("\"x\\"));
            });

            Test("pedido de colar do painel", () =>
            {
                var r = Protocol.ParsePaste("{\"type\":\"paste\",\"key\":\"insert\",\"id\":12}");
                Eq(12, r.Id); Eq("insert", r.Key);
                foreach (var key in new[] { "focus", "all", "copy", "overwrite" })
                    Eq(key, Protocol.ParsePaste("{\"type\": \"paste\", \"id\": 3, \"key\": \"" + key + "\"}").Key);
                foreach (var bad in new[] { null, "", "lixo", "{\"type\":\"hello\",\"id\":1,\"key\":\"insert\"}", "{\"type\":\"paste\",\"id\":1,\"key\":\"delete\"}", "{\"type\":\"paste\",\"key\":\"insert\"}" })
                    Yes(Protocol.ParsePaste(bad) == null, "devia ignorar: " + bad);
                Eq("{\"type\":\"pasted\",\"id\":3,\"ok\":true,\"why\":\"\"}", Protocol.PastedMessage(3, ""));
                Eq("{\"type\":\"pasted\",\"id\":3,\"ok\":false,\"why\":\"front\"}", Protocol.PastedMessage(3, "front"));
            });

            Test("painel de verdade: conecta, recebe oi e atalho, fecha", () => RealClient().Wait());

            Console.WriteLine();
            Console.WriteLine(_ok + " ok, " + _fail + " falha(s)");
            return _fail == 0 ? 0 : 1;
        }

        private static async Task RealClient()
        {
            using (var bridge = new Bridge("0.4.0", 0))
            {
                int changes = 0;
                bridge.ClientsChanged += n => Interlocked.Increment(ref changes);
                bridge.Start();
                using (var ws = new ClientWebSocket())
                using (var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10)))
                {
                    await ws.ConnectAsync(new Uri("ws://127.0.0.1:" + bridge.Port + "/"), cts.Token);
                    string hello = await Receive(ws, cts.Token);
                    Yes(hello.Contains("\"hello\"") && hello.Contains("0.4.0"), "oi: " + hello);
                    for (int i = 0; i < 50 && bridge.Clients == 0; i++) await Task.Delay(20);
                    Eq(1, bridge.Clients);
                    Eq(1, await bridge.Send(Protocol.HotkeyMessage(7)));
                    Eq("{\"type\":\"hotkey\",\"n\":7}", await Receive(ws, cts.Token));
                    // pedido do painel e resposta (sem apertar tecla nenhuma aqui)
                    bridge.OnText = m => Task.FromResult(Protocol.ParsePaste(m) == null ? null : Protocol.PastedMessage(Protocol.ParsePaste(m).Id, "front"));
                    foreach (var m in new[] { "lixo", "{\"type\":\"paste\",\"key\":\"overwrite\",\"id\":5}" })
                        await ws.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(m)), WebSocketMessageType.Text, true, cts.Token);
                    Eq(Protocol.PastedMessage(5, "front"), await Receive(ws, cts.Token));
                    await ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "tchau", cts.Token);
                    Eq(WebSocketState.Closed, ws.State);
                }
                for (int i = 0; i < 50 && bridge.Clients > 0; i++) await Task.Delay(20);
                Eq(0, bridge.Clients);
                Yes(changes >= 2, "avisos de conectar/desconectar");
                Eq(0, await bridge.Send(Protocol.HotkeyMessage(1)));
            }
        }

        private static async Task<string> Receive(ClientWebSocket ws, CancellationToken ct)
        {
            var buf = new byte[4096];
            var r = await ws.ReceiveAsync(new ArraySegment<byte>(buf), ct);
            return Encoding.UTF8.GetString(buf, 0, r.Count);
        }
    }
}
