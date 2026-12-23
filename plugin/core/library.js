// core/library.js — Helmet Select
// A biblioteca em si, só lógica (sem Premiere e sem arquivos): perfis, itens, busca e atalhos.
// O painel lê e grava este objeto em <pasta de dados>/biblioteca/biblioteca.json.
//
// Biblioteca: { format: 1, profiles: [{ id, name, copyMedia }], items: [Item], currentProfile }
// Item: { id, name, profileId, file, sequenceId, sequenceName, durationTicks, video, audio,
//         hotkey (1–9 ou null), createdAt, media, mediaDir, videoTrack, audioTrack, kind, group }
//   kind         = "clip" (um .prproj com a seleção) ou "random" (grupo aleatório: não tem arquivo;
//                  a cada uso sorteia um dos itens do mesmo perfil que têm group = id dele)
//   group        = id do grupo aleatório de que o item faz parte ("" = nenhum)
//   paste        = modo de colar: "auto" (padrão: clipe a clipe, mas pergunta antes se isso for perder
//                  alguma transição), "clips" (clipe a clipe, recriando as transições lidas do
//                  .prproj) ou "whole" (Sequência inteira: o item abre no Monitor de origem
//                  e a pessoa cola com . ou , trazendo as transições com todos os ajustes; o botão
//                  de aninhamento da timeline precisa estar desligado). Veja decidePaste.
//   whole        = true quando paste é "whole". É o campo que a versão 1.0.0 lê; numa biblioteca
//                  antiga (sem paste), true vira "whole" e false vira "auto".
//   transition   = { matchName, frames, where, align }: transição de vídeo escolhida no Editar, que
//                  entra no lugar das do item. matchName "" = usar as do item. where: veja
//                  TRANSITION_WHERE. align = setTransitionAlignment: 0 começa no corte, 0.5
//                  centralizada (padrão do Premiere), 1 termina no corte.
//   file         = nome do .prproj dentro da pasta "itens" (um item = um projeto pequeno)
//   media        = true quando a mídia foi copiada para itens/<arquivo sem .prproj>_midia/
//   mediaDir     = caminho completo dessa pasta na última vez que o .prproj foi religado a ela.
//                  Se a biblioteca mudar de lugar (outra pasta, outro computador, importação),
//                  o caminho atual fica diferente e o painel religa antes de usar.
//   videoTrack / audioTrack = nome da faixa de destino ("" = usar "Subir faixas")
//   sequenceId   = código (guid) da sequência DENTRO do .prproj do item. Ele muda quando a
//                  sequência é importada, por isso o painel procura a
//                  sequência importada pela "etiqueta" no nome (tagOf), não pelo código.
// Todas as funções devolvem uma biblioteca nova (não mexem na que receberam).
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.HSLibrary = factory();
})(typeof window !== "undefined" ? window : this, function () {
    "use strict";

    var FORMAT = 1;
    var RANDOM = "random";
    var PASTE_MODES = ["auto", "clips", "whole"];

    function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
    function same(a, b) { return clean(a).toLowerCase() === clean(b).toLowerCase(); }
    function copy(lib) { return JSON.parse(JSON.stringify(lib)); }

    function newId(prefix) {
        var s = Date.now().toString(36) + Math.floor(Math.random() * 1679616).toString(36);
        return (prefix || "") + s;
    }

    // Biblioteca vazia, com um perfil (o nome vem do painel, já traduzido).
    function empty(firstProfileName) {
        var p = { id: newId("p"), name: clean(firstProfileName) || "Geral", copyMedia: false };
        return { format: FORMAT, profiles: [p], items: [], currentProfile: p.id };
    }

    // Texto do biblioteca.json -> biblioteca. Coisas estranhas são descartadas; nunca quebra.
    function parse(text, firstProfileName) {
        var raw = null;
        try { raw = JSON.parse(String(text || "")); } catch (e) { raw = null; }
        if (!raw || typeof raw !== "object") return empty(firstProfileName);
        var profiles = (Array.isArray(raw.profiles) ? raw.profiles : []).filter(function (p) {
            return p && typeof p === "object" && clean(p.id) && clean(p.name);
        }).map(function (p) { return { id: clean(p.id), name: clean(p.name), copyMedia: p.copyMedia === true }; });
        if (!profiles.length) return empty(firstProfileName);
        var ids = {};
        profiles.forEach(function (p) { ids[p.id] = true; });
        var items = (Array.isArray(raw.items) ? raw.items : []).filter(function (it) {
            return it && typeof it === "object" && clean(it.id) && clean(it.name) && (clean(it.file) || it.kind === RANDOM);
        }).map(function (it) {
            var hk = Number(it.hotkey);
            var random = it.kind === RANDOM;
            var paste = random ? "auto" : pasteMode(it);
            return {
                id: clean(it.id),
                name: clean(it.name),
                profileId: ids[it.profileId] ? it.profileId : profiles[0].id,
                file: random ? "" : String(it.file),
                sequenceId: String(it.sequenceId || ""),
                sequenceName: String(it.sequenceName || ""),
                durationTicks: Number(it.durationTicks) || 0,
                video: Number(it.video) || 0,
                audio: Number(it.audio) || 0,
                hotkey: hk >= 1 && hk <= 9 ? hk : null,
                createdAt: String(it.createdAt || ""),
                media: it.media === true,
                mediaDir: String(it.mediaDir || ""),
                videoTrack: trackName(it.videoTrack),
                audioTrack: trackName(it.audioTrack),
                kind: random ? RANDOM : "clip",
                group: random ? "" : clean(it.group),
                paste: paste,
                whole: paste === "whole",
                transition: random ? noTransition() : readTransition(it.transition)
            };
        });
        fixGroups(items);
        var current = ids[raw.currentProfile] ? raw.currentProfile : profiles[0].id;
        return { format: FORMAT, profiles: profiles, items: items, currentProfile: current };
    }

    function stringify(lib) { return JSON.stringify(lib, null, 2); }

    // ---------- perfis ----------
    function profileById(lib, id) {
        for (var i = 0; i < lib.profiles.length; i++) if (lib.profiles[i].id === id) return lib.profiles[i];
        return null;
    }

    function checkProfileName(lib, name, exceptId) {
        name = clean(name);
        if (!name) throw new Error("Dê um nome ao perfil.");
        if (lib.profiles.some(function (p) { return p.id !== exceptId && same(p.name, name); })) {
            throw new Error("Já existe um perfil com esse nome.");
        }
        return name;
    }

    function addProfile(lib, name) {
        var out = copy(lib);
        var p = { id: newId("p"), name: checkProfileName(out, name, null), copyMedia: false };
        out.profiles.push(p);
        out.currentProfile = p.id;
        return out;
    }

    function renameProfile(lib, id, name) {
        var out = copy(lib);
        var p = profileById(out, id);
        if (!p) throw new Error("Perfil não encontrado.");
        p.name = checkProfileName(out, name, id);
        return out;
    }

    // Apaga o perfil e devolve também os itens dele (o painel manda os arquivos para a lixeira).
    function removeProfile(lib, id) {
        if (lib.profiles.length <= 1) throw new Error("Não dá para apagar o único perfil.");
        if (!profileById(lib, id)) throw new Error("Perfil não encontrado.");
        var out = copy(lib);
        var removed = out.items.filter(function (it) { return it.profileId === id; });
        out.items = out.items.filter(function (it) { return it.profileId !== id; });
        out.profiles = out.profiles.filter(function (p) { return p.id !== id; });
        if (out.currentProfile === id) out.currentProfile = out.profiles[0].id;
        return { lib: out, removedItems: removed };
    }

    // "Copiar mídia junto" vale por perfil: é o padrão dos itens salvos nele.
    function setProfileCopyMedia(lib, id, on) {
        var out = copy(lib);
        var p = profileById(out, id);
        if (!p) throw new Error("Perfil não encontrado.");
        p.copyMedia = !!on;
        return out;
    }

    // Nome livre: "Zooms" vira "Zooms (2)" se já existir.
    function uniqueProfileName(lib, name) {
        var base = clean(name) || "Perfil";
        var n = 1, out = base;
        while (lib.profiles.some(function (p) { return same(p.name, out); })) { n++; out = base + " (" + n + ")"; }
        return out;
    }

    function setCurrentProfile(lib, id) {
        if (!profileById(lib, id)) return lib;
        var out = copy(lib);
        out.currentProfile = id;
        return out;
    }

    // ---------- itens ----------
    function itemById(lib, id) {
        for (var i = 0; i < lib.items.length; i++) if (lib.items[i].id === id) return lib.items[i];
        return null;
    }

    function checkItemName(name) {
        name = clean(name);
        if (!name) throw new Error("Dê um nome ao item.");
        if (name.length > 80) throw new Error("Nome longo demais (até 80 letras).");
        return name;
    }

    // Nome de arquivo seguro no Windows: sem \ / : * ? " < > |, sem ponto ou espaço no fim.
    function safeFileName(name) {
        var s = clean(name).replace(/[\\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/[. ]+$/, "");
        if (!s) s = "item";
        if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s = "_" + s;
        return s.slice(0, 60);
    }

    // Prepara um item novo (o painel ainda vai criar o .prproj com o nome em "file").
    function newItem(lib, name, profileId) {
        name = checkItemName(name);
        if (!profileById(lib, profileId)) throw new Error("Perfil não encontrado.");
        var id = newId("i");
        return {
            id: id, name: name, profileId: profileId,
            file: safeFileName(name) + "-" + id + ".prproj",
            sequenceId: "", sequenceName: "", durationTicks: 0, video: 0, audio: 0,
            hotkey: null, createdAt: new Date().toISOString(),
            media: false, mediaDir: "", videoTrack: "", audioTrack: "",
            kind: "clip", group: "", paste: "auto", whole: false, transition: noTransition()
        };
    }

    // ---------- mensagens do programa de atalhos ----------
    // O Helmet Select Hotkeys (pasta atalhos/) ouve Ctrl+Alt+1…9 com o Premiere na frente e manda
    // pela conexão local (ws://localhost:8787): {"type":"hotkey","n":3} ou
    // {"type":"hello","app":"Helmet Select Hotkeys","version":"…"}.
    // Devolve { type: "hotkey", n } / { type: "hello", version } ou null (mensagem estranha).
    function parseHelperMessage(text) {
        var m = null;
        try { m = JSON.parse(String(text || "")); } catch (e) { return null; }
        if (!m || typeof m !== "object") return null;
        if (m.type === "hotkey") {
            var n = Number(m.n);
            return Math.round(n) === n && n >= 1 && n <= 9 ? { type: "hotkey", n: n } : null;
        }
        if (m.type === "hello") return { type: "hello", version: String(m.version || "").slice(0, 20) };
        return null;
    }

    // ---------- modo de colar ----------
    function pasteMode(it) {
        if (PASTE_MODES.indexOf(it.paste) >= 0) return it.paste;
        return it.whole === true ? "whole" : "auto";
    }

    // Opções que a Sequência inteira não obedece. opts: as opções do painel.
    function wholeConflicts(item, opts) {
        var out = [];
        if (opts.each) out.push("each");
        if (opts.fit) out.push("fit");
        if (opts.vOffset || opts.aOffset) out.push("offset");
        if (item.videoTrack || item.audioTrack) out.push("track");
        return out;
    }

    // Como colar o item. transitions: as lidas do .prproj (core/prproj.js), ou null se a leitura
    // falhou ou nem foi feita. audio: quantas transições de áudio o item tem. Devolve:
    //   use     "clips" (clona os clipes), "whole" (Monitor de origem) ou "ask" (clipe a clipe
    //           perderia alguma coisa: o painel pergunta antes de colar)
    //   source  de onde vêm as transições em "clips": "manual" (Editar) ou "file" (.prproj)
    //   reason  "mode" (o modo do item manda), "custom" (há transição personalizada), "audio" (há
    //           transição de áudio, que a API não cria), "manual", "unread" (não deu para ler),
    //           "unknown" (não dá para saber se é personalizada) ou "standard"
    //   custom, unknown   as transições de cada tipo
    //   conflicts         com "ask", o que não vale no Monitor de origem (veja wholeConflicts;
    //                     "manual" = a transição escolhida no Editar)
    function decidePaste(item, opts, transitions, audio) {
        var mode = pasteMode(item);
        var manual = !!(item.transition && item.transition.matchName);
        var of = function (kind) { return (transitions || []).filter(function (t) { return t.custom === kind; }); };
        var d = { use: "clips", source: manual ? "manual" : "file", reason: "standard", custom: of("yes"), unknown: of("unknown"), conflicts: [] };
        if (mode !== "auto") { d.use = mode; d.reason = "mode"; return d; }
        // a transição escolhida no Editar entra no lugar das do item: as personalizadas não contam
        if (audio || (d.custom.length && !manual)) {
            d.use = "ask";
            d.reason = d.custom.length && !manual ? "custom" : "audio";
            d.conflicts = wholeConflicts(item, opts).concat(manual ? ["manual"] : []);
        } else if (manual) d.reason = "manual";
        else if (!transitions) d.reason = "unread";
        else if (d.unknown.length) d.reason = "unknown";
        return d;
    }

    // ---------- transição escolhida no item ----------
    // where: "cuts" (nos cortes entre clipes do item), "start" (começo), "end" (fim),
    //        "edges" (começo e fim), "all" (cortes, começo e fim)
    var TRANSITION_WHERE = ["cuts", "start", "end", "edges", "all"];
    var TRANSITION_ALIGN = [0, 0.5, 1];
    function noTransition() { return { matchName: "", frames: 15, where: "cuts", align: 0.5 }; }
    function readTransition(t) {
        var out = noTransition();
        if (!t || typeof t !== "object") return out;
        out.matchName = clean(t.matchName).slice(0, 120);
        var f = Math.round(Number(t.frames));
        out.frames = f >= 1 && f <= 600 ? f : 15;
        out.where = TRANSITION_WHERE.indexOf(t.where) >= 0 ? t.where : "cuts";
        var al = Number(t.align);
        out.align = TRANSITION_ALIGN.indexOf(al) >= 0 ? al : 0.5;
        return out;
    }

    // Nome para mostrar: "AE.ADBE Cross Dissolve New" -> "Cross Dissolve New".
    function transitionLabel(matchName) {
        return String(matchName || "").replace(/^AE\./, "").replace(/^ADBE /, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
    }

    // Onde entram as transições, nos clipes de VÍDEO do item. clips: [{ kind, track, start, end }].
    // Devolve [{ index, toStart, single }]: index = clipe que recebe; toStart = no começo dele;
    // single = só de um lado (false = no corte entre dois clipes).
    function transitionSpots(clips, where, tol) {
        tol = tol || 0;
        var out = [];
        var video = clips.map(function (c, i) { return { c: c, i: i }; }).filter(function (x) { return x.c.kind === "video"; });
        function touching(a, b) { return a.c.track === b.c.track && Math.abs(a.c.end - b.c.start) <= tol; }
        var cuts = where === "cuts" || where === "all";
        var starts = where === "start" || where === "edges" || where === "all";
        var ends = where === "end" || where === "edges" || where === "all";
        video.forEach(function (b) {
            var before = video.some(function (a) { return a !== b && touching(a, b); });
            var after = video.some(function (c) { return c !== b && touching(b, c); });
            if (before && cuts) out.push({ index: b.i, toStart: true, single: false });
            if (!before && starts) out.push({ index: b.i, toStart: true, single: true });
            if (!after && ends) out.push({ index: b.i, toStart: false, single: true });
        });
        return out;
    }

    // ---------- grupo aleatório ----------
    function isRandom(it) { return !!it && it.kind === RANDOM; }

    // Grupo novo (sem arquivo). Já entra na biblioteca.
    function addGroup(lib, name, profileId) {
        name = checkItemName(name);
        if (!profileById(lib, profileId)) throw new Error("Perfil não encontrado.");
        var out = copy(lib);
        out.items.push({
            id: newId("g"), name: name, profileId: profileId, file: "",
            sequenceId: "", sequenceName: "", durationTicks: 0, video: 0, audio: 0,
            hotkey: null, createdAt: new Date().toISOString(),
            media: false, mediaDir: "", videoTrack: "", audioTrack: "",
            kind: RANDOM, group: "", paste: "auto", whole: false, transition: noTransition()
        });
        return out;
    }

    function groupMembers(lib, groupId) {
        return lib.items.filter(function (it) { return !isRandom(it) && it.group === groupId; });
    }

    // group só vale se apontar para um grupo do mesmo perfil.
    function fixGroups(items) {
        var groups = {};
        items.forEach(function (it) { if (isRandom(it)) groups[it.id] = it.profileId; });
        items.forEach(function (it) { if (it.group && groups[it.group] !== it.profileId) it.group = ""; });
    }

    // Sorteia um membro; evita repetir o último (lastId) quando há mais de um. rnd = Math.random.
    function pickRandom(members, lastId, rnd) {
        if (!members.length) return null;
        var pool = members.length > 1 ? members.filter(function (m) { return m.id !== lastId; }) : members;
        var r = (rnd || Math.random)();
        var i = Math.min(pool.length - 1, Math.max(0, Math.floor(r * pool.length)));
        return pool[i];
    }

    function addItem(lib, item) {
        var out = copy(lib);
        out.items.push(copy(item));
        return out;
    }

    function updateItem(lib, id, changes) {
        var out = copy(lib);
        var it = itemById(out, id);
        if (!it) throw new Error("Item não encontrado.");
        if ("name" in changes) it.name = checkItemName(changes.name);
        if ("profileId" in changes) {
            if (!profileById(out, changes.profileId)) throw new Error("Perfil não encontrado.");
            if (it.profileId !== changes.profileId) {
                if (isRandom(it)) throw new Error("Um grupo aleatório não muda de perfil. Crie outro no perfil novo.");
                it.hotkey = null;   // o atalho é por perfil
                it.group = "";      // o grupo também
            }
            it.profileId = changes.profileId;
        }
        if ("group" in changes) {
            var g = clean(changes.group);
            if (g) {
                var grp = itemById(out, g);
                if (isRandom(it)) throw new Error("Um grupo não entra em outro grupo.");
                if (!isRandom(grp) || grp.profileId !== it.profileId) throw new Error("Grupo não encontrado neste perfil.");
            }
            it.group = g;
        }
        if ("hotkey" in changes) {
            var hk = changes.hotkey === null || changes.hotkey === "" ? null : Number(changes.hotkey);
            if (hk !== null && !(hk >= 1 && hk <= 9 && Math.floor(hk) === hk)) throw new Error("O atalho vai de 1 a 9.");
            if (hk !== null) {
                // o número sai de quem estava com ele no mesmo perfil
                out.items.forEach(function (o) { if (o.profileId === it.profileId && o.hotkey === hk) o.hotkey = null; });
            }
            it.hotkey = hk;
        }
        if ("videoTrack" in changes) it.videoTrack = trackName(changes.videoTrack);
        if ("audioTrack" in changes) it.audioTrack = trackName(changes.audioTrack);
        if ("paste" in changes) {
            if (isRandom(it)) throw new Error("Um grupo aleatório não tem modo de colar próprio.");
            it.paste = pasteMode(changes);
            it.whole = it.paste === "whole";
        }
        if ("transition" in changes) {
            if (isRandom(it)) throw new Error("Um grupo aleatório não tem transição própria.");
            var f = Number(changes.transition && changes.transition.frames);
            if (changes.transition && changes.transition.matchName && !(f >= 1 && f <= 600)) throw new Error("A duração da transição vai de 1 a 600 quadros.");
            it.transition = readTransition(changes.transition);
        }
        if ("media" in changes) it.media = changes.media === true;
        if ("mediaDir" in changes) it.mediaDir = String(changes.mediaDir || "");
        return out;
    }

    // Apagar um grupo não apaga os itens dele: eles só saem do grupo.
    function removeItem(lib, id) { return removeItems(lib, [id]).lib; }

    // Apaga vários de uma vez. Devolve a biblioteca nova e os itens que saíram (o painel manda os
    // arquivos deles para a lixeira).
    function removeItems(lib, ids) {
        var gone = {};
        (ids || []).forEach(function (id) { gone[id] = true; });
        var out = copy(lib);
        var removed = out.items.filter(function (it) { return gone[it.id]; });
        out.items = out.items.filter(function (it) { return !gone[it.id]; });
        out.items.forEach(function (it) { if (gone[it.group]) it.group = ""; });
        return { lib: out, removedItems: removed };
    }

    // Nomes da pasta "itens" que nenhum item da biblioteca usa (de qualquer perfil): restos de itens
    // apagados (por exemplo, a mídia que estava em uso quando o item foi apagado). Sem diferenciar
    // maiúsculas, como no Windows. A pasta de mídia de um item que existe nunca entra, mesmo sem
    // "Copiar mídia junto" ligado (por segurança).
    function orphanEntries(lib, names) {
        var used = {};
        lib.items.forEach(function (it) {
            if (isRandom(it) || !it.file) return;
            used[String(it.file).toLowerCase()] = true;
            used[mediaFolderName(it).toLowerCase()] = true;
        });
        return (names || []).filter(function (n) { return !used[String(n).toLowerCase()]; });
    }

    // Itens de um perfil, com busca (ignora maiúsculas e acentos). Atalhos primeiro (1–9),
    // depois por nome.
    function fold(s) {
        s = clean(s).toLowerCase();
        try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) { /* sem normalize */ }
        return s;
    }
    function listItems(lib, profileId, query) {
        var q = fold(query);
        return lib.items.filter(function (it) {
            return it.profileId === profileId && (!q || fold(it.name).indexOf(q) >= 0);
        }).sort(function (a, b) {
            var ha = a.hotkey || 99, hb = b.hotkey || 99;
            if (ha !== hb) return ha - hb;
            var x = fold(a.name), y = fold(b.name);
            return x < y ? -1 : x > y ? 1 : 0;
        });
    }

    function itemByHotkey(lib, profileId, n) {
        n = Number(n);
        for (var i = 0; i < lib.items.length; i++) {
            var it = lib.items[i];
            if (it.profileId === profileId && it.hotkey === n) return it;
        }
        return null;
    }

    // ---------- etiqueta no nome da sequência ----------
    // A sequência de cada item se chama "HS · <nome> · #<id>". A parte "#<id>" não muda com a
    // importação, então serve para achar no projeto uma sequência já importada (reaproveitar).
    function tagOf(item) { return "#" + item.id; }
    function sequenceNameFor(item) { return "HS · " + item.name + " · " + tagOf(item); }
    function hasTag(sequenceName, item) {
        var n = String(sequenceName || "");
        var tag = tagOf(item);
        return n.length >= tag.length && n.slice(n.length - tag.length) === tag;
    }

    // ---------- mídia junto ----------
    // A mídia de um item fica em itens/<arquivo sem .prproj>_midia/.
    function mediaFolderName(item) { return String(item.file).replace(/\.prproj$/i, "") + "_midia"; }

    function normPath(p) { return String(p || "").replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase(); }
    function samePath(a, b) { return !!a && normPath(a) === normPath(b); }
    function isInside(path, folder) {
        var f = normPath(folder);
        return !!f && normPath(path).indexOf(f + "\\") === 0;
    }
    // Caminho de arquivo do Windows (C:\… ou \\servidor\…).
    function isFilePath(p) { return /^(?:[a-zA-Z]:[\\\/]|\\\\[^\\])/.test(String(p || "")); }
    function baseName(p) {
        var s = String(p || "").replace(/[\\\/]+$/, "");
        return s.slice(Math.max(s.lastIndexOf("\\"), s.lastIndexOf("/")) + 1);
    }

    // Parte do caminho depois do último "_midia\" ("2\clipe.mp4" ou "clipe.mp4"). Serve para religar
    // um .prproj à pasta de mídia nova quando a biblioteca muda de lugar. Sem "_midia": só o nome.
    function mediaRelative(path) {
        var s = String(path || "").replace(/\//g, "\\");
        var re = /_midia\\/gi, r, last = -1;
        while ((r = re.exec(s))) last = r.index + r[0].length;
        return last >= 0 ? s.slice(last) : baseName(s);
    }

    // Subpasta dentro da pasta de mídia para não repetir nome: o primeiro "clipe.mp4" fica na
    // raiz (""), o segundo diferente vai para "2", o terceiro para "3"…
    // used: objeto que guarda o que já foi usado nesta cópia.
    function mediaSlot(used, fileName) {
        var key = String(fileName).toLowerCase();
        if (!used[key]) { used[key] = true; return ""; }
        var n = 2;
        while (used[n + "\\" + key]) n++;
        used[n + "\\" + key] = true;
        return String(n);
    }

    // ---------- faixa de destino pelo nome ----------
    function trackName(s) { return clean(s).slice(0, 60); }
    // Índice da faixa com esse nome (sem diferenciar maiúsculas e acentos) ou -1.
    function matchTrack(names, wanted) {
        var w = fold(wanted);
        if (!w) return -1;
        for (var i = 0; i < names.length; i++) if (fold(names[i]) === w) return i;
        return -1;
    }

    // ---------- exportar e importar perfis ----------
    // Uma pasta exportada tem helmet-select-perfil.json + itens/ (os .prproj e as pastas _midia).
    var PACKAGE_FILE = "helmet-select-perfil.json";
    var PACKAGE_KIND = "helmet-select-profile";

    function exportProfile(lib, profileId) {
        var p = profileById(lib, profileId);
        if (!p) throw new Error("Perfil não encontrado.");
        var items = lib.items.filter(function (it) { return it.profileId === profileId; }).map(function (it) {
            var c = copy(it);
            delete c.profileId;
            c.mediaDir = "";
            return c;
        });
        return { format: FORMAT, kind: PACKAGE_KIND, profile: { name: p.name, copyMedia: !!p.copyMedia }, items: items };
    }

    function parsePackage(text) {
        var raw = null;
        try { raw = JSON.parse(String(text || "")); } catch (e) { raw = null; }
        if (!raw || raw.kind !== PACKAGE_KIND || !raw.profile || !Array.isArray(raw.items)) {
            throw new Error("Esta pasta não tem um perfil exportado pelo Helmet Select.");
        }
        if (Number(raw.format) > FORMAT) throw new Error("Este perfil foi exportado por uma versão mais nova do Helmet Select.");
        // reaproveita a leitura defensiva da biblioteca
        var tmp = parse(JSON.stringify({
            profiles: [{ id: "pkg", name: clean(raw.profile.name) || "Perfil", copyMedia: raw.profile.copyMedia === true }],
            items: raw.items.map(function (it) { var c = copy(it); c.profileId = "pkg"; return c; })
        }), "Perfil");
        return { profile: tmp.profiles[0], items: tmp.items };
    }

    // Junta um pacote na biblioteca como um perfil NOVO. Itens que já existem (mesmo código)
    // ficam de fora. Devolve { lib, profile, added, skipped }.
    function importPackage(lib, pkg) {
        var out = copy(lib);
        var p = { id: newId("p"), name: uniqueProfileName(out, pkg.profile.name), copyMedia: !!pkg.profile.copyMedia };
        out.profiles.push(p);
        out.currentProfile = p.id;
        var added = [], skipped = [];
        pkg.items.forEach(function (it) {
            if (itemById(out, it.id)) { skipped.push(it); return; }
            var c = copy(it);
            c.profileId = p.id;
            c.mediaDir = "";       // força religar a mídia na primeira vez que for usado
            out.items.push(c);
            added.push(c);
        });
        fixGroups(out.items);
        return { lib: out, profile: p, added: added, skipped: skipped };
    }

    // ---------- ajustar até o corte ----------
    // Tudo em ticks. tol = tolerância (um quadro).

    // Próximo corte depois de "after": o menor começo ou fim de clipe que fica mais de tol depois.
    // clips: [{ start, end }]. Devolve null se não houver.
    function nextCut(clips, after, tol) {
        var best = null;
        (clips || []).forEach(function (c) {
            [c.start, c.end].forEach(function (t) {
                if (t > after + (tol || 0) && (best === null || t < best)) best = t;
            });
        });
        return best;
    }

    // Clipes selecionados -> lugares onde o item entra (um por começo diferente), em ordem.
    // O fim de cada lugar é o fim mais longo dos clipes de vídeo que começam ali (ou de qualquer
    // clipe, se não houver vídeo). sel: [{ kind, start, end }].
    function placesFromSelection(sel, tol) {
        var list = (sel || []).slice().sort(function (a, b) { return a.start - b.start; });
        var places = [];
        list.forEach(function (c) {
            var p = places.filter(function (x) { return Math.abs(x.start - c.start) <= (tol || 0); })[0];
            if (!p) { p = { start: c.start, end: null, anyEnd: c.end }; places.push(p); }
            if (c.kind === "video") p.end = p.end === null ? c.end : Math.max(p.end, c.end);
            p.anyEnd = Math.max(p.anyEnd, c.end);
        });
        return places.map(function (p) { return { start: p.start, end: p.end === null ? p.anyEnd : p.end }; });
    }

    // Como ajustar os clipes do molde (a sequência do item) para terminarem no corte.
    // clips: [{ kind, track, start, end }] no tempo do molde; cut: o corte no tempo do molde.
    // lengthen: também esticar o último clipe de cada faixa que termina antes do corte.
    // Devolve, para cada clipe (mesma ordem): { skip } (começa depois do corte: não entra) ou
    // { end } (fim novo; igual ao antigo se não muda).
    function fitPlan(clips, cut, tol, lengthen) {
        tol = tol || 0;
        return clips.map(function (c) {
            if (c.start >= cut - tol) return { skip: true, end: c.end };
            if (c.end > cut + tol) return { skip: false, end: cut };
            var last = !clips.some(function (o) { return o !== c && o.kind === c.kind && o.track === c.track && o.start >= c.end - tol; });
            if (lengthen && last && c.end < cut - tol) return { skip: false, end: cut };
            return { skip: false, end: c.end };
        });
    }

    // Duração em segundos, com uma casa (o Premiere conta 254016000000 ticks por segundo).
    function seconds(ticks) {
        return Math.round((Number(ticks) || 0) / 254016000000 * 10) / 10;
    }

    return {
        FORMAT: FORMAT,
        empty: empty,
        parse: parse,
        stringify: stringify,
        profileById: profileById,
        addProfile: addProfile,
        renameProfile: renameProfile,
        removeProfile: removeProfile,
        setCurrentProfile: setCurrentProfile,
        setProfileCopyMedia: setProfileCopyMedia,
        uniqueProfileName: uniqueProfileName,
        itemById: itemById,
        safeFileName: safeFileName,
        newItem: newItem,
        addItem: addItem,
        updateItem: updateItem,
        removeItem: removeItem,
        removeItems: removeItems,
        orphanEntries: orphanEntries,
        listItems: listItems,
        itemByHotkey: itemByHotkey,
        tagOf: tagOf,
        sequenceNameFor: sequenceNameFor,
        hasTag: hasTag,
        mediaFolderName: mediaFolderName,
        samePath: samePath,
        isInside: isInside,
        baseName: baseName,
        isFilePath: isFilePath,
        mediaRelative: mediaRelative,
        mediaSlot: mediaSlot,
        matchTrack: matchTrack,
        PACKAGE_FILE: PACKAGE_FILE,
        exportProfile: exportProfile,
        parsePackage: parsePackage,
        importPackage: importPackage,
        seconds: seconds,
        RANDOM: RANDOM,
        isRandom: isRandom,
        addGroup: addGroup,
        groupMembers: groupMembers,
        pickRandom: pickRandom,
        nextCut: nextCut,
        placesFromSelection: placesFromSelection,
        fitPlan: fitPlan,
        parseHelperMessage: parseHelperMessage,
        TRANSITION_WHERE: TRANSITION_WHERE,
        TRANSITION_ALIGN: TRANSITION_ALIGN,
        decidePaste: decidePaste,
        transitionLabel: transitionLabel,
        transitionSpots: transitionSpots
    };
});
