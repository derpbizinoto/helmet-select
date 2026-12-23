// ui/panel.js — Helmet Select
// Liga a tela (index.html) à biblioteca (core/library.js), aos arquivos (premiere/files.js) e ao
// Premiere (premiere/ppro.js). A pasta da biblioteca é a escolhida pelo usuário (lembrada pelo
// token do UXP e pelo caminho) ou, se nenhuma, <pasta de dados do plugin>/biblioteca:
//   biblioteca.json        perfis e itens
//   itens/*.prproj         um projeto pequeno por item
//   itens/*_midia/         a mídia copiada junto (quando o perfil pede)
//   lixeira/               itens apagados (o arquivo não some de vez)
(function () {
    "use strict";

    var L = HSLibrary;
    var P = HSPremiere;
    var F = HSFiles;
    var E = HSEffects;

    var OPTS_KEY = "helmetselect.insertOptions";
    var CARDS_KEY = "helmetselect.cards";
    var FOLDER_KEY = "helmetselect.libraryFolder";   // { token, path }

    var state = {
        lib: null,
        query: "",
        editingId: null,
        busy: false,
        confirm: null,
        paste: null,    // item esperando a resposta da caixa "Como adicionar"
        folderMissing: "",
        lastPick: {},   // grupo aleatório -> último item sorteado (para não repetir)
        libOk: false,   // false: a biblioteca não abriu (não grava nem limpa nada até abrir)
        picking: false, // "Selecionar vários": clicar marca o item em vez de usar
        picked: {},     // id -> true
        opts: { insert: false, vOffset: 0, aOffset: 0, effects: false, fit: false, each: false }
    };

    function $(id) { return document.getElementById(id); }
    function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
    function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
    function show(el, yes) { if (el) el.style.display = yes ? "" : "none"; }
    function isDisabled(el) { return /(^|\s)is-disabled(\s|$)/.test(el.className); }
    function on(id, ev, fn) {
        var el = $(id);
        el.addEventListener(ev, function (e) {
            if (ev === "click" && isDisabled(el)) return;
            return fn.call(this, e);
        });
    }

    // ---------- log e status ----------
    var logLines = [];
    function stamp() {
        var d = new Date();
        return [d.getHours(), d.getMinutes(), d.getSeconds()].map(function (n) { return (n < 10 ? "0" : "") + n; }).join(":");
    }
    function log(text) {
        logLines.push(stamp() + "  " + text);
        if (logLines.length > 400) logLines.splice(0, logLines.length - 400);
        $("log").textContent = logLines.join("\n");
    }
    function status(text, kind) {
        setText($("status"), text);
        $("status").className = "status" + (kind ? " " + kind : "");
    }

    // Uma ação por vez; erro sempre visível na barra de status e no log.
    function run(label, fn) {
        if (state.busy) { status(tr("Espere a ação anterior terminar."), "warn"); return Promise.resolve(); }
        state.busy = true;
        status(label + "…");
        log("== " + label);
        return Promise.resolve().then(fn).then(function (msg) {
            if (msg) { status(msg, "ok"); log(msg); } else status("");
        }, function (e) {
            var m = trMsg((e && e.message) ? e.message : String(e));
            status(tr("Erro: {0}", m), "error");
            log("ERRO: " + ((e && e.message) || e));
        }).then(function () { state.busy = false; });
    }

    // ---------- arquivos ----------
    var folders = null;
    var pathIn = F.join;

    function savedFolder() {
        try { return JSON.parse(window.localStorage.getItem(FOLDER_KEY) || "null"); } catch (e) { return null; }
    }
    async function rememberFolder(folder) {
        var token = "";
        try { token = await F.tokenFor(folder); } catch (e) { log("AVISO: sem token para a pasta (" + e.message + ")"); }
        try { window.localStorage.setItem(FOLDER_KEY, JSON.stringify({ token: token, path: folder.nativePath })); }
        catch (e) { throw new Error(tr("Não consegui guardar a escolha da pasta.")); }
    }

    // A pasta escolhida (pelo token; se ele falhar, pelo caminho). Se ela não abrir (por exemplo,
    // o Google Drive ainda não montou), usa a padrão e avisa; a escolha continua guardada.
    async function getFolders() {
        if (folders) return folders;
        var saved = savedFolder();
        var base = null, custom = false;
        state.folderMissing = "";
        if (saved) {
            base = await F.folderFromToken(saved.token);
            if (!base && saved.path) { var e = await F.entryAt(saved.path); base = (await F.folderExists(e)) ? e : null; }
            if (base) custom = true;
            else { state.folderMissing = saved.path || "?"; log("AVISO: não abri a pasta escolhida (" + state.folderMissing + "). Usando a padrão."); }
        }
        if (!base) base = await F.sub(await F.dataFolder(), "biblioteca");
        folders = { base: base, custom: custom, items: await F.sub(base, "itens"), trash: await F.sub(base, "lixeira") };
        return folders;
    }

    async function loadLib() {
        state.libOk = false;
        folders = null;
        var f = await getFolders();
        var text = await F.readText(f.base, "biblioteca.json");
        state.lib = L.parse(text, tr("Geral"));
        state.libOk = true;
        if (!text) await saveLib();
        log("biblioteca: " + f.base.nativePath + " (" + state.lib.items.length + " itens)");
    }
    async function saveLib() {
        // sem isso, uma biblioteca que não abriu seria gravada vazia por cima da verdadeira
        if (!state.libOk) throw new Error(tr("A biblioteca não abriu. Use Recarregar antes de mudar alguma coisa."));
        var f = await getFolders();
        await F.writeText(f.base, "biblioteca.json", L.stringify(state.lib));
    }

    // Manda um arquivo ou pasta de "itens" para a lixeira (não apaga de vez).
    async function trashEntry(name) {
        var f = await getFolders();
        var entry = await F.child(f.items, name);
        if (!entry) return false;
        try { await entry.moveTo(f.trash, { overwrite: true }); return true; }
        catch (e) {
            try {
                if (entry.isFolder) { await F.copyFolder(entry, f.trash, entry.name); await removeTree(entry); }
                else { await entry.copyTo(f.trash, { overwrite: true }); await entry.delete(); }
                return true;
            } catch (e2) {
                if (/busy|locked/i.test(e2.message)) log("AVISO: " + name + " ficou em itens: a mídia está em uso no projeto aberto. Pode apagar depois, com o Premiere fechado.");
                else log("AVISO: não mandei " + name + " para a lixeira (" + e2.message + ")");
                return false;
            }
        }
    }
    async function removeTree(folder) {
        var list = (await folder.getEntries()) || [];
        for (var i = 0; i < list.length; i++) {
            if (list[i].isFolder) await removeTree(list[i]); else await list[i].delete();
        }
        await folder.delete();
    }
    async function trashItem(it) {
        if (L.isRandom(it)) return;
        await trashEntry(it.file);
        if (it.media) await trashEntry(L.mediaFolderName(it));
    }
    async function entryNames(folder) {
        return ((await folder.getEntries()) || []).map(function (e) { return e.name; });
    }

    // ---------- desenho ----------
    function currentProfile() { return L.profileById(state.lib, state.lib.currentProfile); }

    function fillSelect(el, list, value) {
        clear(el);
        list.forEach(function (it) {
            var op = document.createElement("option");
            op.setAttribute("value", it.value);
            if (it.value === value) op.setAttribute("selected", "selected");
            op.textContent = it.label;
            el.appendChild(op);
        });
        el.value = value;
    }

    function profileOptions() {
        return state.lib.profiles.map(function (p) { return { value: p.id, label: p.name }; });
    }

    function groupName(id) {
        var g = id ? L.itemById(state.lib, id) : null;
        return g ? g.name : "";
    }

    function itemInfo(it) {
        if (L.isRandom(it)) return tr("grupo aleatório · {0} item(ns)", L.groupMembers(state.lib, it.id).length);
        var parts = [];
        if (it.video) parts.push(tr("{0} vídeo", it.video));
        if (it.audio) parts.push(tr("{0} áudio", it.audio));
        if (it.durationTicks) parts.push(tr("{0} s", String(L.seconds(it.durationTicks)).replace(".", HSI18n.lang() === "pt" ? "," : ".")));
        if (it.media) parts.push(tr("mídia junto"));
        var tracks = [it.videoTrack, it.audioTrack].filter(Boolean);
        if (tracks.length) parts.push(tr("faixa {0}", tracks.join(" / ")));
        if (it.group && groupName(it.group)) parts.push(tr("no grupo {0}", groupName(it.group)));
        return parts.join(" · ");
    }

    function render() {
        fillSelect($("profileSelect"), profileOptions(), state.lib.currentProfile);
        renderList();
        renderEditor();
        renderSave();
        renderFolder();
        renderPaste();
    }

    function renderSave() {
        var p = currentProfile();
        $("chipCopyMedia").className = "chip" + (p && p.copyMedia ? " on" : "");
        setText($("copyMediaState"), p && p.copyMedia ? tr("Ligado para o perfil {0}.", p.name) : tr("Desligado para o perfil {0}: a mídia fica onde está.", p ? p.name : ""));
    }

    function renderFolder() {
        if (!folders) return;
        setText($("libPath"), folders.base.nativePath + (folders.custom ? "" : "  " + tr("(pasta padrão)")));
        show($("btnDefaultFolder"), folders.custom || !!state.folderMissing);
    }

    function renderList() {
        var list = $("itemList");
        clear(list);
        var items = L.listItems(state.lib, state.lib.currentProfile, state.query);
        var total = L.listItems(state.lib, state.lib.currentProfile, "").length;
        setText($("listCount"), tr("{0} item(ns)", total));
        renderPickBar();
        if (!items.length) {
            var empty = document.createElement("div");
            empty.className = "empty";
            empty.textContent = total ? tr("Nenhum item com esse nome.") : tr("Nenhum item neste perfil. Selecione clipes na timeline e use Salvar seleção.");
            list.appendChild(empty);
            return;
        }
        items.forEach(function (it) {
            var row = document.createElement("div");
            var picked = state.picking && !!state.picked[it.id];
            row.className = "item-row" + (picked ? " picked" : (!state.picking && it.id === state.editingId ? " selected" : ""));
            row.setAttribute("data-id", it.id);
            row.setAttribute("title", state.picking ? tr("Clique para marcar ou desmarcar") : tr("Clique para usar no playhead"));

            if (state.picking) {
                var box = document.createElement("div");
                box.className = "pick-box" + (picked ? " on" : "");
                box.textContent = picked ? "✓" : "";
                row.appendChild(box);
            }

            var key = document.createElement("div");
            key.className = "hotkey" + (it.hotkey ? "" : " none");
            key.textContent = it.hotkey ? String(it.hotkey) : "";
            row.appendChild(key);

            var text = document.createElement("div");
            text.className = "item-text";
            var name = document.createElement("div");
            name.className = "item-name";
            name.textContent = it.name;
            var info = document.createElement("div");
            info.className = "item-info";
            info.textContent = itemInfo(it);
            text.appendChild(name);
            text.appendChild(info);
            row.appendChild(text);

            if (!state.picking) {
                var edit = document.createElement("div");
                edit.className = "btn btn-ghost btn-sm item-edit";
                edit.setAttribute("role", "button");
                edit.setAttribute("data-edit", it.id);
                edit.textContent = tr("Editar");
                row.appendChild(edit);
            }

            list.appendChild(row);
        });
    }

    // ---------- selecionar vários ----------
    // só os marcados que estão à vista (perfil atual e busca atual)
    function pickedIds() {
        return L.listItems(state.lib, state.lib.currentProfile, state.query)
            .filter(function (it) { return state.picked[it.id]; })
            .map(function (it) { return it.id; });
    }
    function renderPickBar() {
        show($("pickBar"), state.picking);
        show($("listHint"), !state.picking);
        show($("btnPickMode"), !state.picking);
        if (!state.picking) return;
        var n = pickedIds().length;
        setText($("pickCount"), tr("{0} selecionado(s)", n));
        $("btnPickDelete").className = "btn btn-danger btn-sm" + (n ? "" : " is-disabled");
    }
    function setPicking(on) {
        state.picking = on;
        state.picked = {};
        if (on) state.editingId = null;
        renderList(); renderEditor();
    }
    function pickAll(on) {
        state.picked = {};
        if (on) L.listItems(state.lib, state.lib.currentProfile, state.query).forEach(function (it) { state.picked[it.id] = true; });
        renderList();
    }
    function deletePicked() {
        var ids = pickedIds();
        if (!ids.length) return;
        ask(tr("Apagar {0} item(ns)? Os arquivos vão para a lixeira do Helmet Select. Os itens de um grupo apagado continuam na biblioteca.", ids.length), function () {
            run(tr("Apagando"), async function () {
                var r = L.removeItems(state.lib, ids);
                for (var i = 0; i < r.removedItems.length; i++) {
                    status(tr("Apagando {0} ({1} de {2})…", r.removedItems[i].name, i + 1, r.removedItems.length));
                    await trashItem(r.removedItems[i]);
                }
                state.lib = r.lib;
                state.picked = {};
                await saveLib();
                render();
                return tr("{0} item(ns) apagado(s).", r.removedItems.length);
            });
        });
    }

    function renderEditor() {
        var it = state.editingId ? L.itemById(state.lib, state.editingId) : null;
        if (!it) state.editingId = null;
        show($("editor"), !!it);
        if (!it) return;
        setText($("editorTitle"), tr("Item: {0}", it.name));
        $("editName").value = it.name;
        fillSelect($("editProfile"), profileOptions(), it.profileId);
        var keys = [{ value: "", label: tr("Sem atalho") }];
        for (var n = 1; n <= 9; n++) {
            var holder = L.itemByHotkey(state.lib, it.profileId, n);
            keys.push({ value: String(n), label: String(n) + (holder && holder.id !== it.id ? " (" + holder.name + ")" : "") });
        }
        fillSelect($("editHotkey"), keys, it.hotkey ? String(it.hotkey) : "");
        var random = L.isRandom(it);
        show($("btnMove"), !random);
        ["rowMedia", "rowVideoTrack", "rowAudioTrack", "rowReadTracks", "rowGroup", "rowPaste", "rowPasteHint"].forEach(function (r) { show($(r), !random); });
        // transição escolhida: na Sequência inteira não há o que escolher (as do item vêm junto)
        ["rowTransition", "rowTransitionOpts", "rowTransitionAlign", "rowTransitionHint"].forEach(function (r) { show($(r), !random && it.paste !== "whole"); });
        show($("rowMembers"), random);
        if (random) {
            var members = L.groupMembers(state.lib, it.id).map(function (m) { return m.name; });
            setText($("editMembers"), members.length ? members.join(", ") : tr("Nenhum ainda. Abra o Editar de um item e escolha este grupo."));
            return;
        }
        var groups = [{ value: "", label: tr("Nenhum") }].concat(state.lib.items.filter(function (g) {
            return L.isRandom(g) && g.profileId === it.profileId;
        }).map(function (g) { return { value: g.id, label: g.name }; }));
        fillSelect($("editGroup"), groups, it.group || "");
        setText($("editMedia"), it.media ? tr("Dentro da biblioteca (viaja junto)") : tr("Referenciada (os arquivos ficam onde estão)"));
        show($("btnCopyMedia"), !it.media);
        $("editVideoTrack").value = it.videoTrack || "";
        $("editAudioTrack").value = it.audioTrack || "";
        fillSelect($("editPaste"), [
            { value: "auto", label: tr("Automático (recomendado)") },
            { value: "clips", label: tr("Clipe a clipe") },
            { value: "whole", label: tr("Sequência inteira") }
        ], it.paste);
        if (it.paste !== "whole") renderTransition(it);
    }

    function setPaste() {
        var id = state.editingId;
        var paste = $("editPaste").value;
        run(tr("Modo de colar"), async function () {
            state.lib = L.updateItem(state.lib, id, { paste: paste });
            await saveLib();
            forgetPaste(id);
            render();
            if (paste === "whole") return tr("O item agora abre no Monitor de origem, com as transições dele. Você cola com . (Sobrepor) ou , (Inserir).");
            return paste === "clips" ? tr("O item agora entra sempre clipe a clipe, com as transições dele nos ajustes padrão.")
                                     : tr("O item agora entra clipe a clipe, e o painel pergunta antes se isso for perder alguma transição.");
        });
    }

    // ---------- transição do item ----------
    // A lista vem do Premiere (getVideoTransitionMatchNames) uma vez só; as mais comuns primeiro.
    var COMMON_TRANSITIONS = ["cross dissolve new", "cross dissolve", "dip to black", "dip to white", "film dissolve"];
    function loadTransitionNames() {
        if (state.transNames || state.transLoading) return;
        state.transLoading = true;
        P.transitionNames().then(function (names) {
            var rank = function (n) { var i = COMMON_TRANSITIONS.indexOf(L.transitionLabel(n).toLowerCase()); return i < 0 ? 99 : i; };
            state.transNames = names.slice().sort(function (a, b) {
                return rank(a) - rank(b) || L.transitionLabel(a).localeCompare(L.transitionLabel(b));
            });
        }, function (e) {
            state.transNames = [];
            log(tr("Não consegui ler a lista de transições: {0}", (e && e.message) || String(e)));
        }).then(function () { state.transLoading = false; renderEditor(); });
    }
    function renderTransition(it) {
        var t = it.transition || { matchName: "", frames: 15, where: "cuts", align: 0.5 };
        loadTransitionNames();
        var names = state.transNames || [];
        if (t.matchName && names.indexOf(t.matchName) < 0) names = [t.matchName].concat(names);
        var first = state.transNames ? tr("Usar as do item") : tr("Carregando lista…");
        fillSelect($("editTransition"), [{ value: "", label: first }].concat(names.map(function (n) { return { value: n, label: L.transitionLabel(n) }; })), t.matchName);
        $("editTransFrames").value = String(t.frames);
        fillSelect($("editTransWhere"), [
            { value: "cuts", label: tr("Nos cortes entre clipes") },
            { value: "start", label: tr("No começo") },
            { value: "end", label: tr("No fim") },
            { value: "edges", label: tr("No começo e no fim") },
            { value: "all", label: tr("Cortes, começo e fim") }
        ], t.where);
        // alinhamento (só nos cortes entre clipes)
        fillSelect($("editTransAlign"), [
            { value: "0", label: tr("Começa no corte") },
            { value: "0.5", label: tr("Centralizada no corte") },
            { value: "1", label: tr("Termina no corte") }
        ], String(typeof t.align === "number" ? t.align : 0.5));
    }
    function saveTransition() {
        var id = state.editingId;
        run(tr("Transição"), async function () {
            var t = { matchName: $("editTransition").value, frames: Number($("editTransFrames").value), where: $("editTransWhere").value, align: Number($("editTransAlign").value) };
            state.lib = L.updateItem(state.lib, id, { transition: t });
            await saveLib();
            forgetPaste(id);
            render();
            var it = L.itemById(state.lib, id);
            return it.transition.matchName
                ? tr("Transição salva: {0}, {1} quadro(s). Ela entra ao colar o item.", L.transitionLabel(it.transition.matchName), it.transition.frames)
                : tr("O item usa as transições dele.");
        });
    }

    function renderOptions() {
        $("chipModeClips").className = "chip" + (state.opts.effects ? "" : " on");
        $("chipModeEffects").className = "chip" + (state.opts.effects ? " on" : "");
        $("chipFit").className = "chip" + (state.opts.fit ? " on" : "");
        $("chipEach").className = "chip" + (state.opts.each ? " on" : "");
        $("chipOverwrite").className = "chip" + (state.opts.insert ? "" : " on");
        $("chipInsert").className = "chip" + (state.opts.insert ? " on" : "");
        $("vOffset").value = String(state.opts.vOffset);
        $("aOffset").value = String(state.opts.aOffset);
    }

    // ---------- confirmação ----------
    // A barra fica embaixo da lista; com "after", aparece logo depois desse elemento (perto do
    // botão clicado).
    var confirmHome = null;
    function ask(text, fn, after) {
        var bar = $("confirmBar");
        if (!confirmHome) confirmHome = { parent: bar.parentNode, next: bar.nextSibling };
        if (after) after.parentNode.insertBefore(bar, after.nextSibling);
        else if (bar.parentNode !== confirmHome.parent) confirmHome.parent.insertBefore(bar, confirmHome.next);
        state.confirm = fn;
        setText($("confirmText"), text);
        show(bar, true);
    }
    function closeConfirm() { state.confirm = null; show($("confirmBar"), false); }

    // ---------- ações: itens ----------
    // Grupo aleatório: sorteia um item do grupo (sem repetir o último, quando há mais de um).
    function resolveItem(it) {
        if (!L.isRandom(it)) return it;
        var pick = L.pickRandom(L.groupMembers(state.lib, it.id), state.lastPick[it.id]);
        if (!pick) throw new Error(tr("O grupo {0} está vazio. Abra o Editar de um item e escolha este grupo.", it.name));
        state.lastPick[it.id] = pick.id;
        log("sorteado do grupo " + it.name + ": " + pick.name);
        return pick;
    }

    function useItem(id) {
        var chosen = L.itemById(state.lib, id);
        if (!chosen) return;
        run(tr("Usando {0}", chosen.name), async function () {
            closePaste();
            var it = resolveItem(chosen);
            return await placeItem(it, it !== chosen ? tr("Sorteado: {0}.", it.name) + " " : "", "");
        }).then(function () { if (state.paste) $("status").className = "status warn"; });   // nada entrou ainda
    }

    // answer: "" (primeira vez) ou a resposta da caixa "Como adicionar" ("clips" ou "whole").
    async function placeItem(it, msg, answer) {
        var f = await getFolders();
        var ctx = await P.getContext();
        var file = pathIn(f.items, it.file);
        var relinked = await relinkIfMoved(it, f, file);
        var fresh = L.itemById(state.lib, it.id);
        if (state.opts.effects && !answer) msg += effectsMessage(it, await E.applyItemEffects(ctx, fresh, file, log));
        else msg += await pasteItem(ctx, fresh, file, answer);
        if (relinked) msg += " " + tr("A mídia do item foi religada à pasta atual da biblioteca (só desta vez).");
        return msg;
    }

    // Cola pelo modo do item (L.decidePaste): clipe a clipe ou pela Sequência inteira. Se clipe a
    // clipe perderia alguma coisa, abre a caixa e não mexe na timeline até a resposta.
    async function pasteItem(ctx, it, file, answer) {
        var read = null, error = "";
        if (it.paste !== "whole") {
            try { read = await P.readItemTransitions(it, file); }
            catch (e) { error = (e && e.message) || String(e); log("ERRO ao ler as transições do item: " + error); }
        }
        var d = L.decidePaste(it, state.opts, read && read.transitions, read ? read.audio : 0);
        if (answer) { d.use = answer; d.answered = true; }
        log("modo de colar: " + it.paste + " → " + (d.use === "ask" ? "perguntar" : d.use === "whole" ? "sequência inteira" : "clipe a clipe") + " (" + (answer ? "escolhido na caixa" : d.reason) + ")");
        if (!answer) {
            d.custom.forEach(function (t) { log("transição personalizada: " + transitionName(t) + " (" + t.reasons.join("; ") + ")"); });
            d.unknown.forEach(function (t) {
                log("não sei se a transição " + transitionName(t) + " é personalizada (" + t.reasons.join("; ") + "): entra com os ajustes padrão");
                log("valores de " + t.matchName + ": " + t.values);
            });
        }
        if (d.use === "ask") {
            state.paste = { id: it.id, custom: d.source === "manual" ? [] : d.custom.map(transitionName), audio: read.audio, conflicts: d.conflicts };
            renderPaste();
            return tr("{0} ainda não entrou: escolha acima como adicionar.", it.name);
        }
        if (d.use === "whole") return sourceMessage(it, await P.openInSource(ctx, it, file, log));
        var source = d.source === "manual" ? { manual: true } : { transitions: read && read.transitions, fileClips: read && read.clips };
        return insertMessage(it, await P.insertItem(ctx, it, file, state.opts, source, log), d, read, error);
    }

    // ---------- caixa "Como adicionar" ----------
    // Fica entre a área que rola e a barra de status: aparece sempre, mesmo com a Biblioteca
    // fechada ou a lista rolada. state.paste = o item que espera a resposta.
    function renderPaste() {
        var p = state.paste, it = p && L.itemById(state.lib, p.id);
        if (it) {
            var text = [];
            if (p.audio) text.push(tr("Tem {0} transição(ões) de áudio, que o painel não consegue recriar.", p.audio));
            if (p.custom.length) text.push(tr("Transição com ajustes personalizados, que o painel não consegue recriar: {0}.", nameList(p.custom)));
            text.push(tr("Pelo Monitor de origem o item entra como foi salvo: ele abre lá e você cola com . (ponto) ou , (vírgula)."));
            if (p.conflicts.length) {
                var labels = { each: tr("Em cada clipe selecionado"), fit: tr("Ajustar até o próximo corte"), offset: tr("Subir faixas"), track: tr("Faixa de destino pelo nome"), manual: tr("a transição escolhida no Editar") };
                text.push(tr("Lá não vale: {0}.", p.conflicts.map(function (c) { return labels[c]; }).join(", ")));
            }
            setText($("pasteTitle"), tr("Como adicionar {0}?", it.name));
            setText($("pasteText"), text.join(" "));
            setText($("btnPasteClips"), p.audio && p.custom.length ? tr("Adicionar sem isso")
                                      : p.audio ? tr("Adicionar sem a transição de áudio") : tr("Adicionar com os ajustes padrão"));
        }
        else state.paste = null;   // o item foi apagado
        show($("pasteBox"), !!it);
        fitContent();
    }
    function closePaste() { state.paste = null; renderPaste(); }
    // o modo ou a transição do item mudou no Editar: a pergunta aberta não vale mais
    function forgetPaste(id) { if (state.paste && state.paste.id === id) closePaste(); }
    function answerPaste(answer) {
        var it = state.paste && L.itemById(state.lib, state.paste.id);
        if (!it) { closePaste(); return; }
        run(tr("Usando {0}", it.name), async function () {
            var msg = await placeItem(it, "", answer);
            closePaste();   // só agora: se der erro (falta selecionar clipes, por exemplo), a caixa fica
            return msg;
        });
    }
    function cancelPaste() {
        if (state.busy) return;
        closePaste();
        status(tr("Nada foi adicionado."));
    }

    function transitionName(t) { return t.displayName || L.transitionLabel(t.matchName); }
    function nameList(names) { return names.filter(function (n, i) { return names.indexOf(n) === i; }).join(", "); }

    // O que aconteceu com as transições ao colar clipe a clipe.
    function transitionsMessage(t, d, read, error) {
        var out = [];
        if (t.added) out.push(tr("{0} transição(ões) colada(s).", t.added));
        if (t.shortened) out.push(tr("{0} transição(ões) encurtada(s) para caber no clipe.", t.shortened));
        if (t.dropped) out.push(tr("{0} transição(ões) ficaram de fora: não cabem no clipe ajustado.", t.dropped));
        if (t.error) out.push(tr("As transições não entraram: {0}", trMsg(t.error)));
        var failed = 0, reasons = [];
        (t.problems || []).forEach(function (p) {
            failed += p.names.length;
            var names = nameList(p.names);
            reasons.push(p.why === "missing" ? tr("não instalada neste Premiere: {0}", names)
                       : p.why === "refused" ? tr("o Premiere recusou: {0}", names)
                                             : tr("sem clipe correspondente: {0}", names));
        });
        if (failed) out.push(tr("{0} transição(ões) não entraram ({1}). Veja o Log.", failed, reasons.join("; ")));
        if (d.answered && d.reason === "custom") out.push(tr("Os ajustes personalizados voltaram ao padrão: {0}.", nameList(d.custom.map(transitionName))));
        if (d.source === "file" && !read) out.push(tr("Não consegui ler as transições do item, e os clipes entraram sem elas: {0}", trMsg(error)));
        if (read && read.audio) out.push(d.answered ? tr("{0} transição(ões) de áudio ficaram de fora.", read.audio)
                                                    : tr("O item tem {0} transição(ões) de áudio: só a Sequência inteira pode levá-las.", read.audio));
        return out.join(" ");
    }

    function firstUseMessage(r, undoText) {
        if (r.imported && r.binned) return tr("Primeira vez neste projeto: a sequência do item ficou guardada na pasta Helmet Select do painel Projeto.") + " " + undoText;
        if (r.imported) return tr("Primeira vez neste projeto: a sequência do item foi importada.") + " " + undoText;
        return undoText;
    }

    function insertMessage(it, r, d, read, error) {
        var msg = r.places > 1 ? tr("{0} em {1} lugares ({2} clipe(s)).", it.name, r.places, r.count)
                               : (state.opts.each ? tr("{0} no clipe selecionado ({1} clipe(s)).", it.name, r.count) : tr("{0} no playhead ({1} clipe(s)).", it.name, r.count));
        var f = r.fit || {};
        if (r.nativeInsert) msg += " " + tr("O Premiere não deixou empurrar todas as faixas: só as faixas que receberam o item andaram para a direita.");
        if (f.ignored) msg += " " + tr("Ajustar até o corte só funciona com Sobrepor: o item entrou inteiro.");
        else if (f.noCut) msg += " " + tr("Não há corte depois do playhead: o item entrou inteiro.");
        else if (f.asked && f.noLengthen) msg += " " + tr("O Premiere não deixou esticar: os clipes curtos ficaram como estavam.");
        var trans = transitionsMessage(r.transitions, d, read, error);
        if (trans) msg += " " + trans;
        var undos = 1 + (f.corrected ? 1 : 0) + (r.transitions.steps || 0);
        msg += " " + firstUseMessage(r, undos > 1 ? tr("{0} Ctrl+Z desfazem os clipes.", undos) : tr("Um Ctrl+Z desfaz os clipes."));
        if (r.count > 1 && !state.opts.each) msg += " " + (r.selected ? tr("Os clipes ficaram selecionados: Ctrl+L liga vídeo e áudio.") : tr("Vídeo e áudio entram separados: selecione e use Ctrl+L para ligar."));
        if (r.missingTracks && r.missingTracks.length) msg += " " + tr("Faixa não encontrada: {0}. Usei Subir faixas.", r.missingTracks.join(", "));
        return msg;
    }

    // Sequência inteira: o painel abre o item no Monitor de origem e a pessoa cola com . ou ,
    function sourceMessage(it, r) {
        var msg = tr("{0} está no Monitor de origem. Clique na timeline e aperte . (ponto) para Sobrepor ou , (vírgula) para Inserir no playhead.", it.name);
        var u = r.used || { video: [], audio: [] };
        var names = u.video.map(function (n) { return "V" + n; }).concat(u.audio.map(function (n) { return "A" + n; }));
        if (names.length) msg += " " + tr("O item usa as faixas de origem {0}: na coluna da esquerda da timeline, esses quadradinhos precisam estar azuis.", names.join(", "));
        msg += " " + tr("Deixe desligado o botão de aninhamento.");
        if (!r.marked) msg += " " + tr("Não consegui marcar a entrada e a saída: o Monitor mostra a sequência inteira, com o vazio antes do item.");
        if (r.moved) msg += " " + tr("O playhead recuou para o item cair alinhado ao marcador de início: não mexa nele antes de apertar a tecla.");
        else if (r.lead > 0) msg += " " + tr("O item começa antes do marcador de início e não consegui recuar o playhead: ele vai entrar mais à direita.");
        if (state.opts.each || state.opts.fit || state.opts.insert) msg += " " + tr("Inserir, Em cada clipe selecionado e Ajustar até o corte não valem nesse modo: escolha Sobrepor ou Inserir pela tecla.");
        if (r.imported) msg += " " + (r.binned ? tr("Primeira vez neste projeto: a sequência do item ficou guardada na pasta Helmet Select do painel Projeto.") : tr("Primeira vez neste projeto: a sequência do item foi importada."));
        return msg;
    }

    function effectsMessage(it, r) {
        var msg = tr("Efeitos de {0} copiados para {1} de {2} clipe(s) ({3} ajuste(s)).", it.name, r.applied, r.targets, r.done);
        if (r.applied && !r.done && !r.added && !r.failed) msg += " " + tr("Nada mudou: os clipes desse tipo no item não têm efeitos ou valores diferentes para copiar.");
        if (r.skipped) msg += " " + tr("{0} clipe(s) sem par no item (vídeo só recebe de vídeo, áudio de áudio).", r.skipped);
        if (r.unreadable) msg += " " + tr("{0} valor(es) que a API não lê ficaram de fora (como curvas do Lumetri).", r.unreadable);
        if (r.failed) msg += " " + tr("{0} ajuste(s) falharam: veja o Log.", r.failed);
        msg += " " + firstUseMessage(r, tr("Pode precisar de vários Ctrl+Z para desfazer."));
        return msg;
    }

    // Item com mídia junto, numa biblioteca que mudou de lugar (outra pasta, outro computador,
    // perfil importado): aponta o .prproj para a pasta _midia de agora, uma vez só.
    async function relinkIfMoved(it, f, file) {
        if (!it.media) return false;
        var mf = await F.child(f.items, L.mediaFolderName(it));
        if (!mf || !mf.isFolder) { log("AVISO: a pasta de mídia do item não existe mais: " + L.mediaFolderName(it)); return false; }
        if (L.samePath(it.mediaDir, mf.nativePath)) return false;
        status(tr("Religando a mídia de {0} (só desta vez)…", it.name));
        var r = await P.relinkItemMedia(file, mf, log);
        if (r.missing.length) log("AVISO: " + r.missing.length + " arquivo(s) de mídia faltando");
        state.lib = L.updateItem(state.lib, it.id, { mediaDir: mf.nativePath });
        await saveLib();
        return true;
    }

    function saveSelection() {
        var name = String($("itemName").value || "").trim();
        run(tr("Salvando seleção"), async function () {
            var it = L.newItem(state.lib, name, state.lib.currentProfile);
            var f = await getFolders();
            var ctx = await P.getContext();
            var mediaFolder = currentProfile().copyMedia ? await F.sub(f.items, L.mediaFolderName(it)) : null;
            var data = await P.saveSelection(ctx, it, pathIn(f.items, it.file), log, mediaFolder);
            var mr = data.mediaResult;
            delete data.mediaResult;
            Object.keys(data).forEach(function (k) { it[k] = data[k]; });
            if (mediaFolder && mr) { it.media = true; it.mediaDir = mediaFolder.nativePath; }
            state.lib = L.addItem(state.lib, it);
            await saveLib();
            $("itemName").value = "";
            renderList();
            var msg = tr("Item salvo: {0} ({1}).", it.name, itemInfo(it));
            if (mediaFolder) msg += " " + (mr ? mediaMessage(mr) : tr("A mídia não foi copiada; veja o Log."));
            return msg;
        });
    }

    function mediaMessage(r) {
        var msg = tr("Mídia copiada: {0} arquivo(s).", r.files);
        if (r.missing.length) msg += " " + tr("{0} arquivo(s) não encontrado(s) ficaram como estavam.", r.missing.length);
        return msg;
    }

    function toggleCopyMedia() {
        var p = currentProfile();
        state.lib = L.setProfileCopyMedia(state.lib, p.id, !p.copyMedia);
        renderSave();
        saveLib().catch(function (e) { log("AVISO: " + e.message); });
    }

    function copyMediaForItem() {
        var it = L.itemById(state.lib, state.editingId);
        if (!it) return;
        run(tr("Copiando a mídia de {0}", it.name), async function () {
            var f = await getFolders();
            var mf = await F.sub(f.items, L.mediaFolderName(it));
            var r = await P.copyItemMedia(pathIn(f.items, it.file), mf, log);
            state.lib = L.updateItem(state.lib, it.id, { media: true, mediaDir: mf.nativePath });
            await saveLib();
            render();
            return mediaMessage(r);
        });
    }

    function saveTracks() {
        var id = state.editingId;
        run(tr("Faixas"), async function () {
            state.lib = L.updateItem(state.lib, id, { videoTrack: $("editVideoTrack").value, audioTrack: $("editAudioTrack").value });
            await saveLib();
            render();
            var it = L.itemById(state.lib, id);
            return it.videoTrack || it.audioTrack ? tr("Faixa de destino salva. Se a sequência não tiver uma faixa com esse nome, vale o Subir faixas.")
                                                  : tr("Sem faixa de destino: o item usa o Subir faixas.");
        });
    }

    function readTracks() {
        run(tr("Lendo faixas"), async function () {
            var n = await P.activeTrackNames();
            setText($("trackNames"), "V: " + (n.video.join(", ") || "—") + "  |  A: " +(n.audio.join(", ") || "—"));
            return "";
        });
    }

    function newGroup() {
        var name = String($("itemName").value || "").trim();
        run(tr("Criando grupo"), async function () {
            state.lib = L.addGroup(state.lib, name, state.lib.currentProfile);
            await saveLib();
            $("itemName").value = "";
            render();
            return tr("Grupo aleatório criado: {0}. Abra o Editar dos itens e escolha este grupo.", name);
        });
    }

    function setGroup() {
        var id = state.editingId;
        var g = $("editGroup").value;
        run(tr("Grupo"), async function () {
            state.lib = L.updateItem(state.lib, id, { group: g });
            await saveLib();
            render();
            return g ? tr("O item agora faz parte do grupo {0}.", groupName(g)) : tr("O item saiu do grupo.");
        });
    }

    function renameItem() {
        var id = state.editingId;
        run(tr("Renomeando"), async function () {
            state.lib = L.updateItem(state.lib, id, { name: $("editName").value });
            await saveLib();
            render();
            return tr("Item renomeado. A sequência dele no Premiere continua com o nome antigo, e isso não atrapalha.");
        });
    }

    function moveItem() {
        var id = state.editingId;
        var target = $("editProfile").value;
        run(tr("Movendo"), async function () {
            var it = L.itemById(state.lib, id);
            if (!it || it.profileId === target) return tr("O item já está nesse perfil.");
            state.lib = L.updateItem(state.lib, id, { profileId: target });
            await saveLib();
            render();
            return tr("Item movido para {0}.", L.profileById(state.lib, target).name);
        });
    }

    function setHotkey() {
        var id = state.editingId;
        var v = $("editHotkey").value;
        run(tr("Atalho"), async function () {
            state.lib = L.updateItem(state.lib, id, { hotkey: v === "" ? null : Number(v) });
            await saveLib();
            render();
            return v ? tr("Atalho {0} definido: a tecla {0} com o painel em foco, ou Ctrl+Alt+{0} com o Helmet Select Hotkeys aberto.", v) : tr("Atalho removido.");
        });
    }

    function deleteItem() {
        var it = L.itemById(state.lib, state.editingId);
        if (!it) return;
        ask(L.isRandom(it) ? tr("Apagar o grupo {0}? Os itens dele continuam na biblioteca.", it.name)
                           : tr("Apagar o item {0}? O arquivo vai para a lixeira do Helmet Select.", it.name), function () {
            run(tr("Apagando"), async function () {
                await trashItem(it);
                state.lib = L.removeItem(state.lib, it.id);
                state.editingId = null;
                await saveLib();
                render();
                return tr("Item apagado: {0}.", it.name);
            });
        });
    }

    // ---------- ações: perfis ----------
    function changeProfile() {
        state.lib = L.setCurrentProfile(state.lib, $("profileSelect").value);
        state.editingId = null;
        render();
        saveLib().catch(function (e) { log("AVISO: " + e.message); });
    }

    function newProfile() {
        run(tr("Criando perfil"), async function () {
            state.lib = L.addProfile(state.lib, $("profileName").value);
            await saveLib();
            $("profileName").value = "";
            state.editingId = null;
            render();
            return tr("Perfil criado: {0}.", currentProfile().name);
        });
    }

    function renameProfile() {
        run(tr("Renomeando perfil"), async function () {
            state.lib = L.renameProfile(state.lib, state.lib.currentProfile, $("profileName").value);
            await saveLib();
            $("profileName").value = "";
            render();
            return tr("Perfil renomeado: {0}.", currentProfile().name);
        });
    }

    function deleteProfile() {
        var p = currentProfile();
        var n = L.listItems(state.lib, p.id, "").length;
        if (state.lib.profiles.length <= 1) { status(tr("Não dá para apagar o único perfil."), "warn"); return; }
        ask(n ? tr("Apagar o perfil {0} e os {1} item(ns) dele? Os arquivos vão para a lixeira do Helmet Select.", p.name, n)
              : tr("Apagar o perfil {0}?", p.name), function () {
            run(tr("Apagando perfil"), async function () {
                var r = L.removeProfile(state.lib, p.id);
                for (var i = 0; i < r.removedItems.length; i++) await trashItem(r.removedItems[i]);
                state.lib = r.lib;
                state.editingId = null;
                await saveLib();
                render();
                return tr("Perfil apagado: {0}.", p.name);
            });
        });
    }

    // ---------- pasta da biblioteca ----------
    function chooseFolder() {
        run(tr("Escolhendo a pasta"), async function () {
            var picked = await F.pickFolder();
            if (!picked) return tr("Nenhuma pasta escolhida.");
            var cur = await getFolders();
            var target = picked;
            var hasLib = !!(await F.child(picked, "biblioteca.json"));
            // pasta com outras coisas e sem biblioteca: usa uma subpasta "Helmet Select"
            if (!hasLib && !(await F.isEmpty(picked))) {
                target = await F.sub(picked, "Helmet Select");
                hasLib = !!(await F.child(target, "biblioteca.json"));
            }
            if (L.samePath(target.nativePath, cur.base.nativePath)) return tr("Essa já é a pasta da biblioteca.");
            var msg;
            if (hasLib) msg = tr("Biblioteca aberta: {0}.", target.nativePath);
            else {
                // só os arquivos dos itens que estão na biblioteca (restos de itens apagados ficam)
                var n = 0, count = function (name) { n++; log("copiando " + name); };
                var toItems = await F.sub(target, "itens");
                for (var i = 0; i < state.lib.items.length; i++) {
                    var it = state.lib.items[i];
                    if (L.isRandom(it)) continue;
                    var file = await F.child(cur.items, it.file);
                    if (!file) { log("AVISO: arquivo do item não encontrado: " + it.file); continue; }
                    count(it.file);
                    await F.copyFile(file, toItems);
                    var mf = it.media ? await F.child(cur.items, L.mediaFolderName(it)) : null;
                    if (mf) await F.copyFolder(mf, toItems, mf.name, count);
                }
                await F.writeText(target, "biblioteca.json", L.stringify(state.lib));
                msg = tr("A biblioteca foi copiada para {0} ({1} arquivo(s)). A pasta antiga ficou como estava.", target.nativePath, n);
            }
            await rememberFolder(target);
            state.editingId = null;
            await loadLib();
            render();
            return msg;
        });
    }

    function useDefaultFolder() {
        run(tr("Pasta padrão"), async function () {
            try { window.localStorage.removeItem(FOLDER_KEY); } catch (e) { /* ignora */ }
            state.editingId = null;
            await loadLib();
            render();
            return tr("Voltou para a pasta padrão. A biblioteca da outra pasta continua lá.");
        });
    }

    // Abre a pasta "itens" no Explorador (o Premiere pede permissão na primeira vez).
    function openItemsFolder() {
        run(tr("Abrindo a pasta"), async function () {
            var f = await getFolders();
            var r = await require("uxp").shell.openPath(f.items.nativePath, tr("Abrir a pasta de itens do Helmet Select"));
            if (r) throw new Error(tr("O Explorador não abriu a pasta: {0}", r));
            return tr("Pasta aberta: {0}", f.items.nativePath);
        });
    }

    // Restos na pasta "itens" (arquivos que nenhum item usa) vão para a lixeira.
    function cleanItemsFolder() {
        run(tr("Procurando restos"), async function () {
            if (!state.libOk) throw new Error(tr("A biblioteca não abriu. Use Recarregar antes de mudar alguma coisa."));
            var f = await getFolders();
            var orphans = L.orphanEntries(state.lib, await entryNames(f.items));
            if (!orphans.length) return tr("A pasta de itens já está limpa: todos os arquivos são de itens da biblioteca.");
            orphans.forEach(function (n) { log("sem item: " + n); });
            ask(tr("Mandar para a lixeira {0} arquivo(s) ou pasta(s) que nenhum item usa? A lista está no Log.", orphans.length), function () {
                run(tr("Limpando"), async function () {
                    if (!state.libOk) throw new Error(tr("A biblioteca não abriu. Use Recarregar antes de mudar alguma coisa."));
                    // confere de novo: algum item pode ter passado a usar um desses nomes
                    orphans = L.orphanEntries(state.lib, orphans);
                    var ok = 0;
                    for (var i = 0; i < orphans.length; i++) if (await trashEntry(orphans[i])) ok++;
                    var msg = tr("{0} arquivo(s) ou pasta(s) foram para a lixeira.", ok);
                    if (ok < orphans.length) msg += " " + tr("{0} ficaram (em uso no projeto aberto?). Veja o Log.", orphans.length - ok);
                    return msg;
                });
            }, $("cleanHint"));
            return tr("{0} arquivo(s) ou pasta(s) sem item.", orphans.length);
        });
    }

    // Apaga de vez o que está na lixeira do Helmet Select.
    function emptyTrash() {
        run(tr("Abrindo a lixeira"), async function () {
            var f = await getFolders();
            var names = await entryNames(f.trash);
            if (!names.length) return tr("A lixeira já está vazia.");
            ask(tr("Apagar de vez {0} arquivo(s) ou pasta(s) da lixeira? Não dá para desfazer.", names.length), function () {
                run(tr("Esvaziando a lixeira"), async function () {
                    var list = (await f.trash.getEntries()) || [], ok = 0;
                    for (var i = 0; i < list.length; i++) {
                        try {
                            if (list[i].isFolder) await removeTree(list[i]); else await list[i].delete();
                            ok++;
                        } catch (e) { log("AVISO: não apaguei " + list[i].name + " (" + e.message + ")"); }
                    }
                    var msg = tr("Lixeira esvaziada: {0} arquivo(s) ou pasta(s) apagados.", ok);
                    if (ok < list.length) msg += " " + tr("{0} ficaram (em uso no projeto aberto?). Veja o Log.", list.length - ok);
                    return msg;
                });
            }, $("cleanHint"));
            return tr("{0} arquivo(s) ou pasta(s) na lixeira.", names.length);
        });
    }

    function reloadLib() {
        run(tr("Recarregando"), async function () {
            await loadLib();
            render();
            return state.folderMissing ? tr("Não abri a pasta escolhida ({0}). Usando a pasta padrão até ela voltar.", state.folderMissing)
                                       : tr("Biblioteca recarregada ({0} item(ns)).", state.lib.items.length);
        });
    }

    // ---------- exportar e importar perfis ----------
    function exportProfile() {
        var p = currentProfile();
        run(tr("Exportando {0}", p.name), async function () {
            var pkg = L.exportProfile(state.lib, p.id);
            if (!pkg.items.length) throw new Error(tr("O perfil {0} está vazio.", p.name));
            var dest = await F.pickFolder();
            if (!dest) return tr("Nenhuma pasta escolhida.");
            var f = await getFolders();
            var base = L.safeFileName(p.name + " - Helmet Select"), name = base, n = 1;
            while (await F.child(dest, name)) { n++; name = base + " (" + n + ")"; }
            var out = await dest.createFolder(name);
            var outItems = await F.sub(out, "itens");
            var done = [], missing = 0;
            for (var i = 0; i < pkg.items.length; i++) {
                var it = pkg.items[i];
                if (L.isRandom(it)) { done.push(it); continue; }
                status(tr("Exportando {0} ({1} de {2})…", it.name, i + 1, pkg.items.length));
                var src = await F.child(f.items, it.file);
                if (!src) { log("AVISO: arquivo do item não encontrado, ficou de fora: " + it.file); continue; }
                try {
                    await F.copyFile(src, outItems);
                    var mfName = L.mediaFolderName(it);
                    var srcMedia = it.media ? await F.child(f.items, mfName) : null;
                    if (srcMedia) await F.copyFolder(srcMedia, outItems, mfName, logCopy);
                    else {
                        // mídia ainda referenciada: copia para a pasta exportada e religa a cópia do .prproj
                        var r = await P.copyItemMedia(pathIn(outItems, it.file), await F.sub(outItems, mfName), log);
                        missing += r.missing.length;
                        it.media = true;
                    }
                    done.push(it);
                } catch (e) { log("AVISO: " + it.name + " ficou de fora (" + e.message + ")"); }
            }
            pkg.items = done;
            if (!done.some(function (x) { return !L.isRandom(x); })) throw new Error(tr("O perfil {0} está vazio.", p.name));
            await F.writeText(out, L.PACKAGE_FILE, JSON.stringify(pkg, null, 2));
            var msg = tr("Perfil exportado para {0} ({1} item(ns), com a mídia).", out.nativePath, done.length);
            if (missing) msg += " " + tr("{0} arquivo(s) de mídia não encontrado(s).", missing);
            return msg;
        });
    }

    function logCopy(name, kept) { log(kept ? "já estava lá: " + name : "copiando " + name); }

    function importProfile() {
        run(tr("Importando perfil"), async function () {
            var src = await F.pickFolder();
            if (!src) return tr("Nenhuma pasta escolhida.");
            var pkg = L.parsePackage(await F.readText(src, L.PACKAGE_FILE));
            var srcItems = await F.child(src, "itens");
            var f = await getFolders();
            var r = L.importPackage(state.lib, pkg);
            if (!r.added.length) return tr("Todos os itens desta pasta já estão na biblioteca. Nada foi importado.");
            var lib = r.lib, ok = 0;
            for (var i = 0; i < r.added.length; i++) {
                var it = r.added[i];
                if (L.isRandom(it)) { ok++; continue; }
                status(tr("Importando {0} ({1} de {2})…", it.name, i + 1, r.added.length));
                var file = srcItems ? await F.child(srcItems, it.file) : null;
                if (!file) { log("AVISO: faltando na pasta: " + it.file); lib = L.removeItem(lib, it.id); continue; }
                try {
                    await F.copyFile(file, f.items);
                    var mf = it.media && srcItems ? await F.child(srcItems, L.mediaFolderName(it)) : null;
                    // keepExisting: a mídia de um item apagado pode ter ficado (em uso pelo projeto aberto)
                    if (mf) await F.copyFolder(mf, f.items, mf.name, logCopy, true);
                    else if (it.media) { log("AVISO: a pasta de mídia de " + it.name + " não veio junto"); lib = L.updateItem(lib, it.id, { media: false }); }
                    ok++;
                } catch (e) {
                    log("AVISO: " + it.name + " ficou de fora (" + e.message + ")");
                    lib = L.removeItem(lib, it.id);
                }
            }
            if (!ok) throw new Error(tr("Nenhum item da pasta pôde ser copiado. Veja o Log."));
            state.lib = lib;
            state.editingId = null;
            await saveLib();
            render();
            var msg = tr("Perfil importado: {0} ({1} item(ns)).", r.profile.name, ok);
            if (r.skipped.length) msg += " " + tr("{0} item(ns) já estavam na biblioteca e ficaram de fora.", r.skipped.length);
            return msg;
        });
    }

    // ---------- opções de inserção ----------
    function loadOptions() {
        try {
            var o = JSON.parse(window.localStorage.getItem(OPTS_KEY) || "{}");
            state.opts.insert = !!o.insert;
            state.opts.vOffset = Math.max(0, Math.min(20, parseInt(o.vOffset, 10) || 0));
            state.opts.aOffset = Math.max(0, Math.min(20, parseInt(o.aOffset, 10) || 0));
            state.opts.effects = !!o.effects;
            state.opts.fit = !!o.fit;
            state.opts.each = !!o.each;
        } catch (e) { /* padrão */ }
    }
    function saveOptions() {
        try { window.localStorage.setItem(OPTS_KEY, JSON.stringify(state.opts)); } catch (e) { /* só nesta sessão */ }
    }
    function readOffset(id, key) {
        var n = parseInt(String($(id).value || "").trim(), 10);
        state.opts[key] = isFinite(n) ? Math.max(0, Math.min(20, n)) : 0;
        saveOptions();
    }

    // ---------- teclado (painel em foco) ----------
    function onKey(e) {
        var tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        var m = /^(?:Digit|Numpad)([1-9])$/.exec(String(e.code || ""));
        var n = m ? Number(m[1]) : (/^[1-9]$/.test(String(e.key)) ? Number(e.key) : 0);
        if (!n || !state.lib) return;
        if (e.preventDefault) e.preventDefault();
        useHotkey(n);
    }

    // o item do atalho n no perfil atual (teclas 1-9 no painel ou Ctrl+Alt+1-9 pelo Helmet Select Hotkeys)
    function useHotkey(n) {
        if (!state.lib) return;
        var it = L.itemByHotkey(state.lib, state.lib.currentProfile, n);
        if (!it) { status(tr("Nenhum item no atalho {0} deste perfil.", n), "warn"); return; }
        useItem(it.id);
    }

    // ---------- programa de atalhos (Helmet Select Hotkeys) ----------
    // O Helmet Select Hotkeys (programinha perto do relógio, pasta atalhos/), com os atalhos ligados,
    // ouve Ctrl+Alt+1-9 com o Premiere na frente e manda o número por ws://localhost:8787 (só
    // dentro deste computador). O painel tenta se conectar a cada 5 s, sem avisar enquanto o
    // programa estiver fechado.
    var HELPER_URL = "ws://localhost:8787";
    var helper = { ws: null, connected: false, timer: null };
    function connectHelper() {
        helper.timer = null;
        if (helper.ws) return;
        var ws;
        try { ws = new WebSocket(HELPER_URL); }
        catch (e) { retryHelper(); return; }
        helper.ws = ws;
        ws.onopen = function () {
            helper.connected = true;
            log(tr("Helmet Select Hotkeys conectado: Ctrl+Alt+1 a 9 no Premiere usam os itens com atalho."));
        };
        ws.onmessage = function (ev) {
            var m = L.parseHelperMessage(ev && ev.data);
            if (!m) return;
            if (m.type === "hello") log("Helmet Select Hotkeys " + m.version);
            if (m.type === "hotkey") { log("Ctrl+Alt+" + m.n + " (Helmet Select Hotkeys)"); useHotkey(m.n); }
        };
        ws.onclose = function () {
            if (helper.connected) log(tr("Helmet Select Hotkeys desconectado. O painel tenta de novo sozinho."));
            helper.connected = false;
            helper.ws = null;
            retryHelper();
        };
        ws.onerror = function () { /* o onclose vem logo depois */ };
    }
    function retryHelper() { if (!helper.timer) helper.timer = setTimeout(connectHelper, 5000); }

    // ---------- cartões recolhíveis ----------
    var cardState = {};
    function setupCards() {
        try { cardState = JSON.parse(window.localStorage.getItem(CARDS_KEY) || "{}") || {}; } catch (e) { cardState = {}; }
        var cards = document.querySelectorAll("section[data-card]");
        for (var i = 0; i < cards.length; i++) {
            var card = cards[i];
            var key = card.getAttribute("data-card");
            var title = card.querySelector(".card-title");
            var body = document.createElement("div");
            body.className = "card-body";
            while (title.nextSibling) body.appendChild(title.nextSibling);
            card.appendChild(body);
            var arrow = document.createElement("span");
            arrow.className = "card-arrow";
            title.insertBefore(arrow, title.firstChild);
            title.setAttribute("role", "button");
            title.addEventListener("click", (function (k) { return function () { toggleCard(k); }; })(key));
            paintCard(key);
        }
    }
    function isCollapsed(key) {
        if (key in cardState) return !!cardState[key];
        return key === "log";   // o log começa fechado
    }
    function paintCard(key) {
        var card = document.querySelector('section[data-card="' + key + '"]');
        if (!card) return;
        var closed = isCollapsed(key);
        card.className = "card" + (closed ? " collapsed" : "");
        setText(card.querySelector(".card-arrow"), closed ? "▸ " : "▾ ");
        card.querySelector(".card-body").style.display = closed ? "none" : "block";
    }
    function toggleCard(key) {
        cardState[key] = !isCollapsed(key);
        try { window.localStorage.setItem(CARDS_KEY, JSON.stringify(cardState)); } catch (e) { /* só nesta sessão */ }
        paintCard(key);
    }

    function fitContent() {
        var h = window.innerHeight;
        if (!h) return;
        var used = $("appHeader").offsetHeight + $("pasteBox").offsetHeight + $("status").offsetHeight;
        $("content").style.height = Math.max(80, h - used) + "px";
    }

    function copyLog() {
        try {
            navigator.clipboard.setContent({ "text/plain": logLines.join("\n") });
            status(tr("Log copiado."), "ok");
        } catch (e) { status(tr("Erro: {0}", e.message), "error"); }
    }

    // ---------- início ----------
    function init() {
        setupCards();
        fitContent();
        window.addEventListener("resize", fitContent);
        setTimeout(fitContent, 300);
        show($("confirmBar"), false);
        show($("pasteBox"), false);
        show($("editor"), false);
        show($("pickBar"), false);
        var host = P.hostVersion();
        setText($("version"), "v" + HS_VERSION + (host ? " · Premiere " + host : ""));

        var lang = $("langSelect");
        lang.value = HSI18n.lang();
        on("langSelect", "change", function () { HSI18n.setLang(lang.value); });
        HSI18n.onChange(function () { if (state.lib) render(); renderOptions(); });
        show($("btnDefaultFolder"), false);

        // biblioteca
        on("profileSelect", "change", changeProfile);
        on("searchBox", "input", function () { state.query = $("searchBox").value; renderList(); });
        on("itemList", "click", function (e) {
            var el = e.target;
            while (el && el !== $("itemList")) {
                var editId = el.getAttribute && el.getAttribute("data-edit");
                if (editId) {
                    state.editingId = state.editingId === editId ? null : editId;
                    renderList(); renderEditor();
                    return;
                }
                var id = el.getAttribute && el.getAttribute("data-id");
                if (id && state.picking) { state.picked[id] = !state.picked[id]; renderList(); return; }
                if (id) { useItem(id); return; }
                el = el.parentNode;
            }
        });

        // item escolhido
        on("btnRename", "click", renameItem);
        on("btnMove", "click", moveItem);
        on("editHotkey", "change", setHotkey);
        on("btnDelete", "click", deleteItem);
        on("btnCopyMedia", "click", copyMediaForItem);
        on("btnSaveTracks", "click", saveTracks);
        on("editGroup", "change", setGroup);
        on("btnSaveTransition", "click", saveTransition);
        on("editPaste", "change", setPaste);
        on("btnReadTracks", "click", readTracks);
        on("btnCloseEditor", "click", function () { state.editingId = null; renderList(); renderEditor(); });

        // perfis
        on("btnProfileNew", "click", newProfile);
        on("btnProfileRename", "click", renameProfile);
        on("btnProfileDelete", "click", deleteProfile);
        on("btnExport", "click", exportProfile);
        on("btnImport", "click", importProfile);

        // pasta da biblioteca
        on("btnChooseFolder", "click", chooseFolder);
        on("btnDefaultFolder", "click", useDefaultFolder);
        on("btnReload", "click", reloadLib);
        on("btnOpenItems", "click", openItemsFolder);
        on("btnCleanItems", "click", cleanItemsFolder);
        on("btnEmptyTrash", "click", emptyTrash);

        // selecionar vários
        on("btnPickMode", "click", function () { setPicking(true); });
        on("btnPickDone", "click", function () { setPicking(false); });
        on("btnPickAll", "click", function () { pickAll(true); });
        on("btnPickNone", "click", function () { pickAll(false); });
        on("btnPickDelete", "click", deletePicked);

        // salvar
        on("btnSave", "click", saveSelection);
        on("itemName", "keydown", function (e) { if (e.key === "Enter") saveSelection(); });
        on("chipCopyMedia", "click", toggleCopyMedia);
        on("btnNewGroup", "click", newGroup);

        // opções
        on("chipModeClips", "click", function () { state.opts.effects = false; saveOptions(); renderOptions(); });
        on("chipModeEffects", "click", function () { state.opts.effects = true; saveOptions(); renderOptions(); });
        on("chipFit", "click", function () { state.opts.fit = !state.opts.fit; saveOptions(); renderOptions(); });
        on("chipEach", "click", function () { state.opts.each = !state.opts.each; saveOptions(); renderOptions(); });
        on("chipOverwrite", "click", function () { state.opts.insert = false; saveOptions(); renderOptions(); });
        on("chipInsert", "click", function () { state.opts.insert = true; saveOptions(); renderOptions(); });
        on("vOffset", "change", function () { readOffset("vOffset", "vOffset"); renderOptions(); });
        on("aOffset", "change", function () { readOffset("aOffset", "aOffset"); renderOptions(); });

        // confirmação e log
        on("btnConfirmYes", "click", function () { var fn = state.confirm; closeConfirm(); if (fn) fn(); });
        on("btnConfirmNo", "click", closeConfirm);
        on("btnPasteClips", "click", function () { answerPaste("clips"); });
        on("btnPasteSource", "click", function () { answerPaste("whole"); });
        on("btnPasteCancel", "click", cancelPaste);
        on("btnCopyLog", "click", copyLog);
        on("btnClearLog", "click", function () { logLines = []; $("log").textContent = ""; });

        document.addEventListener("keydown", onKey);
        connectHelper();

        loadOptions();
        renderOptions();
        log("painel pronto" + (host ? " (Premiere " + host + ")" : ""));
        loadLib().then(function () {
            render();
            if (state.folderMissing) status(tr("Não abri a pasta escolhida ({0}). Usando a pasta padrão até ela voltar.", state.folderMissing), "warn");
        }, function (e) {
            state.lib = L.empty(tr("Geral"));
            render();
            status(tr("Erro: {0}", trMsg(e.message)), "error");
            log("ERRO ao abrir a biblioteca: " + e.message);
        });
    }

    init();
})();
