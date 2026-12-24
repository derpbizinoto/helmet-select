using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace HelmetSelect.Hotkeys
{
    /// <summary>
    /// Local WebSocket server for the Helmet Select panel, on 127.0.0.1:8787 only (nothing leaves the computer).
    /// The panel connects as a client; <see cref="Send"/> delivers a text message to every connected panel.
    /// </summary>
    public sealed class Bridge : IDisposable
    {
        private sealed class Client
        {
            public TcpClient Tcp;
            public NetworkStream Stream;
            public readonly SemaphoreSlim WriteLock = new SemaphoreSlim(1, 1);
        }

        private readonly object _gate = new object();
        private readonly List<Client> _clients = new List<Client>();
        private readonly string _version;
        private readonly int _port;
        private TcpListener _listener;
        private CancellationTokenSource _cts;

        /// <summary>Raised (on a worker thread) when a panel connects or disconnects, with the new count.</summary>
        public event Action<int> ClientsChanged;

        /// <summary>Raised (on a worker thread) when a web page tried to connect, with its address.</summary>
        public event Action<string> Refused;

        /// <summary>Answers a text message from a panel (on a worker thread); null means no answer.</summary>
        public Func<string, Task<string>> OnText;

        public Bridge(string version, int port = Protocol.Port)
        {
            _version = version;
            _port = port;
        }

        public bool Running => _listener != null;
        public int Port => _listener?.LocalEndpoint is IPEndPoint ep ? ep.Port : _port;
        public int Clients { get { lock (_gate) return _clients.Count; } }

        /// <summary>Starts listening. Throws SocketException when the port is taken.</summary>
        public void Start()
        {
            if (_listener != null) return;
            var l = new TcpListener(IPAddress.Loopback, _port);
            l.ExclusiveAddressUse = true;
            l.Start();
            _listener = l;
            _cts = new CancellationTokenSource();
            _ = AcceptLoop(l, _cts.Token);
        }

        public void Stop()
        {
            _cts?.Cancel();
            try { _listener?.Stop(); } catch { }
            _listener = null;
            List<Client> all;
            lock (_gate) { all = _clients.ToList(); _clients.Clear(); }
            foreach (var c in all) { try { c.Tcp.Close(); } catch { } }
            if (all.Count > 0) ClientsChanged?.Invoke(0);
        }

        public void Dispose() => Stop();

        /// <summary>Sends a text message to every connected panel; returns how many got it.</summary>
        public async Task<int> Send(string text)
        {
            var frame = Protocol.TextFrame(text);
            List<Client> all;
            lock (_gate) all = _clients.ToList();
            int ok = 0;
            foreach (var c in all)
            {
                if (await Write(c, frame)) ok++;
                else Drop(c);
            }
            return ok;
        }

        private async Task AcceptLoop(TcpListener l, CancellationToken ct)
        {
            while (!ct.IsCancellationRequested)
            {
                TcpClient tcp;
                try { tcp = await l.AcceptTcpClientAsync(); } // Stop() ends the wait with an exception
                catch { break; }
                _ = Serve(tcp, ct);
            }
        }

        private async Task Serve(TcpClient tcp, CancellationToken ct)
        {
            var c = new Client { Tcp = tcp };
            try
            {
                tcp.NoDelay = true;
                c.Stream = tcp.GetStream();
                string head = await ReadHead(c.Stream, ct);
                string key = head == null ? null : Protocol.HeaderValue(head, "Sec-WebSocket-Key");
                if (key == null) return;
                string origin = Protocol.HeaderValue(head, "Origin");
                if (!Protocol.OriginAllowed(origin)) { Refused?.Invoke(origin); return; }
                var resp = Encoding.ASCII.GetBytes(Protocol.HandshakeResponse(key));
                await c.Stream.WriteAsync(resp, 0, resp.Length, ct);
                int count;
                lock (_gate) { _clients.Add(c); count = _clients.Count; }
                ClientsChanged?.Invoke(count);
                await Write(c, Protocol.TextFrame(Protocol.HelloMessage(_version)));

                while (!ct.IsCancellationRequested)
                {
                    var f = await Protocol.ReadFrameAsync(c.Stream, ct);
                    if (f == null) break;
                    var frame = f.Value;
                    if (frame.Opcode == Protocol.OpClose)
                    {
                        // answers the close so the panel sees a clean goodbye
                        var code = frame.Payload.Length >= 2 ? new[] { frame.Payload[0], frame.Payload[1] } : new byte[0];
                        await Write(c, Protocol.Frame(Protocol.OpClose, code));
                        break;
                    }
                    if (frame.Opcode == Protocol.OpPing)
                        await Write(c, Protocol.Frame(Protocol.OpPong, frame.Payload));
                    if (frame.Opcode == Protocol.OpText && OnText != null)
                    {
                        string answer = await OnText(Encoding.UTF8.GetString(frame.Payload));
                        if (answer != null) await Write(c, Protocol.TextFrame(answer));
                    }
                }
            }
            catch { /* the panel closed, Premiere quit, or the bridge stopped */ }
            finally { Drop(c); }
        }

        private void Drop(Client c)
        {
            bool removed;
            int count;
            lock (_gate) { removed = _clients.Remove(c); count = _clients.Count; }
            try { c.Tcp.Close(); } catch { }
            if (removed) ClientsChanged?.Invoke(count);
        }

        private static async Task<bool> Write(Client c, byte[] frame)
        {
            await c.WriteLock.WaitAsync();
            try { await c.Stream.WriteAsync(frame, 0, frame.Length); return true; }
            catch { return false; }
            finally { c.WriteLock.Release(); }
        }

        /// <summary>Reads the HTTP request head (up to the blank line), at most 8 KB.</summary>
        private static async Task<string> ReadHead(Stream s, CancellationToken ct)
        {
            var buf = new List<byte>(1024);
            var one = new byte[1];
            while (buf.Count < 8192)
            {
                int n = await s.ReadAsync(one, 0, 1, ct);
                if (n <= 0) return null;
                buf.Add(one[0]);
                int k = buf.Count;
                if (k >= 4 && buf[k - 4] == '\r' && buf[k - 3] == '\n' && buf[k - 2] == '\r' && buf[k - 1] == '\n')
                    return Encoding.ASCII.GetString(buf.ToArray());
            }
            return null;
        }
    }
}
