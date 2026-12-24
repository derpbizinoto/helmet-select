# Novidades

## 1.2.0

- **Sequência inteira** não usa mais o Monitor de origem, que apagava o que estava nas faixas vazias do item. O painel agora copia a sequência do item e cola na sua, sozinho, com o **Sobrepor** ou **Inserir** escolhido e nas faixas selecionadas. As transições de vídeo e de áudio vêm junto. Quem aperta as teclas é o Helmet Select Hotkeys, que precisa estar aberto e atualizado para a 1.2.0. Sem ele, o painel diz o que apertar.
- Os itens entram a partir das **faixas selecionadas na timeline** (V e A). Com todas ou nenhuma selecionada, ficam nas faixas em que foram salvos. O painel salva o projeto a cada uso para saber quais estão selecionadas. A faixa de destino pelo nome continua valendo primeiro.
- Saíram o **Subir faixas**, o **Grupo aleatório** e a **transição escolhida no Editar**. As transições do próprio item continuam entrando. Grupos salvos somem da biblioteca; os itens deles ficam.
- Ao salvar um item, a sequência dele fica na pasta **Helmet Select** do painel Projeto, em vez de ser apagada. Assim, usar o item no mesmo projeto não precisa importá-lo: essa importação chegou a travar o Premiere por alguns minutos.
- Se o arquivo da biblioteca não abrir ou estiver danificado, o painel avisa e não mexe nele. Antes, ele podia começar uma biblioteca vazia e gravar por cima.
- **Helmet Select Hotkeys:** os atalhos agora aceitam teclas simuladas, como as do Stream Deck. E o programa recusa conexões de páginas da web.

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
