# Novidades

## 1.1.0

- As **transições de vídeo do item entram sozinhas**: o painel lê o arquivo do item e recria cada uma, com a duração e o alinhamento dela. Itens já salvos funcionam sem salvar de novo.
- Modo de colar por item, no **Editar**: **Automático** (o novo padrão), **Clipe a clipe** e **Sequência inteira**. Quando o item tem transição de áudio ou com ajustes personalizados, o Automático **pergunta antes de colar**: adicionar sem isso ou abrir no Monitor de origem. Itens que já usavam a Sequência inteira continuam nela.
- A transição escolhida no Editar entra no lugar das do item. A opção vazia agora se chama **Usar as do item**.
- Se o Premiere recusar uma transição, as outras entram assim mesmo. O painel diz quantas entraram, quantas falharam e por quê, e quantos Ctrl+Z desfazem.
- Transições de áudio continuam de fora ao colar clipe a clipe, porque a API não tem como criá-las.

## 1.0.0 — primeira versão

- Biblioteca de seleções da timeline: **Salvar seleção** guarda os clipes selecionados, com efeitos, keyframes e a posição de cada clipe; um clique cola o item no playhead.
- Teclas **1 a 9** com o painel em foco, e **Ctrl+Alt+1 a 9** com o Premiere na frente pelo programinha **Helmet Select Hotkeys** (vem no .zip, com instalador próprio).
- Sobrepor ou Inserir (empurrando todas as faixas), subir faixas ou faixa de destino pelo nome, ajustar até o próximo corte, colar em cada clipe selecionado.
- **Só efeitos** (experimental): copia só os efeitos do item para os clipes selecionados; keyframes Bézier viram lineares com o mesmo movimento.
- Grupo aleatório, transição escolhida por item e o modo **Sequência inteira** (pelo Monitor de origem, com as transições do item).
- **Selecionar vários** para apagar muitos itens de uma vez.
- **Abrir a pasta de itens** no Explorador.
- **Limpar a pasta de itens** (manda para a lixeira os restos de itens apagados) e **Esvaziar a lixeira**.
- Perfis com exportar e importar, pasta da biblioteca à escolha, mídia referenciada ou copiada.
- Inglês e português (**Language / Idioma**).
- Instalação pelo pacote `.ccx` (dois cliques; o app Creative Cloud instala).
