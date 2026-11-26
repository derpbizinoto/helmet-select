// premiere/effects.js — Helmet Select ("Só efeitos", experimental)
// Em vez de duplicar os clipes do item, copia os efeitos, valores e keyframes dos clipes do item
// para os clipes selecionados na timeline:
//   - efeitos de vídeo pelo matchName (VideoFilterFactory.createComponent);
//   - efeitos de áudio só pelo nome que aparece na tela (AudioFilterFactory.createComponentByDisplayName),
//     que muda com o idioma do Premiere;
//   - curvas do Lumetri, LUTs e outros valores "em bloco" não são lidos pela API (ficam de fora);
//   - a API não copia a curva dos keyframes (Bézier, Atenuar): sai linear. Por isso a animação é
//     "assada": o valor é lido a cada quadro (ComponentParam.getValueAtTime) e vira keyframes
//     lineares; os que ficam sobre a reta dos vizinhos são descartados (core/recipe.js).
// APIs (referência oficial, 25.6): getComponentChain, getComponentCount, getComponentAtIndex,
// createAppendComponentAction / createInsertComponentAction, Component.getMatchName /
// getDisplayName / getParamCount / getParam, ComponentParam (isTimeVarying,
// getKeyframeListAsTickTimes, getKeyframePtr, getStartValue, createKeyframe,
// createAddKeyframeAction, createSetValueAction, createSetTimeVaryingAction,
// createSetInterpolationAtKeyframeAction), Keyframe.getTemporalInterpolationMode.
var HSEffects = (function () {
    "use strict";

    var R = HSRecipe;
    function U() { return HSPremiere._util; }

    // ---------- leitura ----------
    // step = ticks de um quadro (para assar a animação)
    async function readComponents(item, log, step) {
        var chain = await item.getComponentChain();
        var out = [];
        if (!chain) return out;
        var count = chain.getComponentCount();
        for (var i = 0; i < count; i++) {
            var comp = chain.getComponentAtIndex(i);
            var entry = { index: i, matchName: "", displayName: "", params: [] };
            try { entry.matchName = String(await comp.getMatchName()); } catch (e) { log("efeito " + i + ": sem matchName (" + e.message + ")"); }
            try { entry.displayName = String(await comp.getDisplayName()); } catch (e) { /* ignora */ }
            var n = 0;
            try { n = comp.getParamCount(); } catch (e) { log(entry.matchName + ": não li os parâmetros (" + e.message + ")"); }
            for (var j = 0; j < n; j++) entry.params.push(await readParam(comp.getParam(j), j, entry.matchName, log, step));
            out.push(entry);
        }
        return out;
    }

    async function readParam(p, index, owner, log, step) {
        var rec = { index: index, name: "", animated: false, value: null, keys: [], baked: null };
        try { rec.name = String(p.displayName || ""); } catch (e) { /* ignora */ }
        try { rec.animated = !!p.isTimeVarying(); } catch (e) { rec.animated = false; }
        if (rec.animated) {
            var times = [];
            try { times = p.getKeyframeListAsTickTimes() || []; } catch (e) { log(owner + " › " + rec.name + ": não li os keyframes (" + e.message + ")"); }
            for (var k = 0; k < times.length; k++) {
                var key = { ticks: times[k].ticksNumber, value: null, interp: null };
                try {
                    var kf = p.getKeyframePtr(times[k]);
                    key.value = R.encodeValue(kf ? kf.value : null);
                    try { key.interp = await kf.getTemporalInterpolationMode(); } catch (e) { key.interp = null; }
                } catch (e) { log(owner + " › " + rec.name + ": keyframe " + k + " ilegível (" + e.message + ")"); }
                rec.keys.push(key);
            }
            if (step) rec.baked = await bake(p, rec, owner, log, step);
        } else {
            try { rec.value = R.encodeValue(await p.getStartValue()); }
            catch (e) { rec.value = { t: "?", text: "erro: " + e.message }; }
        }
        return rec;
    }

    // Lê o valor a cada quadro entre o primeiro e o último keyframe e guarda só os pontos
    // necessários. Devolve null quando não dá (texto, caixa de marcar, leitura estranha).
    var MAX_SAMPLES = 1500;
    async function bake(p, rec, owner, log, step) {
        var keys = rec.keys.filter(function (k) { return R.canBake(k.value); });
        if (keys.length < 2 || keys.length !== rec.keys.length) return null;
        if (typeof p.getValueAtTime !== "function") { log("getValueAtTime não existe nesta versão: animação não assada"); return null; }
        var ticks = U().ticks;
        var times = R.sampleTimes(keys.map(function (k) { return k.ticks; }), step, MAX_SAMPLES);
        var samples = [];
        for (var i = 0; i < times.length; i++) {
            var v = null;
            try { v = R.encodeValue(await p.getValueAtTime(ticks(times[i]))); } catch (e) { v = null; }
            if (!R.canBake(v) || v.t !== keys[0].value.t) { log(owner + " › " + rec.name + ": leitura " + i + " ilegível, animação não assada"); return null; }
            samples.push({ ticks: times[i], value: v });
        }
        var eps = R.bakeTolerance(samples);
        // conferência: nos próprios keyframes, a leitura tem de dar o valor do keyframe
        // (se não der, o tempo está em outra referência e assar estragaria o movimento)
        var byTime = {};
        samples.forEach(function (s) { byTime[s.ticks] = s.value; });
        var off = keys.filter(function (k) { return !R.closeValue(byTime[k.ticks], k.value, eps * 10); });
        if (off.length) {
            log(owner + " › " + rec.name + ": a leitura não bate com os keyframes (" + off.length + " de " + keys.length + "): animação não assada");
            return null;
        }
        var out = R.simplifyBake(samples, keys.map(function (k) { return k.ticks; }), eps);
        log(owner + " › " + rec.name + ": animação assada em " + out.length + " keyframe(s) (de " + samples.length + " leituras, " + keys.length + " originais)");
        return out;
    }

    // ---------- aplicar ----------
    function apiValue(enc) {
        var a = U().ppro();
        switch (enc.t) {
            case "n": case "b": case "s": return enc.v;
            case "pt": return a.PointF ? new a.PointF(enc.x, enc.y) : [enc.x, enc.y];
            case "color": return a.Color ? new a.Color(enc.r, enc.g, enc.b, enc.a) : enc;
            default: throw new Error("tipo de valor desconhecido");
        }
    }

    // Para cada efeito da origem, o ÍNDICE do efeito de mesmo matchName no destino (o 1º Desfoque
    // com o 1º Desfoque…) ou -1. Índice, não objeto: os objetos da API "expiram" ("script object
    // is no longer valid") depois de uma transação.
    async function matchComponents(chain, srcComps) {
        var dst = [];
        var count = chain.getComponentCount();
        for (var i = 0; i < count; i++) dst.push(String(await chain.getComponentAtIndex(i).getMatchName()));
        var used = {};
        return srcComps.map(function (s) {
            for (var k = 0; k < dst.length; k++) {
                if (!used[k] && dst[k] === s.matchName) { used[k] = true; return k; }
            }
            return -1;
        });
    }

    function isStale(e) { return /no longer valid/i.test(String(e && e.message)); }

    // src: { components, inTicks }, target: descrição do clipe de destino (com inTicks).
    // Devolve { done, failed, added, same, unreadable }.
    async function applyToClip(ctx, src, target, log) {
        var a = U().ppro(), ticks = U().ticks, runTransaction = U().runTransaction;
        var chain = await target.item.getComponentChain();
        if (!chain) throw new Error("O clipe de destino não tem lista de efeitos.");
        var found = await matchComponents(chain, src.components);

        // 1) efeitos que faltam (createComponent é Promise: fica fora da transação)
        var toAdd = [];
        for (var i = 0; i < src.components.length; i++) {
            if (found[i] >= 0) continue;
            var s = src.components[i];
            try {
                var comp = target.kind === "audio"
                    ? await a.AudioFilterFactory.createComponentByDisplayName(s.displayName, target.item)
                    : await a.VideoFilterFactory.createComponent(s.matchName);
                toAdd.push(comp);
                log("vai adicionar: " + (s.displayName || s.matchName));
            } catch (e) { log("não criei o efeito " + (s.displayName || s.matchName) + ": " + e.message); }
        }
        if (toAdd.length) {
            runTransaction(ctx.project, "Helmet Select: adicionar efeitos", function (add) {
                toAdd.forEach(function (c) {
                    var act = null;
                    try { act = chain.createAppendComponentAction(c); } catch (e) { act = null; }
                    if (!act) act = chain.createInsertComponentAction(c, chain.getComponentCount());
                    add(act);
                });
            });
            chain = await target.item.getComponentChain();
            found = await matchComponents(chain, src.components);
        }

        // 2) valores e keyframes (passos guardam índices; o parâmetro é pego na hora)
        var plan = [], interp = [], same = 0, unreadable = 0;
        for (var si = 0; si < src.components.length; si++) {
            var sc = src.components[si];
            var ci = found[si];
            if (ci < 0) { log("pulado (efeito não existe no destino): " + (sc.displayName || sc.matchName)); continue; }
            var dcomp = chain.getComponentAtIndex(ci);
            var n = dcomp.getParamCount();
            for (var pj = 0; pj < sc.params.length; pj++) {
                var sp = sc.params[pj];
                if (sp.index >= n) continue;
                var label = (sc.displayName || sc.matchName) + " › " + sp.name;
                if (sp.keys && sp.keys.length) {
                    var baked = !!(sp.baked && sp.baked.length);
                    var keys = baked ? sp.baked : sp.keys.filter(function (k) { return R.canRebuild(k.value); });
                    if (!keys.length) { unreadable++; log("pulado (keyframes sem valor legível): " + label); continue; }
                    // keyframes contam a partir do In da mídia: mantém a distância até o In
                    var positions = keys.map(function (k) { return R.shiftKeyTicks(k.ticks, src.inTicks, target.inTicks); });
                    plan.push({ label: label + " (animar)", ci: ci, pi: sp.index,
                        build: function (p) { return [p.createSetTimeVaryingAction(true)]; } });
                    keys.forEach(function (k, ki) {
                        var pos = positions[ki];
                        plan.push({ label: label + " (keyframe " + (ki + 1) + ")", ci: ci, pi: sp.index,
                            build: function (p) {
                                var kf = p.createKeyframe(apiValue(k.value));
                                kf.position = ticks(pos);
                                return [p.createAddKeyframeAction(kf)];
                            } });
                        if (!baked && typeof k.interp === "number") {
                            var mode = k.interp;
                            interp.push({ label: label + " (interpolação " + (ki + 1) + ")", ci: ci, pi: sp.index,
                                build: function (p) { return [p.createSetInterpolationAtKeyframeAction(ticks(pos), mode, true)]; } });
                        }
                    });
                } else if (sp.value && R.canRebuild(sp.value)) {
                    var p0 = dcomp.getParam(sp.index);
                    var animated = false, current = null;
                    try { animated = !!p0.isTimeVarying(); } catch (e) { animated = false; }
                    if (!animated) { try { current = R.encodeValue(await p0.getStartValue()); } catch (e) { current = null; } }
                    if (!animated && R.sameValue(current, sp.value)) { same++; continue; }
                    (function (value) {
                        plan.push({ label: label, ci: ci, pi: sp.index,
                            build: function (p) {
                                var acts = [];
                                try { if (p.isTimeVarying()) acts.push(p.createSetTimeVaryingAction(false)); } catch (e) { /* ignora */ }
                                acts.push(p.createSetValueAction(p.createKeyframe(apiValue(value)), true));
                                return acts;
                            } });
                    })(sp.value);
                } else if (sp.value && !R.canRebuild(sp.value)) {
                    unreadable++;
                }
            }
        }

        var done = 0, failed = 0;
        function paramOf(live, st) { return live.getComponentAtIndex(st.ci).getParam(st.pi); }
        // tudo numa transação; o que falhar por objeto "expirado" tenta mais uma vez
        async function runOnce(steps, label, final) {
            var stale = [];
            var live = await target.item.getComponentChain();
            var ok = 0;
            runTransaction(ctx.project, label, function (add) {
                steps.forEach(function (st) {
                    try { st.build(paramOf(live, st)).forEach(add); ok++; }
                    catch (e) {
                        if (!final && isStale(e)) stale.push(st);
                        // parâmetro que só dá para ler (ex.: Studio Reverb › Is Processing): não é erro
                        else if (/não criou a ação/.test(String(e && e.message))) log("ignorado (o Premiere não deixa mudar): " + st.label);
                        else { failed++; log("falhou: " + st.label + " — " + e.message); }
                    }
                });
            });
            done += ok;
            return stale;
        }
        async function runSteps(steps, label) {
            if (!steps.length) return;
            var again = await runOnce(steps, label, false);
            if (again.length) {
                log(again.length + " ajuste(s) com objeto expirado: tentando de novo…");
                await runOnce(again, label, true);
            }
        }
        await runSteps(plan, "Helmet Select: aplicar efeitos");
        // interpolação numa transação separada, como no exemplo oficial da Adobe
        await runSteps(interp, "Helmet Select: interpolação");
        return { done: done, failed: failed, added: toAdd.length, same: same, unreadable: unreadable };
    }

    // Copia os efeitos dos clipes do item para os clipes selecionados.
    // Devolve { targets, applied, skipped, done, failed, added, unreadable, imported, binned }.
    async function applyItemEffects(ctx, item, path, log) {
        var u = U();
        var targets = await u.getSelectedItems(ctx, true);
        if (!targets.length) throw new Error("Selecione na timeline os clipes que vão receber os efeitos.");
        var tpl = await u.prepareTemplate(ctx, item, path, log);
        var srcItems = await u.allClipItems(tpl.seq);
        if (!srcItems.length) throw new Error("A sequência do item está vazia.");
        var sources = [];
        for (var i = 0; i < srcItems.length; i++) {
            var d = await u.describeItem(srcItems[i], true);
            d.components = await readComponents(d.item, log, ctx.ticksPerFrame);
            sources.push(d);
        }
        sources.sort(function (x, y) { return x.startTicks - y.startTicks || x.track - y.track; });
        log("origem: " + sources.length + " clipe(s) do item; destino: " + targets.length + " clipe(s) selecionado(s)");

        var pairs = R.pairSources(sources, targets);
        var r = { targets: targets.length, applied: 0, skipped: 0, done: 0, failed: 0, added: 0, unreadable: 0, imported: tpl.imported, binned: tpl.binned };
        for (var t = 0; t < targets.length; t++) {
            var src = pairs[t];
            if (!src) { r.skipped++; log("sem origem do mesmo tipo para " + targets[t].name + " (" + targets[t].kind + ")"); continue; }
            log("efeitos de " + src.name + " → " + targets[t].name);
            try {
                var one = await applyToClip(ctx, src, targets[t], log);
                r.applied++;
                r.done += one.done; r.failed += one.failed; r.added += one.added; r.unreadable += one.unreadable;
            } catch (e) { r.failed++; log("AVISO: " + targets[t].name + ": " + e.message); }
        }
        return r;
    }

    return { applyItemEffects: applyItemEffects };
})();
