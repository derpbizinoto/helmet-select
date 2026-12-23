// strings/i18n.js — Helmet Select
// TODOS os textos da interface passam por aqui. Mesmo padrão do Helmet Marker: o texto fica em
// português no código e no index.html (o português é a "chave"); em inglês, tr() troca pela
// tradução do dicionário EN abaixo. Inglês é o padrão; a escolha fica salva.
//
//   tr("{0} item(ns)", 3)  -> "3 item(s)"  ({0}, {1}… trocados pelos argumentos)
//   trMsg(texto)           -> traduz uma mensagem pronta (erros do core/ e premiere/)
//   HSI18n.apply()         -> traduz o texto fixo do index.html
var HSI18n = (function () {

    var LANGS = ["en", "pt"];
    var KEY = "helmetselect.lang";

    var EN = {
        // --- index.html ------------------------------------------------------------------
        "Biblioteca": "Library",
        "Perfil": "Profile",
        "Buscar": "Search",
        "Clique num item para usar no playhead · teclas 1 a 9 com o painel em foco": "Click an item to use it at the playhead · keys 1 to 9 with the panel focused",
        "Fechar": "Close",
        "Nome": "Name",
        "Renomear": "Rename",
        "Mover": "Move",
        "Atalho": "Shortcut",
        "Apagar item": "Delete item",
        "Confirmar": "Confirm",
        "Cancelar": "Cancel",
        "Salvar seleção": "Save selection",
        "Nome do item": "Item name",
        "Selecione os clipes na timeline e deixe o playhead onde o item deve começar. O item entra no perfil escolhido acima. O seu projeto é salvo durante o processo.":
            "Select the clips in the timeline and leave the playhead where the item should start. The item goes into the profile chosen above. Your project is saved during the process.",
        "Ao usar um item": "When using an item",
        "Sobrepor": "Overwrite",
        "Inserir (empurrar)": "Insert (push)",
        "Subir faixas": "Move tracks up",
        "Sobrepor: os clipes entram por cima do que estiver lá. Inserir: tudo o que está depois do ponto anda para a direita, em todas as faixas (um clipe cortado pelo ponto não é dividido: o item cobre um pedaço dele). Subir faixas: 1 coloca tudo uma faixa acima.":
            "Overwrite: the clips go on top of whatever is there. Insert: everything after the point moves right, on all tracks (a clip crossed by the point is not split: the item covers part of it). Move tracks up: 1 puts everything one track higher.",
        "Perfis": "Profiles",
        "Nome do perfil": "Profile name",
        "Criar": "Create",
        "Apagar": "Delete",
        "Renomear e Apagar valem para o perfil escolhido na Biblioteca.": "Rename and Delete apply to the profile chosen in the Library.",
        "Copiar log": "Copy log",
        "Limpar": "Clear",
        "Mídia": "Media",
        "Copiar para a biblioteca": "Copy into the library",
        "Faixa de vídeo": "Video track",
        "Faixa de áudio": "Audio track",
        "Nome da faixa (opcional)": "Track name (optional)",
        "Salvar faixas": "Save tracks",
        "Ver nomes das faixas": "Show track names",
        "Copiar mídia junto": "Copy media along",
        "Copiar mídia junto: os vídeos e áudios do item são copiados para a pasta da biblioteca. Ocupa mais espaço, mas o item funciona em outro computador. Vale para o perfil escolhido.":
            "Copy media along: the item's video and audio files are copied into the library folder. It takes more space, but the item works on another computer. Applies to the chosen profile.",
        "Exportar perfil": "Export profile",
        "Importar perfil": "Import profile",
        "Exportar cria uma pasta com os itens do perfil escolhido e a mídia deles, pronta para mandar para outra pessoa. Importar lê uma pasta dessas e cria um perfil novo.":
            "Export creates a folder with the chosen profile's items and their media, ready to send to someone else. Import reads one of these folders and creates a new profile.",
        "Pasta da biblioteca": "Library folder",
        "Escolher pasta": "Choose folder",
        "Usar a pasta padrão": "Use the default folder",
        "Recarregar": "Reload",
        "Escolha uma pasta do Google Drive ou do OneDrive para usar a mesma biblioteca em dois computadores. Se a pasta já tiver uma biblioteca do Helmet Select, ela é aberta. Se não, a biblioteca atual é copiada para lá. Não use o mesmo perfil em dois computadores ao mesmo tempo.":
            "Choose a Google Drive or OneDrive folder to use the same library on two computers. If the folder already has a Helmet Select library, it is opened. If not, the current library is copied there. Don't use the same profile on two computers at the same time.",

        // --- painel ----------------------------------------------------------------------
        "Geral": "General",
        "Espere a ação anterior terminar.": "Wait for the previous action to finish.",
        "Erro: {0}": "Error: {0}",
        "{0} vídeo": "{0} video",
        "{0} áudio": "{0} audio",
        "{0} s": "{0} s",
        "{0} item(ns)": "{0} item(s)",
        "Nenhum item com esse nome.": "No item with that name.",
        "Nenhum item neste perfil. Selecione clipes na timeline e use Salvar seleção.": "No items in this profile. Select clips in the timeline and use Save selection.",
        "Clique para usar no playhead": "Click to use at the playhead",
        "Editar": "Edit",
        "Item: {0}": "Item: {0}",
        "Sem atalho": "No shortcut",
        "Usando {0}": "Using {0}",
        "{0} no playhead ({1} clipe(s)).": "{0} at the playhead ({1} clip(s)).",
        "Os clipes ficaram selecionados: Ctrl+L liga vídeo e áudio.": "The clips are selected: Ctrl+L links video and audio.",
        "Vídeo e áudio entram separados: selecione e use Ctrl+L para ligar.": "Video and audio come in unlinked: select them and press Ctrl+L to link.",
        "Salvando seleção": "Saving selection",
        "Item salvo: {0} ({1}).": "Item saved: {0} ({1}).",
        "Renomeando": "Renaming",
        "Item renomeado. A sequência dele no Premiere continua com o nome antigo, e isso não atrapalha.": "Item renamed. Its sequence in Premiere keeps the old name, and that's fine.",
        "Movendo": "Moving",
        "O item já está nesse perfil.": "The item is already in that profile.",
        "Item movido para {0}.": "Item moved to {0}.",
        "Atalho {0} definido: a tecla {0} com o painel em foco, ou Ctrl+Alt+{0} com o Helmet Select Hotkeys aberto.": "Shortcut {0} set: key {0} with the panel focused, or Ctrl+Alt+{0} with Helmet Select Hotkeys open.",
        "Atalho removido.": "Shortcut removed.",
        "Apagar o item {0}? O arquivo vai para a lixeira do Helmet Select.": "Delete the item {0}? The file goes to the Helmet Select trash.",
        "Apagando": "Deleting",
        "Item apagado: {0}.": "Item deleted: {0}.",
        "Criando perfil": "Creating profile",
        "Perfil criado: {0}.": "Profile created: {0}.",
        "Renomeando perfil": "Renaming profile",
        "Perfil renomeado: {0}.": "Profile renamed: {0}.",
        "Apagar o perfil {0} e os {1} item(ns) dele? Os arquivos vão para a lixeira do Helmet Select.": "Delete the profile {0} and its {1} item(s)? The files go to the Helmet Select trash.",
        "Apagar o perfil {0}?": "Delete the profile {0}?",
        "Apagando perfil": "Deleting profile",
        "Perfil apagado: {0}.": "Profile deleted: {0}.",
        "Nenhum item no atalho {0} deste perfil.": "No item on shortcut {0} in this profile.",
        "Log copiado.": "Log copied.",
        "Não consegui guardar a escolha da pasta.": "I couldn't store the folder choice.",
        "mídia junto": "media included",
        "faixa {0}": "track {0}",
        "Ligado para o perfil {0}.": "On for the profile {0}.",
        "Desligado para o perfil {0}: a mídia fica onde está.": "Off for the profile {0}: the media stays where it is.",
        "(pasta padrão)": "(default folder)",
        "Dentro da biblioteca (viaja junto)": "Inside the library (travels with it)",
        "Referenciada (os arquivos ficam onde estão)": "Referenced (the files stay where they are)",
        "Faixa não encontrada: {0}. Usei Subir faixas.": "Track not found: {0}. Used Move tracks up instead.",
        "Religando a mídia de {0} (só desta vez)…": "Relinking the media of {0} (only this once)…",
        "A mídia do item foi religada à pasta atual da biblioteca (só desta vez).": "The item's media was relinked to the library's current folder (only this once).",
        "A mídia não foi copiada; veja o Log.": "The media was not copied; see the Log.",
        "Mídia copiada: {0} arquivo(s).": "Media copied: {0} file(s).",
        "{0} arquivo(s) não encontrado(s) ficaram como estavam.": "{0} file(s) not found were left as they were.",
        "Copiando a mídia de {0}": "Copying the media of {0}",
        "Faixas": "Tracks",
        "Faixa de destino salva. Se a sequência não tiver uma faixa com esse nome, vale o Subir faixas.": "Target track saved. If the sequence has no track with that name, Move tracks up applies.",
        "Sem faixa de destino: o item usa o Subir faixas.": "No target track: the item uses Move tracks up.",
        "Lendo faixas": "Reading tracks",
        "Escolhendo a pasta": "Choosing the folder",
        "Nenhuma pasta escolhida.": "No folder chosen.",
        "Essa já é a pasta da biblioteca.": "That is already the library folder.",
        "Biblioteca aberta: {0}.": "Library opened: {0}.",
        "A biblioteca foi copiada para {0} ({1} arquivo(s)). A pasta antiga ficou como estava.": "The library was copied to {0} ({1} file(s)). The old folder was left as it was.",
        "Pasta padrão": "Default folder",
        "Voltou para a pasta padrão. A biblioteca da outra pasta continua lá.": "Back to the default folder. The library in the other folder is still there.",
        "Recarregando": "Reloading",
        "Não abri a pasta escolhida ({0}). Usando a pasta padrão até ela voltar.": "I couldn't open the chosen folder ({0}). Using the default folder until it's back.",
        "Selecionar vários": "Select several",
        "Todos": "All",
        "Apagar selecionados": "Delete selected",
        "Concluir": "Done",
        "A biblioteca não abriu. Use Recarregar antes de mudar alguma coisa.": "The library didn't open. Use Reload before changing anything.",
        "Abrir a pasta de itens": "Open the items folder",
        "Abrindo a pasta": "Opening the folder",
        "Abrir a pasta de itens do Helmet Select": "Open the Helmet Select items folder",
        "O Explorador não abriu a pasta: {0}": "Explorer didn't open the folder: {0}",
        "Pasta aberta: {0}": "Folder opened: {0}",
        "Limpar a pasta de itens": "Clean the items folder",
        "Esvaziar a lixeira": "Empty the trash",
        "Limpar a pasta de itens: manda para a lixeira os arquivos que nenhum item da biblioteca usa mais (restos de itens apagados). Os itens da biblioteca ficam intactos. Esvaziar a lixeira: apaga de vez os arquivos da lixeira do Helmet Select. Arquivos em uso no projeto aberto ficam; feche o Premiere e tente de novo.": "Clean the items folder: moves to the trash the files no library item uses anymore (leftovers of deleted items). The library items stay untouched. Empty the trash: permanently deletes the files in the Helmet Select trash. Files in use by the open project stay; close Premiere and try again.",
        "Clique para marcar ou desmarcar": "Click to select or deselect",
        "{0} selecionado(s)": "{0} selected",
        "Apagar {0} item(ns)? Os arquivos vão para a lixeira do Helmet Select. Os itens de um grupo apagado continuam na biblioteca.": "Delete {0} item(s)? The files go to the Helmet Select trash. The items of a deleted group stay in the library.",
        "Apagando {0} ({1} de {2})…": "Deleting {0} ({1} of {2})…",
        "{0} item(ns) apagado(s).": "{0} item(s) deleted.",
        "Procurando restos": "Looking for leftovers",
        "A pasta de itens já está limpa: todos os arquivos são de itens da biblioteca.": "The items folder is already clean: every file belongs to a library item.",
        "Mandar para a lixeira {0} arquivo(s) ou pasta(s) que nenhum item usa? A lista está no Log.": "Move to the trash {0} file(s) or folder(s) that no item uses? The list is in the Log.",
        "Limpando": "Cleaning",
        "{0} arquivo(s) ou pasta(s) foram para a lixeira.": "{0} file(s) or folder(s) moved to the trash.",
        "{0} ficaram (em uso no projeto aberto?). Veja o Log.": "{0} stayed (in use by the open project?). See the Log.",
        "{0} arquivo(s) ou pasta(s) sem item.": "{0} file(s) or folder(s) without an item.",
        "Abrindo a lixeira": "Opening the trash",
        "A lixeira já está vazia.": "The trash is already empty.",
        "Apagar de vez {0} arquivo(s) ou pasta(s) da lixeira? Não dá para desfazer.": "Permanently delete {0} file(s) or folder(s) from the trash? This can't be undone.",
        "Esvaziando a lixeira": "Emptying the trash",
        "Lixeira esvaziada: {0} arquivo(s) ou pasta(s) apagados.": "Trash emptied: {0} file(s) or folder(s) deleted.",
        "{0} arquivo(s) ou pasta(s) na lixeira.": "{0} file(s) or folder(s) in the trash.",
        "Biblioteca recarregada ({0} item(ns)).": "Library reloaded ({0} item(s)).",
        "Exportando {0}": "Exporting {0}",
        "O perfil {0} está vazio.": "The profile {0} is empty.",
        "Exportando {0} ({1} de {2})…": "Exporting {0} ({1} of {2})…",
        "Perfil exportado para {0} ({1} item(ns), com a mídia).": "Profile exported to {0} ({1} item(s), with media).",
        "{0} arquivo(s) de mídia não encontrado(s).": "{0} media file(s) not found.",
        "Importando perfil": "Importing profile",
        "Importando {0} ({1} de {2})…": "Importing {0} ({1} of {2})…",
        "Perfil importado: {0} ({1} item(ns)).": "Profile imported: {0} ({1} item(s)).",
        "{0} item(ns) já estavam na biblioteca e ficaram de fora.": "{0} item(s) were already in the library and were left out.",
        "Todos os itens desta pasta já estão na biblioteca. Nada foi importado.": "All items in this folder are already in the library. Nothing was imported.",
        "Nenhum item da pasta pôde ser copiado. Veja o Log.": "No item in the folder could be copied. See the Log.",

        // --- mensagens de erro (core/ e premiere/, chegam em português) -------------------
        "Dê um nome ao perfil.": "Give the profile a name.",
        "Já existe um perfil com esse nome.": "A profile with that name already exists.",
        "Perfil não encontrado.": "Profile not found.",
        "Não dá para apagar o único perfil.": "You can't delete the only profile.",
        "Dê um nome ao item.": "Give the item a name.",
        "Nome longo demais (até 80 letras).": "Name too long (up to 80 characters).",
        "Item não encontrado.": "Item not found.",
        "O atalho vai de 1 a 9.": "The shortcut goes from 1 to 9.",
        "Fora do Premiere: a API premierepro não está disponível.": "Outside Premiere: the premierepro API is not available.",
        "Nenhum projeto aberto.": "No project open.",
        "Abra uma sequência na timeline.": "Open a sequence in the timeline.",
        "O Premiere não criou a ação.": "Premiere did not create the action.",
        "O Premiere recusou uma das ações.": "Premiere refused one of the actions.",
        "O Premiere recusou a operação. Nada foi alterado.": "Premiere refused the operation. Nothing was changed.",
        "Salve o projeto pelo menos uma vez antes de salvar seleções.": "Save the project at least once before saving selections.",
        "Selecione um ou mais clipes na timeline.": "Select one or more clips in the timeline.",
        "O Premiere não criou a sequência da seleção.": "Premiere did not create the selection sequence.",
        "O Premiere não salvou o projeto atual.": "Premiere did not save the current project.",
        "O Premiere não criou o arquivo do item.": "Premiere did not create the item file.",
        "O arquivo do item ficou vazio: o Premiere não copiou a sequência.": "The item file came out empty: Premiere did not copy the sequence.",
        "O item não tem o código da sequência. Salve-o de novo.": "The item has no sequence code. Save it again.",
        "O Premiere não importou o item. O arquivo ainda existe?": "Premiere did not import the item. Does the file still exist?",
        "A timeline aberta é a própria sequência do item. Abra outra sequência.": "The open timeline is the item's own sequence. Open another sequence.",
        "A sequência do item está vazia.": "The item's sequence is empty.",
        "Esta pasta não tem um perfil exportado pelo Helmet Select.": "This folder has no profile exported by Helmet Select.",
        "Este perfil foi exportado por uma versão mais nova do Helmet Select.": "This profile was exported by a newer version of Helmet Select.",
        "O Premiere não abriu o arquivo do item.": "Premiere did not open the item file.",

        "Itens do grupo": "Group items",
        "Grupo aleatório": "Random group",
        "Nenhum": "None",
        "Criar grupo aleatório": "Create random group",
        "Grupo aleatório: usa o nome acima. A cada uso, ele sorteia um dos itens do grupo (bom para variar efeitos sonoros). Para pôr um item no grupo, abra o Editar do item.":
            "Random group: uses the name above. Each time it's used, it picks one of the group's items at random (good for varying sound effects). To add an item to the group, open the item's Edit.",
        "Colar clipes": "Paste clips",
        "Só efeitos (experimental)": "Effects only (experimental)",
        "Só efeitos: em vez de colar os clipes, copia os efeitos, valores e keyframes dos clipes do item para os clipes selecionados na timeline. Curvas do Lumetri e LUTs não são copiadas. Animações em curva viram vários keyframes lineares que reproduzem o movimento.":
            "Effects only: instead of pasting the clips, copies the effects, values and keyframes of the item's clips onto the clips selected in the timeline. Lumetri curves and LUTs are not copied. Curved animations become many linear keyframes that reproduce the motion.",
        "Ajustar até o próximo corte": "Fit to the next cut",
        "Em cada clipe selecionado": "On each selected clip",
        "Ajustar até o próximo corte: os clipes do item terminam no próximo corte da timeline (só com Sobrepor). Em cada clipe selecionado: o item entra no começo de cada clipe selecionado, em vez do playhead; com o ajuste ligado, termina no fim daquele clipe.":
            "Fit to the next cut: the item's clips end at the next cut in the timeline (Overwrite only). On each selected clip: the item goes at the start of each selected clip instead of the playhead; with fitting on, it ends at the end of that clip.",
        "grupo aleatório · {0} item(ns)": "random group · {0} item(s)",
        "no grupo {0}": "in group {0}",
        "Nenhum ainda. Abra o Editar de um item e escolha este grupo.": "None yet. Open an item's Edit and choose this group.",
        "O grupo {0} está vazio. Abra o Editar de um item e escolha este grupo.": "The group {0} is empty. Open an item's Edit and choose this group.",
        "Sorteado: {0}.": "Picked: {0}.",
        "Primeira vez neste projeto: a sequência do item ficou guardada na pasta Helmet Select do painel Projeto.": "First time in this project: the item's sequence was stored in the Helmet Select bin of the Project panel.",
        "Primeira vez neste projeto: a sequência do item foi importada.": "First time in this project: the item's sequence was imported.",
        "{0} em {1} lugares ({2} clipe(s)).": "{0} in {1} places ({2} clip(s)).",
        "{0} no clipe selecionado ({1} clipe(s)).": "{0} on the selected clip ({1} clip(s)).",
        "Ajustar até o corte só funciona com Sobrepor: o item entrou inteiro.": "Fit to the cut only works with Overwrite: the item went in whole.",
        "Não há corte depois do playhead: o item entrou inteiro.": "There is no cut after the playhead: the item went in whole.",
        "O Premiere não deixou esticar: os clipes curtos ficaram como estavam.": "Premiere did not allow stretching: the short clips stayed as they were.",
        "Um Ctrl+Z desfaz os clipes.": "One Ctrl+Z undoes the clips.",
        "Efeitos de {0} copiados para {1} de {2} clipe(s) ({3} ajuste(s)).": "Effects of {0} copied to {1} of {2} clip(s) ({3} change(s)).",
        "{0} clipe(s) sem par no item (vídeo só recebe de vídeo, áudio de áudio).": "{0} clip(s) with no match in the item (video only receives from video, audio from audio).",
        "{0} valor(es) que a API não lê ficaram de fora (como curvas do Lumetri).": "{0} value(s) the API can't read were left out (like Lumetri curves).",
        "{0} ajuste(s) falharam: veja o Log.": "{0} change(s) failed: see the Log.",
        "Pode precisar de vários Ctrl+Z para desfazer.": "It may take several Ctrl+Z to undo.",
        "Criando grupo": "Creating group",
        "Grupo aleatório criado: {0}. Abra o Editar dos itens e escolha este grupo.": "Random group created: {0}. Open the items' Edit and choose this group.",
        "Grupo": "Group",
        "O item agora faz parte do grupo {0}.": "The item is now part of the group {0}.",
        "O item saiu do grupo.": "The item left the group.",
        "Apagar o grupo {0}? Os itens dele continuam na biblioteca.": "Delete the group {0}? Its items stay in the library.",
        "Um grupo aleatório não muda de perfil. Crie outro no perfil novo.": "A random group can't change profile. Create another one in the new profile.",
        "Um grupo não entra em outro grupo.": "A group can't go inside another group.",
        "Um grupo aleatório não tem transição própria.": "A random group has no transition of its own.",
        "A duração da transição vai de 1 a 600 quadros.": "The transition length goes from 1 to 600 frames.",
        "Transição": "Transition",
        "Duração (quadros)": "Length (frames)",
        "Salvar transição": "Save transition",
        "Usar as do item": "Use the item's own",
        "Carregando lista…": "Loading list…",
        "Nos cortes entre clipes": "At the cuts between clips",
        "No começo": "At the start",
        "No fim": "At the end",
        "No começo e no fim": "At the start and the end",
        "Cortes, começo e fim": "Cuts, start and end",
        "Não consegui ler a lista de transições: {0}": "Couldn't read the transition list: {0}",
        "Transição salva: {0}, {1} quadro(s). Ela entra ao colar o item.": "Transition saved: {0}, {1} frame(s). It goes in when the item is pasted.",
        "O item usa as transições dele.": "The item uses its own transitions.",
        "Alinhamento no corte": "Alignment at the cut",
        "Começa no corte": "Starts at the cut",
        "Centralizada no corte": "Centered on the cut",
        "Termina no corte": "Ends at the cut",
        "Helmet Select Hotkeys conectado: Ctrl+Alt+1 a 9 no Premiere usam os itens com atalho.": "Helmet Select Hotkeys connected: Ctrl+Alt+1 to 9 in Premiere use the items with a shortcut.",
        "Helmet Select Hotkeys desconectado. O painel tenta de novo sozinho.": "Helmet Select Hotkeys disconnected. The panel tries again by itself.",
        "Ao colar": "When pasting",
        "Clipe a clipe": "Clip by clip",
        "Automático (recomendado)": "Automatic (recommended)",
        "Sequência inteira": "Whole sequence",
        "Automático: os clipes entram um a um e o painel recria as transições do item. Se o item tiver transição de áudio ou com ajustes personalizados, ele pergunta antes de colar. Clipe a clipe: sempre um a um, com as transições nos ajustes padrão. Sequência inteira: abre o item no Monitor de origem, você cola com . (Sobrepor) ou , (Inserir) e as transições vêm com todos os ajustes. Nesse caso, deixe desligado o botão da timeline que insere sequências como aninhamento.": "Automatic: the clips go in one by one and the panel recreates the item's transitions. If the item has an audio transition or one with custom settings, it asks before pasting. Clip by clip: always one by one, with the transitions at their default settings. Whole sequence: opens the item in the Source Monitor, you paste with . (Overwrite) or , (Insert) and the transitions come with all their settings. In that case, keep the timeline button that inserts sequences as nests turned off.",
        "{0} está no Monitor de origem. Clique na timeline e aperte . (ponto) para Sobrepor ou , (vírgula) para Inserir no playhead.": "{0} is in the Source Monitor. Click the timeline and press . (period) to Overwrite or , (comma) to Insert at the playhead.",
        "O item usa as faixas de origem {0}: na coluna da esquerda da timeline, esses quadradinhos precisam estar azuis.": "The item uses the source tracks {0}: in the leftmost column of the timeline, those boxes must be blue.",
        "Deixe desligado o botão de aninhamento.": "Keep the nest button turned off.",
        "Não consegui marcar a entrada e a saída: o Monitor mostra a sequência inteira, com o vazio antes do item.": "Couldn't mark the in and out: the Monitor shows the whole sequence, with the empty part before the item.",
        "Inserir, Em cada clipe selecionado e Ajustar até o corte não valem nesse modo: escolha Sobrepor ou Inserir pela tecla.": "Insert, Each selected clip and Fit to next cut don't apply in this mode: choose Overwrite or Insert with the key.",
        "O item agora abre no Monitor de origem, com as transições dele. Você cola com . (Sobrepor) ou , (Inserir).": "The item now opens in the Source Monitor, with its transitions. You paste with . (Overwrite) or , (Insert).",
        "O playhead recuou para o item cair alinhado ao marcador de início: não mexa nele antes de apertar a tecla.": "The playhead moved back so the item lines up with the start marker: don't move it before pressing the key.",
        "O item começa antes do marcador de início e não consegui recuar o playhead: ele vai entrar mais à direita.": "The item starts before the start marker and I couldn't move the playhead back: it will land further right.",
        "O playhead está perto demais do começo da sequência: o item começa antes do marcador de início. Mova o playhead para a direita.": "The playhead is too close to the start of the sequence: the item starts before the start marker. Move the playhead to the right.",
        "Esta versão do Premiere não deixa o painel abrir o Monitor de origem.": "This Premiere version doesn't let the panel open the Source Monitor.",
        "O Premiere não abriu a sequência do item no Monitor de origem.": "Premiere didn't open the item's sequence in the Source Monitor.",
        "Usar as do item: o painel recria as transições lidas do item. Se você escolher uma aqui, ela entra no lugar das do item.": "Use the item's own: the panel recreates the transitions read from the item. If you choose one here, it goes in instead of the item's.",
        "Modo de colar": "Paste mode",
        "O item agora entra sempre clipe a clipe, com as transições dele nos ajustes padrão.": "The item now always goes in clip by clip, with its transitions at their default settings.",
        "O item agora entra clipe a clipe, e o painel pergunta antes se isso for perder alguma transição.": "The item now goes in clip by clip, and the panel asks first if that would lose a transition.",
        "{0} ainda não entrou: escolha acima como adicionar.": "{0} isn't in yet: choose above how to add it.",
        "Como adicionar {0}?": "How do you want to add {0}?",
        "Tem {0} transição(ões) de áudio, que o painel não consegue recriar.": "It has {0} audio transition(s), which the panel can't recreate.",
        "Transição com ajustes personalizados, que o painel não consegue recriar: {0}.": "Transition with custom settings, which the panel can't recreate: {0}.",
        "Pelo Monitor de origem o item entra como foi salvo: ele abre lá e você cola com . (ponto) ou , (vírgula).": "Through the Source Monitor the item goes in as it was saved: it opens there and you paste with . (period) or , (comma).",
        "a transição escolhida no Editar": "the transition chosen in Edit",
        "Lá não vale: {0}.": "Doesn't apply there: {0}.",
        "Abrir no Monitor de origem": "Open in the Source Monitor",
        "Adicionar sem isso": "Add without these",
        "Adicionar sem a transição de áudio": "Add without the audio transition",
        "Adicionar com os ajustes padrão": "Add with default settings",
        "Nada foi adicionado.": "Nothing was added.",
        "{0} transição(ões) de áudio ficaram de fora.": "{0} audio transition(s) were left out.",
        "Os ajustes personalizados voltaram ao padrão: {0}.": "The custom settings went back to default: {0}.",
        "Faixa de destino pelo nome": "Target track by name",
        "Não consegui ler as transições do item, e os clipes entraram sem elas: {0}": "I couldn't read the item's transitions, and the clips went in without them: {0}",
        "O item tem {0} transição(ões) de áudio: só a Sequência inteira pode levá-las.": "The item has {0} audio transition(s): only Whole sequence can bring them.",
        "Um grupo aleatório não tem modo de colar próprio.": "A random group has no paste mode of its own.",
        "A sequência do item não tem item no projeto.": "The item's sequence has no item in the project.",
        "Grupo não encontrado neste perfil.": "Group not found in this profile.",
        "Selecione na timeline os clipes onde o item vai entrar.": "Select in the timeline the clips where the item will go.",
        "Selecione na timeline os clipes que vão receber os efeitos.": "Select in the timeline the clips that will receive the effects.",
        "O clipe de destino não tem lista de efeitos.": "The target clip has no effects list.",
        "tipo de valor desconhecido": "unknown value type",
        "{0} transição(ões) colada(s).": "{0} transition(s) pasted.",
        "{0} transição(ões) não entraram ({1}). Veja o Log.": "{0} transition(s) did not go in ({1}). See the Log.",
        "não instalada neste Premiere: {0}": "not installed in this Premiere: {0}",
        "o Premiere recusou: {0}": "Premiere refused: {0}",
        "sem clipe correspondente: {0}": "no matching clip: {0}",
        "As transições não entraram: {0}": "The transitions did not go in: {0}",
        "{0} transição(ões) encurtada(s) para caber no clipe.": "{0} transition(s) shortened to fit the clip.",
        "{0} transição(ões) ficaram de fora: não cabem no clipe ajustado.": "{0} transition(s) left out: they don't fit the adjusted clip.",
        "O Premiere não criou a transição.": "Premiere did not create the transition.",
        "Não achei o arquivo do item.": "I couldn't find the item file.",
        "O arquivo do item está vazio.": "The item file is empty.",
        "O arquivo do item está corrompido.": "The item file is corrupted.",
        "O arquivo do item é grande demais para ler as transições.": "The item file is too large to read the transitions.",
        "O arquivo do item não é um projeto do Premiere válido.": "The item file is not a valid Premiere project.",
        "A sequência do item não está no arquivo dele.": "The item's sequence is not in its file.",
        "{0} Ctrl+Z desfazem os clipes.": "{0} Ctrl+Z undo the clips.",
        "O Premiere não deixou empurrar todas as faixas: só as faixas que receberam o item andaram para a direita.": "Premiere did not allow pushing all tracks: only the tracks that received the item moved right.",
        "Nada mudou: os clipes desse tipo no item não têm efeitos ou valores diferentes para copiar.": "Nothing changed: the item's clips of that type have no different effects or values to copy."
    };

    // Iguais nas duas línguas (os testes não cobram tradução para estes).
    var SAME_IN_BOTH = ["Language / Idioma", "Log", "English", "Português", "V", "A", "HELMET SELECT", "Helmet Select"];

    var hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

    var lang = "en";
    try {
        var saved = window.localStorage.getItem(KEY);
        if (LANGS.indexOf(saved) >= 0) lang = saved;
    } catch (e) { /* sem localStorage (testes): fica o padrão */ }

    var listeners = [];

    function format(text, args) {
        return text.replace(/\{(\d)\}/g, function (m, i) {
            var v = args[+i];
            return v === undefined || v === null ? m : String(v);
        });
    }

    function t(key) {
        key = String(key);
        var text = lang === "en" && hasOwn(EN, key) ? EN[key] : key;
        return format(text, Array.prototype.slice.call(arguments, 1));
    }

    var patterns = null;
    function buildPatterns() {
        patterns = [];
        Object.keys(EN).forEach(function (key) {
            if (!/\{\d\}/.test(key) || key.charAt(0) === "{") return;
            var order = [];
            var src = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\{(\d)\\\}/g, function (m, i) {
                order.push(+i);
                return "([\\s\\S]*?)";
            });
            patterns.push({ key: key, re: new RegExp("^" + src + "$"), order: order });
        });
        patterns.sort(function (a, b) { return b.key.length - a.key.length; });
    }

    function msg(text) {
        if (text === undefined || text === null) return "";
        text = String(text);
        if (lang !== "en") return text;
        if (hasOwn(EN, text)) return EN[text];
        if (!patterns) buildPatterns();
        for (var i = 0; i < patterns.length; i++) {
            var m = patterns[i].re.exec(text);
            if (!m) continue;
            var args = [];
            patterns[i].order.forEach(function (n, j) { args[n] = msg(m[j + 1]); });
            return format(EN[patterns[i].key], args);
        }
        return text;
    }

    // ---------- texto fixo do index.html ----------
    // O UXP só tem document.createTreeWalker atrás de um "feature flag": percorre à mão.
    var ATTRS = ["title", "placeholder"];
    var fixed = null;

    function walk(node, out) {
        var kids = node.childNodes || [];
        for (var i = 0; i < kids.length; i++) {
            var k = kids[i];
            if (k.nodeType === 3) {
                var key = String(k.nodeValue || "").trim();
                if (!key || !hasOwn(EN, key)) continue;
                if (node.tagName === "OPTION") out.push({ option: node, key: key });
                else out.push({ node: k, pt: k.nodeValue, key: key });
            } else if (k.nodeType === 1) {
                if (k.tagName === "SCRIPT" || k.tagName === "STYLE") continue;
                ATTRS.forEach(function (attr) {
                    var v = k.getAttribute && k.getAttribute(attr);
                    if (v && hasOwn(EN, v)) out.push({ el: k, attr: attr, key: v });
                });
                walk(k, out);
            }
        }
    }

    function apply() {
        if (typeof document === "undefined" || !document.body) return;
        if (!fixed) { fixed = []; walk(document.body, fixed); }
        fixed.forEach(function (f) {
            var text = t(f.key);
            if (f.option) f.option.textContent = text;
            else if (f.node) f.node.nodeValue = f.pt.replace(f.key, function () { return text; });
            else f.el.setAttribute(f.attr, text);
        });
    }

    function setLang(next) {
        if (LANGS.indexOf(next) < 0 || next === lang) return;
        lang = next;
        try { window.localStorage.setItem(KEY, lang); } catch (e) { /* fica só nesta sessão */ }
        apply();
        listeners.forEach(function (fn) { fn(lang); });
    }

    return {
        t: t,
        message: msg,
        apply: apply,
        setLang: setLang,
        lang: function () { return lang; },
        onChange: function (fn) { listeners.push(fn); },
        EN: EN,
        SAME_IN_BOTH: SAME_IN_BOTH,
        _setLangForTests: function (l) { lang = l; }
    };
})();

var tr = HSI18n.t;
var trMsg = HSI18n.message;

// Os scripts ficam no fim do <body>: a tela já existe aqui.
HSI18n.apply();
