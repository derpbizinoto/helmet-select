# Helmet Select — painel do Premiere Pro

[English](README.md) · **Português**

Versão **1.1.0** · **Premiere Pro 26.5 ou mais novo no Windows** · painel UXP. O que mudou está no [CHANGELOG.md](CHANGELOG.md).

Uma biblioteca de seleções da timeline para reaproveitar. Selecione clipes na timeline, clique em **Salvar seleção**, e depois os clipes voltam no playhead com um clique, com os efeitos e os keyframes. Títulos, camadas de ajuste, efeitos sonoros e letterings que você monta uma vez servem para todos os projetos.

Gratuito e de código aberto ([licença MIT](LICENSE)).

<img src="docs/screenshots/pt/painel.png" alt="Painel do Helmet Select" width="420">

**[⬇ Baixar a versão mais recente](https://github.com/derpbizinoto/helmet-select/releases/latest)**: Premiere Pro no Windows.

---

## O que faz

- **Salvar seleção:** os clipes selecionados viram um item da biblioteca, com efeitos, keyframes e a posição de cada clipe. O playhead marca o ponto de início do item.
- **Usar um item:** clique nele e ele entra no playhead. As teclas **1 a 9** chamam os itens com atalho quando o painel está clicado.
- **Atalhos em qualquer lugar:** com o programinha **Helmet Select Hotkeys** (vem no .zip), **Ctrl+Alt+1 a 9** funcionam com o Premiere na frente, sem clicar no painel. O Stream Deck pode usar esses atalhos com a ação Tecla de atalho (Hotkey).
- **Ao usar um item:**
  - **Sobrepor** ou **Inserir (empurrar)**. O Inserir empurra todas as faixas, então nada sai de sincronia.
  - **Subir faixas**, ou uma faixa de destino pelo nome, para cada item.
  - **Ajustar até o próximo corte:** o item termina no próximo corte da timeline.
  - **Em cada clipe selecionado:** o item entra em cada clipe selecionado.
  - **Só efeitos (experimental):** copia só os efeitos do item para os clipes selecionados. Keyframes Bézier são "assados" em keyframes lineares que fazem o mesmo movimento.
- **Selecionar vários:** marque muitos itens e apague de uma vez.
- **Abrir a pasta de itens:** abre no Explorador (o Premiere pede permissão na primeira vez).
- **Limpar a pasta de itens / Esvaziar a lixeira:** itens apagados vão para a lixeira do Helmet Select. O primeiro botão manda para a lixeira os restos que nenhum item usa (por exemplo, a mídia que estava em uso quando o item foi apagado); o segundo apaga a lixeira de vez.
- **Grupo aleatório:** um grupo de itens que sorteia um diferente a cada vez.
- **Transições:** veja [Transições](#transições).
- **Perfis:** bibliotecas separadas (por exemplo, uma por cliente), com exportar e importar para compartilhar.
- **Pasta da biblioteca:** você escolhe onde a biblioteca fica (pode ser uma pasta sincronizada na nuvem). A mídia pode ficar referenciada ou ser copiada para dentro da biblioteca, para viajar junto.
- **Inglês ou português:** botão **Language / Idioma**.

## Requisitos

- **Premiere Pro 26.5 ou mais novo** no Windows.
- Para o programinha de atalhos: Windows 10 ou 11 (usa o .NET Framework 4.8, que já vem no Windows).
- Para carregar o painel durante o desenvolvimento: **UXP Developer Tool 2.2 ou mais novo** (grátis, pelo Creative Cloud).
- Para rodar os testes automáticos: **Node.js** e o **.NET SDK**.

## Instalação

1. Baixe o `HelmetSelect-<versão>.zip` na [página de versões](https://github.com/derpbizinoto/helmet-select/releases/latest) e extraia.
2. Feche o Premiere.
3. Dê dois cliques no `HelmetSelect-<versão>.ccx`. O app Creative Cloud abre e instala o painel.
4. Opcional, para o Ctrl+Alt+1 a 9: dê dois cliques no **`instalar-hotkeys.bat`**. Não precisa de administrador. Ele copia o **Helmet Select Hotkeys** para `%LocalAppData%\Programs\Helmet Select Hotkeys`, coloca no Menu Iniciar e abre.
5. Abra o Premiere e vá em **Janela › UXP Plugins › Helmet Select**.

O Windows pode mostrar "O Windows protegeu o computador" na primeira vez que o programinha abre. Clique em **Mais informações › Executar assim mesmo**. O aviso aparece porque o programa ainda não tem assinatura.

**Atualizar:** faça o mesmo com o `.ccx` (e o `instalar-hotkeys.bat`) da versão nova. A sua biblioteca fica: ela mora em outra pasta.

**Remover:** tire o painel na área de plugins do app Creative Cloud. Rode o `desinstalar-hotkeys.bat` para tirar o programinha, o atalho do Menu Iniciar e o início com o Windows. A sua biblioteca fica.

## Helmet Select Hotkeys

Um programinha (uns 45 KB) que fica perto do relógio.

- Com o **Premiere Pro** na frente, ele pega **Ctrl+Alt+1 a 9** e manda o número para o painel. Em qualquer outro programa, as teclas funcionam normalmente.
- A conexão é um WebSocket em `127.0.0.1:8787`. Nada sai do seu computador.
- O painel se conecta sozinho (tenta a cada 5 segundos). O Log dele mostra "Helmet Select Hotkeys conectado".
- Menu (botão direito no ícone): desligar ou ligar os atalhos, **Iniciar com o Windows**, **Language / Idioma**, **Como funciona**, **Abrir a pasta do log**, **Sair**.
- Configurações e log: `%LocalAppData%\Helmet Select Hotkeys`.
- Usa o .NET Framework 4.8, que já vem no Windows 10 e 11, então não precisa instalar mais nada.

**Limites:**

- Enquanto os atalhos estiverem ligados, Ctrl+Alt+1 a 9 não chegam ao Premiere.
- Em teclados ABNT2, o AltGr conta como Ctrl+Alt.

## Transições

A API de painéis do Premiere não consegue ler as transições de um clipe, nem mudar os controles de uma transição que ela cria. Por isso o painel lê as transições de vídeo no arquivo do item (`.prproj`, só leitura) e as recria nos clipes colados: qual, onde, duração e alinhamento. Itens salvos nas versões anteriores funcionam sem salvar de novo.

O modo de colar é escolhido por item no **Editar**:

- **Automático** (recomendado, o padrão): cola clipe a clipe e recria as transições. Se o item tiver transição de áudio ou com ajustes personalizados, que o painel não consegue recriar, ele **pergunta antes de colar**: adicionar sem isso ou abrir no Monitor de origem (como na Sequência inteira).
  - Em cada clipe selecionado, Ajustar até o corte, Subir faixas, faixa por nome e a transição escolhida no Editar não valem no Monitor de origem. A caixa avisa quando uma delas está em uso.
  - Para não ver a pergunta num item, escolha Clipe a clipe ou Sequência inteira nele.
  - Quando não dá para saber se uma transição é personalizada, ela entra com os ajustes padrão, e o Log registra isso.
- **Clipe a clipe:** sempre recria as transições, com os ajustes padrão delas.
- **Sequência inteira:** o item abre no **Monitor de origem**, já marcado e alinhado com o playhead. Clique na timeline e aperte **.** (Sobrepor) ou **,** (Inserir). Os clipes entram soltos, com as transições e todos os ajustes delas. Funciona também com transições em camadas de ajuste.
  - O botão da timeline que insere sequências como aninhamento precisa estar desligado.
  - As faixas de origem que o item usa precisam estar ligadas (o painel diz quais).

Em Automático e Clipe a clipe, você pode escolher **uma transição sua** para entrar no lugar das do item: qual, quantos quadros, onde (cortes, começo, fim…) e o alinhamento. Para voltar às do item, escolha **Usar as do item**.

**Quais transições o painel sabe conferir:** hoje, Cross Dissolve, Roll, Glitch e VHS Damage (as `AE.AE_Impact_…`). As outras são coladas do mesmo jeito, mas contam como "não dá para saber", a menos que tenham um sinal claro (keyframes, borda ou inversão). Para acrescentar uma, veja o comentário da tabela `STANDARD` em `plugin/core/prproj.js`.

## Outros limites

- Vídeo e áudio entram **separados**. A API não tem como ligar os dois. Os clipes colados ficam selecionados, então o **Ctrl+L** liga.
- Transições de áudio não são recriadas: a API não tem como. Só a Sequência inteira pode levá-las; no Automático, o painel pergunta antes de colar.
- Curvas do Lumetri, LUTs e outros ajustes "blob" não podem ser lidos pela API. O **Só efeitos** pula esses ajustes, mas colar os clipes leva tudo.
- Na primeira vez que um item é usado num projeto, ele é importado. Então demora um pouco mais, e desfazer pede mais um Ctrl+Z.
- Os clipes e as transições são passos separados do Ctrl+Z. O painel diz quantos são.

## Privacidade

- O painel não se conecta à internet.
- A única conexão é a local, com o Helmet Select Hotkeys (`ws://localhost:8787`).
- A sua biblioteca fica na pasta que você escolhe.

## Carregar durante o desenvolvimento (UXP Developer Tool)

Uma vez:

1. No app **Creative Cloud**, vá em **Todos os aplicativos**, procure **UXP Developer Tools** e clique em **Instalar**.
2. Abra o **UXP Developer Tool**. Na primeira vez ele pede para ligar o modo de desenvolvedor: clique em **Enable** (precisa de administrador).
3. No Premiere, vá em **Configurações › Plugins**, marque **Ativar modo de desenvolvedor** e reinicie o Premiere.

Toda vez:

1. Abra o Premiere e um projeto.
2. No UXP Developer Tool, clique em **Add Plugin** e escolha o `plugin\manifest.json` desta pasta (só na primeira vez).
3. Na linha do Helmet Select, clique em **••• › Load** (ou **Load & Watch**, que recarrega quando o código muda).
4. O painel abre no Premiere. Se fechar, abra de novo em **Janela › UXP Plugins › Helmet Select**.
5. Se o `manifest.json` mudar, clique em **Unload** e depois em **Load** de novo.
6. **Debug** abre o console do painel.

## Programinha de atalhos a partir do código

A pasta `atalhos/` é o programinha (C#, .NET Framework 4.8, compilado com o .NET SDK):

```powershell
dotnet build atalhos -c Release
```

## Empacotar (.ccx)

- **Script:** na pasta do projeto, rode
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\empacotar.ps1
  ```
  Ele compila o programinha, roda todos os testes, confere as versões e gera o `dist\HelmetSelect-<versão>.ccx` e um `.zip` com o .ccx, o programinha e o instalador dele, a licença, os leia-me e o changelog.
- **UXP Developer Tool:** na linha do plugin, **••• › Package** e escolha uma pasta.

## Testes automáticos

```powershell
node tests\run-tests.js
dotnet run --project atalhos-testes
```

O primeiro cobre a parte do painel que não depende do Premiere (`plugin\core\`): a biblioteca, perfis e pacotes, grupos aleatórios, transições, ajustar até o corte, os valores dos efeitos e os keyframes assados, as mensagens dos atalhos e as traduções. O segundo cobre o programinha (filtro das teclas, mensagens, configurações). Eles não substituem o teste dentro do Premiere.

## Organização do código

| Pasta | Conteúdo |
|---|---|
| `plugin/core/` | Lógica pura (biblioteca, posições, valores dos efeitos, leitura das transições do `.prproj`). Sem chamadas ao Premiere; testada com Node. |
| `plugin/premiere/` | A camada que lê a timeline e cola os itens (`ppro.js`), copia os efeitos (`effects.js`) e cuida dos arquivos (`files.js`). |
| `plugin/vendor/` | [fflate](https://github.com/101arrowz/fflate) 0.8.4, para abrir o gzip do `.prproj`. |
| `plugin/ui/` | O painel. |
| `plugin/strings/` | Todos os textos da interface (português e inglês). |
| `atalhos/` | O Helmet Select Hotkeys (C#). |
| `atalhos-testes/` | Testes do programinha. |

## Idioma

O painel abre em inglês. Troque em **Language / Idioma**; a escolha fica guardada. O programinha tem a mesma opção no menu dele.

## Licença

[MIT](LICENSE). As fontes Roboto e Geo estão sob a SIL Open Font License (`plugin/fonts/*-OFL.txt`). A biblioteca fflate está sob a licença MIT (`plugin/vendor/fflate-LICENSE.txt`).
