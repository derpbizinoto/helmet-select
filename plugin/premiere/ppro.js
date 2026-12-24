// premiere/ppro.js — Helmet Select
// Tudo o que conversa com o Premiere (testado no Premiere 26.5):
//   salvar: In/Out na área da seleção -> createSubsequence -> devolve o In/Out -> tira os clipes
//           que não estavam selecionados -> marcador de início -> nome com etiqueta ->
//           salva o projeto -> projeto novo (salvo ANTES de importar, senão sai vazio) ->
//           importSequences nele -> salva e fecha -> a sequência vai para a pasta "Helmet Select".
//   usar:   importSequences do .prproj do item (se ainda não estiver no projeto) ->
//           createCloneTrackItemAction de cada clipe, deslocado para o marcador cair no playhead;
//           ou, em "Sequência inteira", copia a sequência do item e cola na timeline (pasteWhole).
//           Antes de duplicar, salva o projeto para ler as faixas selecionadas (selectedTracks).
// APIs (referência oficial, 25.6+): Project (getActiveProject, getActiveSequence, getSequences,
// lockedAccess, executeTransaction, importSequences, createProject, open, save, close,
// deleteSequence, getRootItem, path), Sequence (getSelection, getPlayerPosition,
// setPlayerPosition, get/createSet In/OutPoint, createSubsequence, getProjectItem,
// get Video/Audio Track(Count), getSettings, guid, name), SequenceEditor (getEditor,
// createCloneTrackItemAction, createRemoveItemsAction), track items (getTrackIndex, getStartTime,
// getEndTime, getInPoint, getName, isAdjustmentLayer, createSetEndAction, createMoveAction),
// TrackItemSelection, Markers, FolderItem, ClipProjectItem (getMediaFilePath, isSequence,
// canChangeMediaPath, changeMediaFilePath: direto, sem desfazer), VideoTrack/AudioTrack.name,
// Project.openSequence/setActiveSequence/closeSequence (26.2), TransitionFactory, AddTransitionOptions, Guid,
// CloseProjectOptions, TickTime. Regra do 26.3: toda ação create*Action é criada dentro de
// project.lockedAccess.
var HSPremiere = (function () {
    "use strict";

    var L = HSLibrary;
    var app = null;
    function ppro() { if (!app) app = require("premierepro"); return app; }

    var START_MARKER = "Helmet Select - início";

    async function val(x) { return await x; }
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function guidText(g) {
        if (g === undefined || g === null) return "";
        try { return String(g.toString()); } catch (e) { return String(g); }
    }
    function ticks(n) { return ppro().TickTime.createWithTicks(String(Math.round(n))); }
    function constant(group, name, fallback) {
        var C = ppro().Constants || {};
        return C[group] && C[group][name] !== undefined ? C[group][name] : fallback;
    }

    // ---------- contexto ----------
    async function getContext() {
        var a;
        try { a = ppro(); } catch (e) { throw new Error("Fora do Premiere: a API premierepro não está disponível."); }
        var project = await a.Project.getActiveProject();
        if (!project) throw new Error("Nenhum projeto aberto.");
        var sequence = await project.getActiveSequence();
        if (!sequence) throw new Error("Abra uma sequência na timeline.");
        var settings = await sequence.getSettings();
        var frameRate = await val(settings.getVideoFrameRate());
        var tpf = a.TickTime.createWithFrameAndFrameRate(1, frameRate).ticksNumber;
        return { project: project, sequence: sequence, ticksPerFrame: tpf };
    }

    // Uma transação = um Ctrl+Z. build(add) recebe a função que junta as ações.
    function runTransaction(project, label, build) {
        var ok = false, inner = null;
        project.lockedAccess(function () {
            ok = project.executeTransaction(function (compound) {
                try {
                    build(function (action) {
                        if (!action) throw new Error("O Premiere não criou a ação.");
                        if (compound.addAction(action) === false) throw new Error("O Premiere recusou uma das ações.");
                    });
                } catch (e) { inner = e; throw e; }
            }, label);
        });
        if (inner) throw inner;
        if (!ok) throw new Error("O Premiere recusou a operação. Nada foi alterado.");
        return true;
    }

    function isAudioItem(item) {
        var a = ppro();
        try { if (a.AudioClipTrackItem && item instanceof a.AudioClipTrackItem) return true; } catch (e) { /* sem a classe */ }
        return false;
    }

    // full: também o In da mídia e se é camada de ajuste (para copiar efeitos)
    async function describeItem(item, full) {
        var d = {
            item: item,
            kind: isAudioItem(item) ? "audio" : "video",
            name: String((await val(item.getName())) || ""),
            track: await item.getTrackIndex(),
            startTicks: (await item.getStartTime()).ticksNumber,
            endTicks: (await item.getEndTime()).ticksNumber
        };
        if (full) {
            try { d.inTicks = (await item.getInPoint()).ticksNumber; } catch (e) { d.inTicks = 0; }
            try { d.adjustment = !!(await item.isAdjustmentLayer()); } catch (e) { d.adjustment = false; }
        }
        return d;
    }

    async function getSelectedItems(ctx, full) {
        var sel = await ctx.sequence.getSelection();
        var items = sel ? ((await sel.getTrackItems()) || []) : [];
        var out = [];
        for (var i = 0; i < items.length; i++) out.push(await describeItem(items[i], full));
        out.sort(function (x, y) { return x.startTicks - y.startTicks || x.track - y.track; });
        return out;
    }

    // Todos os clipes (vídeo e áudio) de uma sequência.
    async function allClipItems(seq) {
        var type = constant("TrackItemType", "CLIP", 1);
        var out = [];
        var nv = await seq.getVideoTrackCount();
        for (var v = 0; v < nv; v++) {
            var t = await seq.getVideoTrack(v);
            ((await val(t.getTrackItems(type, false))) || []).forEach(function (it) { out.push(it); });
        }
        var na = await seq.getAudioTrackCount();
        for (var k = 0; k < na; k++) {
            var at = await seq.getAudioTrack(k);
            ((await val(at.getTrackItems(type, false))) || []).forEach(function (it) { out.push(it); });
        }
        return out;
    }

    // Ponto da sequência do item que cai no playhead: o marcador de início, senão o primeiro
    // marcador, senão o começo do primeiro clipe.
    async function anchorOf(seq, items) {
        try {
            var mk = await ppro().Markers.getMarkers(seq);
            var list = (await val(mk.getMarkers())) || [];
            var best = null;
            for (var i = 0; i < list.length; i++) {
                var nm = String((await val(list[i].getName())) || "");
                var st = (await val(list[i].getStart())).ticksNumber;
                if (nm === START_MARKER) return st;
                if (best === null || st < best) best = st;
            }
            if (best !== null) return best;
        } catch (e) { /* sem marcadores */ }
        var min = null;
        for (var j = 0; j < items.length; j++) {
            var s = (await items[j].getStartTime()).ticksNumber;
            if (min === null || s < min) min = s;
        }
        return min === null ? 0 : min;
    }

    // ---------- salvar a seleção como item ----------
    // item: o item novo (core/library.js), libPath: caminho completo do .prproj a criar.
    // Devolve os dados que faltam no item (código da sequência, duração, contagem).
    // mediaFolder (opcional): pasta itens/<item>_midia/ já criada; a mídia é copiada para lá.
    async function saveSelection(ctx, item, libPath, log, mediaFolder) {
        var a = ppro();
        var srcPath = String(ctx.project.path || "");
        if (!srcPath) throw new Error("Salve o projeto pelo menos uma vez antes de salvar seleções.");
        var sel = await getSelectedItems(ctx);
        if (!sel.length) throw new Error("Selecione um ou mais clipes na timeline.");
        var start = Math.min.apply(null, sel.map(function (c) { return c.startTicks; }));
        var end = Math.max.apply(null, sel.map(function (c) { return c.endTicks; }));
        var playhead = (await ctx.sequence.getPlayerPosition()).ticksNumber;
        var oldIn = await ctx.sequence.getInPoint(), oldOut = await ctx.sequence.getOutPoint();

        // 1) sequência só com a área da seleção (todas as faixas)
        runTransaction(ctx.project, "Helmet Select: marcar área", function (add) {
            add(ctx.sequence.createSetInPointAction(ticks(start)));
            add(ctx.sequence.createSetOutPointAction(ticks(end)));
        });
        var sub = null;
        try { sub = await ctx.sequence.createSubsequence(true); }
        finally {
            runTransaction(ctx.project, "Helmet Select: devolver In/Out", function (add) {
                add(ctx.sequence.createSetInPointAction(oldIn));
                add(ctx.sequence.createSetOutPointAction(oldOut));
            });
        }
        if (!sub) throw new Error("O Premiere não criou a sequência da seleção.");
        log("sequência da seleção: " + sub.name);

        var saved = null;
        try {
            // 2) tira o que estava na área mas não foi selecionado
            var subItems = await allClipItems(sub);
            var subInfo = [];
            for (var i = 0; i < subItems.length; i++) subInfo.push(await describeItem(subItems[i]));
            var subStart = subInfo.length ? Math.min.apply(null, subInfo.map(function (s) { return s.startTicks; })) : 0;
            var tol = ctx.ticksPerFrame;
            var extra = subInfo.filter(function (s) {
                return !sel.some(function (c) {
                    return c.kind === s.kind && c.track === s.track && c.name === s.name &&
                        Math.abs((c.startTicks - start) - (s.startTicks - subStart)) <= tol;
                });
            });
            if (extra.length) {
                var subEditor = a.SequenceEditor.getEditor(sub);
                var removed = false;
                ctx.project.lockedAccess(function () {
                    a.TrackItemSelection.createEmptySelection(function (selection) {
                        extra.forEach(function (s) { selection.addItem(s.item, true); });
                        removed = ctx.project.executeTransaction(function (compound) {
                            compound.addAction(subEditor.createRemoveItemsAction(selection, false, constant("MediaType", "ANY", 0), false));
                        }, "Helmet Select: limpar sequência");
                    });
                });
                log(removed ? "clipes fora da seleção removidos: " + extra.length : "AVISO: não consegui remover " + extra.length + " clipe(s) fora da seleção");
            }
            var kept = subInfo.filter(function (s) { return extra.indexOf(s) < 0; });

            // 3) marcador de início (onde estava o playhead) e nome com etiqueta
            var inside = playhead >= start && playhead <= end;
            var markerAt = (inside ? playhead - start : 0) + subStart;
            var subPi = await sub.getProjectItem();
            var mk = await a.Markers.getMarkers(sub);
            var seqName = L.sequenceNameFor(item);
            runTransaction(ctx.project, "Helmet Select: nomear", function (add) {
                if (subPi) add(subPi.createSetNameAction(seqName));
                add(mk.createAddMarkerAction(START_MARKER, "Comment", ticks(markerAt), ticks(0), ""));
            });
            log(inside ? "marcador de início no playhead" : "playhead fora da seleção: início no primeiro clipe");

            // 4) projeto do item
            log("salvando o projeto atual…");
            if (!(await ctx.project.save())) throw new Error("O Premiere não salvou o projeto atual.");
            var lib = await a.Project.createProject(libPath);
            if (!lib) throw new Error("O Premiere não criou o arquivo do item.");
            await lib.save();   // sem isto o projeto novo sai vazio
            await lib.importSequences(srcPath, [sub.guid]);
            var libSeqs = [];
            for (var tries = 0; tries < 20; tries++) {
                libSeqs = (await lib.getSequences()) || [];
                if (libSeqs.length) break;
                await sleep(500);
            }
            var found = libSeqs.filter(function (s) { return L.hasTag(s.name, item); })[0] || libSeqs[0];
            var media = null;
            if (found && mediaFolder) {
                try { media = await copyMediaIntoProject(lib, mediaFolder, log); }
                catch (e) { log("AVISO: a mídia não foi copiada (" + e.message + ")"); media = null; }
            }
            await lib.save();
            var opts = new a.CloseProjectOptions();
            try { opts = opts.setPromptIfDirty(false) || opts; } catch (e) { /* ignora */ }
            await lib.close(opts);
            if (!found) throw new Error("O arquivo do item ficou vazio: o Premiere não copiou a sequência.");
            log("item gravado: " + libPath);

            saved = {
                sequenceId: guidText(found.guid),
                sequenceName: String(found.name || seqName),
                durationTicks: end - start,
                video: kept.filter(function (s) { return s.kind === "video"; }).length,
                audio: kept.filter(function (s) { return s.kind === "audio"; }).length,
                mediaResult: media
            };
        } finally {
            // se não deu certo, a sequência sai do seu projeto
            if (!saved) try {
                var gone = await ctx.project.deleteSequence(sub);
                log(gone ? "sequência da seleção apagada do projeto" : "AVISO: a sequência da seleção ficou no projeto");
            } catch (e) { log("AVISO: não apaguei a sequência da seleção (" + e.message + ")"); }
        }
        // 5) a sequência fica no projeto, na pasta "Helmet Select": é o molde que o primeiro uso
        // importaria (findImported acha pela etiqueta). Importar um item recém-salvo no mesmo projeto
        // já travou o Premiere 26.5.2 por 3 minutos.
        await keepActive(ctx, sub, log);
        saved.binned = await moveToBin(ctx.project, sub, log);
        return saved;
    }

    // ---------- usar um item ----------
    // Se a sequência guardada ficou aberta na timeline, volta para a que estava em uso.
    async function keepActive(ctx, sub, log) {
        try {
            var now = await ctx.project.getActiveSequence();
            if (now && guidText(now.guid) === guidText(sub.guid)) await ctx.project.setActiveSequence(ctx.sequence);
        } catch (e) { log("AVISO: não voltei para a sua sequência (" + e.message + ")"); }
    }

    async function findImported(ctx, item) {
        var list = (await ctx.project.getSequences()) || [];
        for (var i = 0; i < list.length; i++) if (L.hasTag(list[i].name, item)) return list[i];
        return null;
    }

    async function importItem(ctx, item, path, log) {
        var a = ppro();
        if (!item.sequenceId) throw new Error("O item não tem o código da sequência. Salve-o de novo.");
        var guid = a.Guid && a.Guid.fromString ? a.Guid.fromString(item.sequenceId) : item.sequenceId;
        log("importando o item: " + path);
        var t0 = Date.now();
        var took = function () { return " (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)"; };
        var ok = await ctx.project.importSequences(path, [guid]);
        if (!ok) { log("importSequences → " + ok + took()); throw new Error("O Premiere não conseguiu importar o item. Veja o Log."); }
        for (var tries = 0; tries < 20; tries++) {
            var seq = await findImported(ctx, item);
            if (seq) { log("item importado para o projeto: " + seq.name + took()); return seq; }
            await sleep(250);
        }
        log("o Premiere aceitou a importação, mas a sequência não apareceu" + took());
        throw new Error("O Premiere não conseguiu importar o item. Veja o Log.");
    }

    // A sequência do item (o "molde") dentro do projeto aberto; importa na primeira vez.
    async function prepareTemplate(ctx, item, path, log) {
        var seq = await findImported(ctx, item);
        var imported = false, binned = false;
        if (!seq) {
            seq = await importItem(ctx, item, path, log);
            imported = true;
            // o molde vai para a pasta "Helmet Select" ANTES dos clipes: assim o Ctrl+Z dos clipes
            // não traz a sequência de volta para a raiz do painel Projeto
            binned = await moveToBin(ctx.project, seq, log);
        }
        if (guidText(seq.guid) === guidText(ctx.sequence.guid)) throw new Error("A timeline aberta é a própria sequência do item. Abra outra sequência.");
        return { seq: seq, imported: imported, binned: binned };
    }

    // Clipes da timeline aberta que contam como "corte": os de vídeo; se não houver, os de áudio.
    async function cutClips(seq) {
        var all = await describeAll(seq);
        var video = all.filter(function (d) { return d.kind === "video"; });
        return (video.length ? video : all).map(function (d) { return { start: d.startTicks, end: d.endTicks }; });
    }

    // Faixas selecionadas na timeline (V/A). A API não tem como perguntar, e o Premiere só grava isso
    // no arquivo do projeto: por isso o painel salva o projeto e lê de lá (HSPrproj.readTargets).
    // Devolve { video: [true/false], audio: [true/false] } ou null (o motivo vai para o Log).
    async function selectedTracks(ctx, log) {
        try {
            var path = String(ctx.project.path || "");
            if (!path) throw new Error("O projeto ainda não foi salvo nenhuma vez.");
            if (!(await ctx.project.save())) throw new Error("O Premiere não salvou o projeto atual.");
            var t = HSPrproj.readTargets(await HSFiles.readPath(path), guidText(ctx.sequence.guid));
            var names = function (letter, list) { return list.map(function (on, i) { return on ? letter + (i + 1) : ""; }).filter(Boolean).join(" ") || "nenhuma"; };
            log("faixas selecionadas: vídeo " + names("V", t.video) + " (de " + t.video.length + ") · áudio " + names("A", t.audio) + " (de " + t.audio.length + ")");
            return t;
        } catch (e) { log("AVISO: não li as faixas selecionadas (" + e.message + ")"); return null; }
    }

    // opts: { insert, fit (ajustar até o próximo corte), each (em cada clipe selecionado) }.
    // source: as transições lidas do .prproj: { transitions, fileClips } (transitions null = não deu
    // para ler).
    // Ajustar até o corte: na MESMA transação (um Ctrl+Z), o fim dos clipes do molde é mudado,
    // os clipes são duplicados e o fim do molde volta ao que era. Assim o Sobrepor não apaga
    // nada depois do corte. Se o Premiere duplicar sem respeitar o fim novo, o painel corrige
    // depois, numa segunda transação (então seriam dois Ctrl+Z).
    async function insertItem(ctx, item, path, opts, source, log) {
        var a = ppro();
        var tpl = await prepareTemplate(ctx, item, path, log);
        var seq = tpl.seq;

        var items = await allClipItems(seq);
        if (!items.length) throw new Error("A sequência do item está vazia.");
        // (Sequência inteira não passa por aqui: colar a sequência pela API sempre a aninha, então
        // o painel usa pasteWhole.)
        var anchor = await anchorOf(seq, items);
        var playhead = (await ctx.sequence.getPlayerPosition()).ticksNumber;
        var tol = ctx.ticksPerFrame;
        var info = [];
        for (var d = 0; d < items.length; d++) info.push(await describeItem(items[d]));

        // faixa de destino: a do item, pelo nome; senão, a selecionada na timeline (nos dois casos, a
        // faixa mais baixa do item cai nela); senão, as faixas em que o item foi salvo
        var vOff = 0, aOff = 0, missing = [], tracks = { used: [], unread: false };
        var names = item.videoTrack || item.audioTrack ? await trackNames(ctx.sequence) : null;
        var targets, asked = false;
        var place = async function (kind, letter, wanted) {
            var mine = info.filter(function (x) { return x.kind === kind; }).map(function (x) { return x.track; });
            if (!mine.length) return 0;
            if (wanted) {
                var idx = L.matchTrack(names[kind], wanted);
                if (idx >= 0) return idx - Math.min.apply(null, mine);
                missing.push(wanted);
                log("faixa \"" + wanted + "\" não existe nesta sequência. Faixas: " + names[kind].join(", "));
            }
            if (!asked) { asked = true; targets = await selectedTracks(ctx, log); tracks.unread = !targets; }
            var t = L.targetOffset(mine, targets && targets[kind]);
            if (t.track !== null) tracks.used.push(letter + (t.track + 1));
            return t.offset;
        };
        vOff = await place("video", "V", item.videoTrack);
        aOff = await place("audio", "A", item.audioTrack);
        log("deslocamento de faixas: V " + vOff + " · A " + aOff);

        // onde o item entra: no playhead, ou no começo de cada clipe selecionado
        var fit = { asked: !!opts.fit, ignored: false, noCut: false, corrected: 0, noLengthen: false, cuts: 0 };
        if (fit.asked && opts.insert) { fit.ignored = true; log("Ajustar até o corte não vale com Inserir: ignorado"); }
        var useFit = fit.asked && !fit.ignored;
        var places = [];
        if (opts.each) {
            var sel = await getSelectedItems(ctx);
            if (!sel.length) throw new Error("Selecione na timeline os clipes onde o item vai entrar.");
            L.placesFromSelection(sel.map(function (s) { return { kind: s.kind, start: s.startTicks, end: s.endTicks }; }), tol)
                .forEach(function (p) { places.push({ at: p.start, cut: useFit ? p.end : null }); });
            log("lugares (clipes selecionados): " + places.length);
        } else {
            var cut = useFit ? L.nextCut(await cutClips(ctx.sequence), playhead, tol) : null;
            if (useFit && cut === null) { fit.noCut = true; log("nenhum corte depois do playhead: o item entra inteiro"); }
            places.push({ at: playhead, cut: cut });
        }
        var editor = a.SequenceEditor.getEditor(ctx.sequence);
        var src = info.map(function (x) { return { kind: x.kind, track: x.track, start: x.startTicks, end: x.endTicks }; });
        var itemStart = Math.min.apply(null, info.map(function (x) { return x.startTicks; }));
        var itemLen = Math.max.apply(null, info.map(function (x) { return x.endTicks; })) - itemStart;
        // Inserir: o Inserir do Premiere (pela extensão) só empurra as faixas que recebem clipes.
        // Por isso o painel empurra ele mesmo TODAS as faixas (createMoveAction em cada clipe que
        // começa depois do ponto) e depois cola com Sobrepor. Um clipe que atravessa o ponto não é
        // cortado (a API não corta): fica onde está e o item cobre o pedaço dele.
        var existing = opts.insert ? (await describeAll(ctx.sequence)).map(function (x) { return { item: x.item, start: x.startTicks }; }) : [];
        var pushed = 0;

        // monta a lista de passos (sem criar as ações ainda)
        //   lengthen = esticar clipes curtos (ajuste até o corte)
        //   native   = usar o Inserir do próprio Premiere (se mover os clipes for recusado)
        function steps(lengthen, native) {
            var list = [], expected = [], shift = 0, moves = 0;
            var cur = existing.map(function (c) { return { item: c.item, start: c.start }; });
            // Inserir nativo: do último lugar para o primeiro (inserir num lugar não mexe nos anteriores).
            // Empurrar todas: do primeiro para o último, somando o que já foi empurrado.
            var order = places.slice().sort(function (x, y) { return native ? y.at - x.at : x.at - y.at; });
            order.forEach(function (p, place) {
                var at = p.at + (opts.insert && !native ? shift : 0);
                var offset = at - anchor;
                if (opts.insert && !native) {
                    var point = itemStart + offset;
                    cur.filter(function (c) { return c.start >= point - tol; })
                        .sort(function (x, y) { return y.start - x.start; })   // o mais à direita primeiro: ninguém passa por cima de ninguém
                        .forEach(function (c) {
                            list.push(function () { return c.item.createMoveAction(ticks(itemLen)); });
                            c.start += itemLen;
                            moves++;
                        });
                    shift += itemLen;
                }
                var plan = p.cut === null ? null : L.fitPlan(src, p.cut - offset, tol, lengthen);
                var changed = [];
                if (plan) info.forEach(function (x, i) { if (!plan[i].skip && plan[i].end !== x.endTicks) changed.push({ x: x, end: plan[i].end }); });
                changed.forEach(function (c) { list.push(function () { return c.x.item.createSetEndAction(ticks(c.end)); }); });
                info.forEach(function (x, i) {
                    if (plan && plan[i].skip) return;
                    list.push(function () { return editor.createCloneTrackItemAction(x.item, ticks(offset), vOff, aOff, false, !!(opts.insert && native)); });
                    expected.push({ kind: x.kind, track: x.track + (x.kind === "video" ? vOff : aOff), start: x.startTicks + offset, cut: p.cut, src: i, place: place });
                });
                changed.forEach(function (c) { list.push(function () { return c.x.item.createSetEndAction(ticks(c.x.endTicks)); }); });
            });
            return { list: list, expected: expected, moves: moves, native: !!native };
        }
        function run(plan) {
            runTransaction(ctx.project, "Helmet Select: " + item.name, function (add) { plan.list.forEach(function (mk) { add(mk()); }); });
        }

        var plan = steps(true, false);
        var nativeInsert = false;
        if (opts.insert) {
            try { run(plan); pushed = plan.moves; log("Inserir: " + plan.moves + " clipe(s) empurrado(s) em todas as faixas"); }
            catch (e) {
                log("o Premiere recusou empurrar as faixas (" + e.message + "): usando o Inserir do Premiere");
                plan = steps(true, true);
                run(plan);
                nativeInsert = true;
            }
        } else if (useFit) {
            try { run(plan); }
            catch (e) {
                // esticar pode ser recusado (vídeo ou áudio sem mais mídia depois do fim): tenta só encurtar
                log("o Premiere recusou esticar (" + e.message + "): tentando só encurtar");
                plan = steps(false, false);
                run(plan);
                fit.noLengthen = true;
            }
        } else run(plan);

        // os clipes colados: os que estão onde cada clone devia cair (tipo, faixa e começo)
        async function pasted() {
            var all = await describeAll(ctx.sequence);
            return all.filter(function (x) {
                return plan.expected.some(function (p) { return p.kind === x.kind && p.track === x.track && Math.abs(p.start - x.startTicks) <= tol; });
            });
        }
        var fresh = await pasted();

        // conferência: algum clipe novo passou do corte? (o Premiere duplicou sem o fim novo)
        if (useFit) {
            var fix = [];
            fresh.forEach(function (x) {
                var e = plan.expected.filter(function (p) { return p.cut !== null && p.kind === x.kind && Math.abs(p.start - x.startTicks) <= tol; })[0];
                if (e) fit.cuts++;
                if (e && x.endTicks > e.cut + tol) fix.push({ x: x, cut: e.cut });
            });
            if (fix.length) {
                log("o Premiere duplicou " + fix.length + " clipe(s) sem o fim novo: corrigindo (mais um Ctrl+Z)");
                try {
                    runTransaction(ctx.project, "Helmet Select: ajustar até o corte", function (add) {
                        fix.forEach(function (f) { add(f.x.item.createSetEndAction(ticks(f.cut))); });
                    });
                    fit.corrected = fix.length;
                    fresh = await pasted();
                } catch (e2) { log("AVISO: não consegui ajustar depois (" + e2.message + ")"); }
            }
        }

        // duplicar os clipes não traz as transições: o painel recria as do item nos clipes
        // colados (mais um Ctrl+Z)
        var trans = null;
        try { trans = await pasteTransitions(ctx, item, source, info, plan.expected, fresh, places.length, tol, log); }
        catch (e) { log("AVISO: transições: " + e.message); trans = { error: e.message }; }

        // os clipes novos ficam selecionados (para o Ctrl+L), se o Premiere deixar. Em "cada clipe
        // selecionado", a seleção de antes fica (para poder usar outro item nos mesmos lugares).
        var selected = opts.each ? false : selectItems(ctx, fresh.map(function (x) { return x.item; }));
        return {
            count: plan.expected.length, places: places.length, imported: tpl.imported, binned: tpl.binned,
            selected: selected, missingTracks: missing, tracks: tracks, fit: fit,
            pushed: pushed, nativeInsert: nativeInsert, transitions: trans
        };
    }

    // ---------- transições de vídeo ----------
    // Referência oficial (25.6): TransitionFactory.createVideoTransition(matchName) /
    // getVideoTransitionMatchNames(), AddTransitionOptions (setApplyToStart, setDuration,
    // setForceSingleSided, setTransitionAlignment),
    // VideoClipTrackItem.createAddVideoTransitionAction(transição, opções).
    // A API devolve null para cada transição da timeline: não dá para LER qual é nem onde está. Por
    // isso elas são lidas do .prproj do item (core/prproj.js) e recriadas nos clipes colados, com
    // qual, onde, duração e alinhamento. Os controles voltam ao padrão: a API não deixa mudar os de
    // uma transição criada. Transições de áudio: a API não tem nada.

    // As transições do .prproj de um item (veja HSPrproj.read). Guardado enquanto o arquivo não mudar.
    function readItemTransitions(item, path) {
        return HSFiles.readParsed(path, function (bytes) { return HSPrproj.read(bytes, item); });
    }

    // Lista das transições de vídeo que este Premiere tem (matchNames).
    async function transitionNames() {
        var names = (await val(ppro().TransitionFactory.getVideoTransitionMatchNames())) || [];
        return names.map(String).filter(function (n) { return !!n; });
    }

    // Põe as transições nos clipes colados. source: veja insertItem.
    // Devolve { added, shortened, dropped, steps (quantos Ctrl+Z), problems: [{ why, names }] }.
    //   why: "missing" (não instalada), "refused" (o Premiere recusou), "lost" (sem clipe)
    async function pasteTransitions(ctx, item, source, info, expected, fresh, places, tol, log) {
        var r = { added: 0, shortened: 0, dropped: 0, steps: 0, problems: [] };
        function problem(why, name) {
            var p = r.problems.filter(function (x) { return x.why === why; })[0];
            if (!p) { p = { why: why, names: [] }; r.problems.push(p); }
            p.names.push(name);
        }
        var clips = info.map(function (x) { return { kind: x.kind, track: x.track, start: x.startTicks, end: x.endTicks }; });
        var pasted = expected.map(function (e) {
            var clip = fresh.filter(function (x) { return x.kind === e.kind && x.track === e.track && Math.abs(x.startTicks - e.start) <= tol; })[0];
            return clip ? { src: e.src, place: e.place, found: true, start: clip.startTicks, end: clip.endTicks, item: clip.item }
                        : { src: e.src, place: e.place, found: false };
        });
        if (!source.transitions || !source.transitions.length) return r;
        var offset = HSPrproj.timeOffset(source.fileClips, clips, tol);
        if (offset === null) log("AVISO: a sequência do item neste projeto não é igual à do arquivo: só entram as transições que ainda têm o mesmo corte");
        else if (offset) log("tempos do arquivo e da API com origem diferente: " + offset + " ticks");
        var plan = HSPrproj.planJobs(source.transitions, clips, pasted, places, offset || 0, tol);
        r.shortened = plan.shortened; r.dropped = plan.dropped;
        plan.lost.forEach(function (n) { problem("lost", n); });

        var installed = [];
        try { if (plan.jobs.length) installed = await transitionNames(); }
        catch (e) { log("AVISO: não li a lista de transições instaladas (" + e.message + ")"); }
        var jobs = plan.jobs.filter(function (j) {
            if (!installed.length || installed.indexOf(j.matchName) >= 0) return true;
            problem("missing", j.label);
            log("transição não instalada: " + j.matchName);
            return false;
        });
        if (jobs.length) await applyJobs(ctx, jobs, pasted, r, problem, log);
        return r;
    }

    // Uma transação com todas. Se o Premiere recusar: tenta com o alinhamento arredondado (a
    // referência não diz se frações valem) e, por fim, uma a uma.
    async function applyJobs(ctx, jobs, pasted, r, problem, log) {
        var a = ppro();
        function describe(j, rounded) {
            return j.label + " (" + (j.toStart ? "começo" : "fim") + (j.single ? ", um lado" : ", no corte, alinhamento " + (rounded ? HSPrproj.roundAlign(j.align) : j.align)) +
                ", " + Math.round(j.duration / ctx.ticksPerFrame * 10) / 10 + " quadro(s))";
        }
        async function attempt(list, rounded) {
            // criadas fora da transação (createVideoTransition pode ser Promise)
            var made = [];
            for (var i = 0; i < list.length; i++) {
                var tr = await val(a.TransitionFactory.createVideoTransition(list[i].matchName));
                if (!tr) throw new Error("O Premiere não criou a transição.");
                made.push(tr);
            }
            runTransaction(ctx.project, "Helmet Select: transições", function (add) {
                list.forEach(function (j, k) {
                    var o = new a.AddTransitionOptions();
                    o = o.setApplyToStart(j.toStart) || o;
                    o = o.setDuration(ticks(j.duration)) || o;
                    o = o.setForceSingleSided(j.single) || o;
                    if (!j.single) o = o.setTransitionAlignment(rounded ? HSPrproj.roundAlign(j.align) : j.align) || o;
                    add(pasted[j.pasted].item.createAddVideoTransitionAction(made[k], o));
                });
            });
            r.added += list.length;
            r.steps++;
            log("transições coladas: " + list.map(function (j) { return describe(j, rounded); }).join("; "));
        }
        // true se entrou; tenta o alinhamento exato e depois o arredondado
        async function tryBoth(list) {
            var fraction = list.some(function (j) { return !j.single && HSPrproj.roundAlign(j.align) !== j.align; });
            for (var round = 0; round < (fraction ? 2 : 1); round++) {
                try { await attempt(list, round === 1); return true; }
                catch (e) { log("o Premiere recusou " + list.length + " transição(ões)" + (round ? " com o alinhamento arredondado" : "") + ": " + e.message); }
            }
            return false;
        }
        if (await tryBoth(jobs)) return;
        for (var n = 0; n < jobs.length; n++) {
            if (jobs.length === 1 || !(await tryBoth([jobs[n]]))) problem("refused", jobs[n].label);
        }
    }

    // ---------- Sequência inteira: copiar e colar ----------
    // A API não tem copiar e colar, e colar a sequência por ela (createOverwriteItemAction) sempre a
    // aninha. Então o painel abre a sequência do item, e o Helmet Select Hotkeys aperta as teclas do
    // próprio Premiere: Ctrl+A, Ctrl+C, e, de volta à sequência da pessoa, Ctrl+V ou Ctrl+Shift+V.
    // Assim entram só os clipes, soltos, com as transições de vídeo e áudio e todos os ajustes.
    // (Até a 1.1.0 era pelo Monitor de origem. Ele leva também as faixas VAZIAS da sequência do item,
    // e o Sobrepor apagava o que estava embaixo.)
    // O Premiere cola a partir da faixa mais baixa selecionada; sem nenhuma, nas faixas do item. Com
    // TODAS selecionadas ele usaria a V1/A1, o que não é a regra do painel: aí nada é colado.
    // O começo do item vai para o playhead. Para o marcador de início cair onde o playhead estava, o
    // painel recua o playhead antes.
    //   press(tecla)  "focus" (Shift+3), "all", "copy", "overwrite" ou "insert"; devolve { ok, why }.
    //                 null = sem o programa: a sequência do item fica aberta e a pessoa copia e cola.
    // Devolve { done, why, match (entrou igual ao item), used (faixas), unread, imported, binned }.
    async function pasteWhole(ctx, item, path, opts, press, log) {
        var tpl = await prepareTemplate(ctx, item, path, log);
        var seq = tpl.seq;
        var info = await describeAll(seq);
        if (!info.length) throw new Error("A sequência do item está vazia.");
        var anchor = await anchorOf(seq, info.map(function (x) { return x.item; }));
        var start = Math.min.apply(null, info.map(function (x) { return x.startTicks; }));
        var lead = Math.max(0, anchor - start);
        var playhead = (await ctx.sequence.getPlayerPosition()).ticksNumber;
        if (playhead - lead < 0) throw new Error("O playhead está perto demais do começo da sequência: o item começa antes do marcador de início. Mova o playhead para a direita.");

        var targets = await selectedTracks(ctx, log);
        var r = { done: false, why: "", match: false, used: [], unread: !targets, imported: tpl.imported, binned: tpl.binned };
        var kinds = ["video", "audio"].map(function (kind) {
            var mine = info.filter(function (x) { return x.kind === kind; }).map(function (x) { return x.track; });
            var on = (targets && targets[kind]) || [];
            if (mine.length && Math.min.apply(null, mine) > 0 && on.length && on.indexOf(false) < 0) {
                throw new Error("Com todas as faixas selecionadas, o Premiere colaria o item na V1 ou na A1. Na timeline, deixe selecionada só a faixa de destino, ou nenhuma (aí ele fica nas faixas em que foi salvo).");
            }
            var t = L.targetOffset(mine, on);
            if (t.track !== null) r.used.push((kind === "video" ? "V" : "A") + (t.track + 1));
            return { kind: kind, offset: t.offset };
        });

        if (!press) {
            await ctx.sequence.setPlayerPosition(ticks(playhead - lead));
            await activate(ctx, seq);
            return r;
        }
        async function key(name) {
            var k = await press(name);
            log("tecla " + name + ": " + (k.ok ? "apertada" : "não apertada (" + k.why + ")"));
            if (!k.ok) r.why = k.why;
            return k.ok;
        }
        // Aperta e confere se fez efeito. Se não fez, a timeline não estava em foco: aperta Shift+3 e
        // tenta de novo. (Com a timeline já em foco, Shift+3 troca de sequência: não vai na 1ª vez, e
        // a sequência certa é reaberta depois dele.)
        async function pressUntil(name, target, tries, worked) {
            for (var round = 0; round < 2; round++) {
                if (round) { if (!(await key("focus"))) return false; await sleep(250); }
                if (!(await activate(ctx, target))) { r.why = "sequence"; return false; }
                if (!(await key(name))) return false;
                for (var t = 0; t < tries; t++) { await sleep(150); if (await worked()) return true; }
                log("a tecla " + name + " não teve efeito");
            }
            r.why = "nochange";
            return false;
        }

        try {
            if (!(await activate(ctx, seq))) { r.why = "sequence"; return r; }
            // sem seleção antes: assim a seleção cheia prova que o Ctrl+A caiu nesta timeline
            try { await seq.clearSelection(); } catch (e) { log("clearSelection: " + e.message); }
            var all = await pressUntil("all", seq, 10, async function () {
                var sel = await seq.getSelection();
                return ((sel && (await sel.getTrackItems())) || []).length >= info.length;
            });
            if (!all || !(await key("copy"))) return r;
            await sleep(400);

            if (!(await activate(ctx, ctx.sequence))) { r.why = "sequence"; return r; }
            await ctx.sequence.setPlayerPosition(ticks(playhead - lead));
            if (lead) log("playhead recuado em " + lead + ": o item começa antes do marcador");
            await sleep(150);
            var before = await timelineStamp(ctx);
            r.done = await pressUntil(opts.insert ? "insert" : "overwrite", ctx.sequence, 30, async function () { return (await timelineStamp(ctx)) !== before; });
            for (var n = 0; r.done && !r.match && n < 5; n++) {
                if (n) await sleep(200);
                r.match = pastedAsSaved(info, await describeAll(ctx.sequence), playhead - lead - start, targets ? kinds : null, ctx.ticksPerFrame);
            }
            log(r.done ? "colado" + (r.match ? ", igual ao item" : ", mas diferente do item") : "não colou (" + r.why + ")");
            return r;
        } finally {
            await activate(ctx, ctx.sequence);
            try { if (ctx.project.closeSequence) await ctx.project.closeSequence(seq); } catch (e) { log("AVISO: a aba do item ficou aberta (" + e.message + ")"); }
            if (!(await activate(ctx, ctx.sequence))) log("AVISO: não voltei para a sua sequência");
            if (!r.done) await ctx.sequence.setPlayerPosition(ticks(playhead));
        }
    }

    // Deixa a sequência aberta e em uso; true se o Premiere confirmou.
    async function activate(ctx, seq) {
        var want = guidText(seq.guid);
        for (var t = 0; t < 15; t++) {
            var now = await ctx.project.getActiveSequence();
            if (now && guidText(now.guid) === want) return true;
            if (t === 0 || t === 7) {
                try { await ctx.project.openSequence(seq); } catch (e) { /* o setActiveSequence decide */ }
                await ctx.project.setActiveSequence(seq);
            }
            await sleep(100);
        }
        return false;
    }

    // Todo clipe do item está na timeline, no lugar e com o tamanho certos? kinds: o deslocamento de
    // faixa de cada tipo; null (faixas não lidas) = em qualquer faixa.
    function pastedAsSaved(info, now, shift, kinds, tol) {
        return info.every(function (x) {
            var off = kinds && kinds.filter(function (k) { return k.kind === x.kind; })[0].offset;
            return now.some(function (y) {
                return y.kind === x.kind && (!kinds || y.track === x.track + off) &&
                    Math.abs(y.startTicks - x.startTicks - shift) <= tol && Math.abs(y.endTicks - x.endTicks - shift) <= tol;
            });
        });
    }

    // Retrato da timeline (clipes e playhead): muda quando alguma coisa é colada.
    async function timelineStamp(ctx) {
        var all = await describeAll(ctx.sequence);
        return (await ctx.sequence.getPlayerPosition()).ticksNumber + "|" +
            all.map(function (x) { return [x.kind, x.track, x.startTicks, x.endTicks].join(","); }).join(";");
    }

    async function describeAll(seq) {
        var items = await allClipItems(seq);
        var out = [];
        for (var i = 0; i < items.length; i++) out.push(await describeItem(items[i]));
        return out;
    }

    function selectItems(ctx, list) {
        var a = ppro();
        if (!list.length || typeof ctx.sequence.setSelection !== "function") return false;
        var ok = false;
        try {
            ctx.project.lockedAccess(function () {
                a.TrackItemSelection.createEmptySelection(function (selection) {
                    list.forEach(function (it) { selection.addItem(it, true); });
                    ok = ctx.sequence.setSelection(selection) !== false;
                });
            });
        } catch (e) { ok = false; }
        return ok;
    }

    // ---------- pasta "Helmet Select" no painel Projeto ----------
    // FolderItem (referência oficial): getItems, createBinAction(nome, makeUnique),
    // createMoveItemAction(item, novaPasta). Criar e mover são ações (cada uma vira um passo do
    // Ctrl+Z). Se algo falhar, o item entra do mesmo jeito; só a arrumação fica de fora.
    var BIN_NAME = "Helmet Select";

    async function findBin(root) {
        var a = ppro();
        var kids = (await root.getItems()) || [];
        for (var i = 0; i < kids.length; i++) {
            if (String(kids[i].name || "") !== BIN_NAME) continue;
            var f = null;
            try { f = a.FolderItem.cast(kids[i]); } catch (e) { f = null; }
            if (!f) continue;
            try { await f.getItems(); return f; } catch (e) { /* tem o nome, mas não é pasta */ }
        }
        return null;
    }

    async function moveToBin(project, seq, log) {
        try {
            var root = await project.getRootItem();
            var bin = await findBin(root);
            if (!bin) {
                runTransaction(project, "Helmet Select: criar pasta", function (add) { add(root.createBinAction(BIN_NAME, false)); });
                for (var t = 0; t < 10 && !bin; t++) { bin = await findBin(root); if (!bin) await sleep(100); }
                if (!bin) { log("AVISO: não achei a pasta \"" + BIN_NAME + "\" depois de criar"); return false; }
                log("pasta \"" + BIN_NAME + "\" criada no painel Projeto");
            }
            var pi = await seq.getProjectItem();
            if (!pi) { log("AVISO: a sequência do item não tem item de projeto"); return false; }
            runTransaction(project, "Helmet Select: guardar " + seq.name, function (add) { add(root.createMoveItemAction(pi, bin)); });
            log("sequência guardada na pasta \"" + BIN_NAME + "\"");
            return true;
        } catch (e) {
            log("AVISO: não guardei a sequência na pasta \"" + BIN_NAME + "\" (" + e.message + ")");
            return false;
        }
    }

    // ---------- nomes das faixas ----------
    async function trackNames(seq) {
        var out = { video: [], audio: [] };
        var nv = await seq.getVideoTrackCount();
        for (var v = 0; v < nv; v++) out.video.push(String((await val((await seq.getVideoTrack(v)).name)) || ""));
        var na = await seq.getAudioTrackCount();
        for (var k = 0; k < na; k++) out.audio.push(String((await val((await seq.getAudioTrack(k)).name)) || ""));
        return out;
    }

    async function activeTrackNames() {
        var a = ppro();
        var project = await a.Project.getActiveProject();
        if (!project) throw new Error("Nenhum projeto aberto.");
        var sequence = await project.getActiveSequence();
        if (!sequence) throw new Error("Abra uma sequência na timeline.");
        return await trackNames(sequence);
    }

    // ---------- mídia de um projeto ----------
    // Todos os clipes de mídia (arquivos) do projeto, em todas as pastas. Sequências e coisas
    // sem arquivo (camada de ajuste, cor, gráficos) ficam de fora.
    async function mediaClips(project, log) {
        var a = ppro();
        var out = [];
        async function walk(folderItem, depth) {
            var kids = (await folderItem.getItems()) || [];
            for (var i = 0; i < kids.length; i++) {
                var pi = kids[i];
                var clip = null, path = "", isSeq = false;
                try { clip = a.ClipProjectItem.cast(pi); } catch (e) { clip = null; }
                if (clip) {
                    try { isSeq = !!(await clip.isSequence()); } catch (e) { isSeq = false; }
                    try { path = String((await clip.getMediaFilePath()) || ""); } catch (e) { path = ""; }
                }
                // só caminhos de arquivo de verdade (C:\… ou \\servidor\…): gráficos e textos
                // devolvem um número no lugar do caminho (por exemplo "1112293707")
                if (clip && path && !isSeq && !L.isFilePath(path)) { log && log("ignorado (não é arquivo): " + (pi.name || path)); continue; }
                if (clip && path && !isSeq) { out.push({ clip: clip, path: path, name: String(pi.name || "") }); continue; }
                if (isSeq || depth > 20) continue;
                var folder = null;
                try { folder = a.FolderItem.cast(pi); } catch (e) { folder = null; }
                if (folder) { try { await walk(folder, depth + 1); } catch (e) { /* não era pasta */ } }
            }
        }
        await walk(await project.getRootItem(), 0);
        if (log) log("mídias no projeto do item: " + out.length);
        return out;
    }

    async function relink(entry, newPath, log) {
        try {
            if (typeof entry.clip.canChangeMediaPath === "function" && !(await entry.clip.canChangeMediaPath())) {
                log("AVISO: o Premiere não deixa trocar o arquivo de " + entry.name);
                return false;
            }
            var ok = await entry.clip.changeMediaFilePath(newPath, true);
            if (ok === false) log("AVISO: o Premiere recusou trocar o arquivo de " + entry.name);
            return ok !== false;
        } catch (e) { log("AVISO: não troquei o arquivo de " + entry.name + " (" + e.message + ")"); return false; }
    }

    // Copia cada arquivo de mídia para mediaFolder e aponta o projeto para a cópia.
    // Devolve { files, copied, relinked, missing }.
    async function copyMediaIntoProject(project, mediaFolder, log) {
        var F = HSFiles;
        var list = await mediaClips(project, log);
        var map = {}, used = {};
        var r = { files: 0, copied: 0, relinked: 0, missing: [] };
        for (var i = 0; i < list.length; i++) {
            var m = list[i];
            var key = m.path.toLowerCase();
            if (!(key in map)) {
                if (L.isInside(m.path, mediaFolder.nativePath)) { map[key] = m.path; }
                else {
                    var src = await F.entryAt(m.path);
                    if (!src || src.isFolder) { map[key] = null; r.missing.push(m.path); log("AVISO: arquivo não encontrado (fica como está): " + m.path); }
                    else {
                        var slot = L.mediaSlot(used, src.name);
                        var target = slot ? await F.sub(mediaFolder, slot) : mediaFolder;
                        log("copiando " + src.name + "…");
                        map[key] = await F.copyFile(src, target);
                        r.copied++;
                    }
                }
                if (map[key]) r.files++;
            }
            if (map[key] && !L.samePath(map[key], m.path) && await relink(m, map[key], log)) r.relinked++;
        }
        log("mídia copiada: " + r.copied + " arquivo(s), " + r.relinked + " ligação(ões) trocada(s)" + (r.missing.length ? ", " + r.missing.length + " faltando" : ""));
        return r;
    }

    // Aponta o projeto para os arquivos que estão em mediaFolder (depois que a biblioteca mudou
    // de lugar). Usa o pedaço do caminho depois de "_midia\" para achar o arquivo.
    async function relinkProject(project, mediaFolder, log) {
        var F = HSFiles;
        var list = await mediaClips(project, log);
        var r = { relinked: 0, missing: [] };
        var known = {};
        for (var i = 0; i < list.length; i++) {
            var m = list[i];
            var want = F.join(mediaFolder, L.mediaRelative(m.path));
            if (L.samePath(want, m.path)) continue;
            var k = want.toLowerCase();
            if (!(k in known)) known[k] = !!(await F.entryAt(want));
            if (!known[k]) { r.missing.push(want); log("AVISO: não achei " + want); continue; }
            if (await relink(m, want, log)) r.relinked++;
        }
        log("religados: " + r.relinked + (r.missing.length ? ", faltando: " + r.missing.length : ""));
        return r;
    }

    // Abre o .prproj de um item, roda fn(projeto), salva e fecha.
    async function withItemProject(path, fn, log) {
        var a = ppro();
        var opts;
        try { if (a.OpenProjectOptions) opts = new a.OpenProjectOptions(); } catch (e) { opts = undefined; }
        log("abrindo " + path);
        var proj = opts ? await a.Project.open(path, opts) : await a.Project.open(path);
        if (!proj) throw new Error("O Premiere não abriu o arquivo do item.");
        try {
            var result = await fn(proj);
            await proj.save();
            return result;
        } finally {
            var close = new a.CloseProjectOptions();
            try { close = close.setPromptIfDirty(false) || close; } catch (e) { /* ignora */ }
            try { await proj.close(close); } catch (e) { log("AVISO: não fechei " + path + " (" + e.message + ")"); }
        }
    }

    function copyItemMedia(path, mediaFolder, log) {
        return withItemProject(path, function (proj) { return copyMediaIntoProject(proj, mediaFolder, log); }, log);
    }
    function relinkItemMedia(path, mediaFolder, log) {
        return withItemProject(path, function (proj) { return relinkProject(proj, mediaFolder, log); }, log);
    }

    function hostVersion() {
        try { return String(require("uxp").host.version || ""); } catch (e) { return ""; }
    }

    return {
        START_MARKER: START_MARKER,
        getContext: getContext,
        saveSelection: saveSelection,
        insertItem: insertItem,
        activeTrackNames: activeTrackNames,
        copyItemMedia: copyItemMedia,
        relinkItemMedia: relinkItemMedia,
        readItemTransitions: readItemTransitions,
        pasteWhole: pasteWhole,
        hostVersion: hostVersion,
        // usados por premiere/effects.js
        _util: {
            ppro: ppro, val: val, ticks: ticks, runTransaction: runTransaction,
            prepareTemplate: prepareTemplate, allClipItems: allClipItems,
            describeItem: describeItem, getSelectedItems: getSelectedItems
        }
    };
})();
