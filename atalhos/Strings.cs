using System.Collections.Generic;

namespace HelmetSelect.Hotkeys
{
    /// <summary>English by default; Portuguese when the user picks it under Language / Idioma.</summary>
    internal static class Strings
    {
        public static bool Pt;

        private static readonly Dictionary<string, string> PtText = new Dictionary<string, string>
        {
            ["Off."] = "Desligado.",
            ["Waiting for the Helmet Select panel."] = "Esperando o painel do Helmet Select.",
            ["Helmet Select panel connected."] = "Painel do Helmet Select conectado.",
            ["Port {0} is in use by another program."] = "A porta {0} está em uso por outro programa.",
            ["Windows didn't let this program listen to the keyboard."] = "O Windows não deixou este programa ouvir o teclado.",
            ["Turn the hotkeys off"] = "Desligar os atalhos",
            ["Turn the hotkeys on"] = "Ligar os atalhos",
            ["Start with Windows"] = "Iniciar com o Windows",
            ["How it works"] = "Como funciona",
            ["Open the log folder"] = "Abrir a pasta do log",
            ["Exit"] = "Sair",
            ["Helmet Select Hotkeys is running near the clock."] = "O Helmet Select Hotkeys está aberto perto do relógio.",
            ["With Premiere in front, Ctrl+Alt+1 to 9 use the Helmet Select items with a shortcut."] =
                "Com o Premiere na frente, Ctrl+Alt+1 a 9 usam os itens com atalho do Helmet Select.",
            ["Helmet Select Hotkeys is already open (look near the clock)."] =
                "O Helmet Select Hotkeys já está aberto (veja perto do relógio).",
            ["HOW IT WORKS"] = "COMO FUNCIONA",
            ["Help text"] =
                "Com o Premiere na frente, Ctrl+Alt+1 a 9 usam os itens com atalho do painel Helmet Select, mesmo sem clicar no painel. " +
                "O painel precisa estar aberto no Premiere. Ele se conecta sozinho a este programa, só dentro do seu computador.\n\n" +
                "Quando um item entra pela Sequência inteira, este programa aperta as teclas de copiar e colar do Premiere (Ctrl+A, Ctrl+C e Ctrl+V ou Ctrl+Shift+V).\n\n" +
                "Stream Deck: crie um botão com a ação Tecla de atalho (Hotkey) = Ctrl+Alt+número.\n\n" +
                "Enquanto os atalhos estiverem ligados, Ctrl+Alt+1 a 9 não chegam ao Premiere. Em outros programas, as teclas funcionam normalmente. " +
                "Em teclados ABNT2, AltGr conta como Ctrl+Alt.",
        };

        private static readonly Dictionary<string, string> EnText = new Dictionary<string, string>
        {
            ["HOW IT WORKS"] = "HOW IT WORKS",
            ["Help text"] =
                "With Premiere in front, Ctrl+Alt+1 to 9 use the Helmet Select panel's items with a shortcut, even without clicking the panel. " +
                "The panel must be open in Premiere. It connects to this program by itself, only inside your computer.\n\n" +
                "When an item goes in as a Whole sequence, this program presses Premiere's copy and paste keys (Ctrl+A, Ctrl+C and Ctrl+V or Ctrl+Shift+V).\n\n" +
                "Stream Deck: make a button with the Hotkey action = Ctrl+Alt+number.\n\n" +
                "While the hotkeys are on, Ctrl+Alt+1 to 9 don't reach Premiere. In other programs the keys work as usual. " +
                "On keyboards where AltGr types symbols, AltGr counts as Ctrl+Alt.",
        };

        public static string T(string en)
        {
            if (Pt && PtText.TryGetValue(en, out var pt)) return pt;
            if (!Pt && EnText.TryGetValue(en, out var e)) return e;
            return en;
        }

        public static string TF(string en, params object[] args) => string.Format(T(en), args);
    }
}
