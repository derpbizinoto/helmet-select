// core/recipe.js — Helmet Select
// As partes do "Só efeitos" (premiere/effects.js) que NÃO conversam com o Premiere: valores de
// parâmetros em JSON e de volta, os pares de clipes (origem -> destino), a posição dos keyframes
// e a animação "assada". Assim dá para testar no Node (tests/).
var HSRecipe = (function () {
    "use strict";

    function isNum(x) { return typeof x === "number" && isFinite(x); }

    // Valor que a API devolve (número, texto, booleano, [x, y], PointF, Color, { value }) ->
    // objeto simples que cabe em JSON. "?" = tipo desconhecido (guardado só como texto).
    function encodeValue(v) {
        if (v === null || v === undefined) return { t: "?", text: String(v) };
        if (typeof v === "number") return { t: "n", v: v };
        if (typeof v === "boolean") return { t: "b", v: v };
        if (typeof v === "string") return { t: "s", v: v };
        if (Array.isArray(v)) {
            if (v.length === 2 && isNum(v[0]) && isNum(v[1])) return { t: "pt", x: v[0], y: v[1] };
            return { t: "?", text: safeText(v) };
        }
        if (typeof v === "object") {
            if (isNum(v.x) && isNum(v.y)) return { t: "pt", x: v.x, y: v.y };
            if (isNum(v.red) && isNum(v.green) && isNum(v.blue)) {
                return { t: "color", r: v.red, g: v.green, b: v.blue, a: isNum(v.alpha) ? v.alpha : 1 };
            }
            if ("value" in v && v.value !== v) return encodeValue(v.value);
        }
        return { t: "?", text: safeText(v) };
    }

    function safeText(v) {
        try { return JSON.stringify(v); } catch (e) { return String(v); }
    }

    // Tem como recriar? ("?" não dá.)
    function canRebuild(enc) { return !!enc && enc.t !== "?"; }

    // Dois valores codificados são iguais? (números com tolerância pequena)
    function sameValue(x, y) {
        if (!x || !y || x.t !== y.t || x.t === "?") return false;
        function near(p, q) { return isNum(p) && isNum(q) && Math.abs(p - q) < 1e-6; }
        switch (x.t) {
            case "n": return near(x.v, y.v);
            case "b": case "s": return x.v === y.v;
            case "pt": return near(x.x, y.x) && near(x.y, y.y);
            case "color": return near(x.r, y.r) && near(x.g, y.g) && near(x.b, y.b) && near(x.a, y.a);
        }
        return false;
    }

    // Qual clipe do item serve de origem para cada destino: mesmo tipo (vídeo/áudio) e mesmo
    // "jeito" (camada de ajuste com camada de ajuste), na ordem; se não houver, só o mesmo tipo.
    function pairSources(sources, targets) {
        var used = {};
        function group(list, fn) { return list.filter(fn); }
        return targets.map(function (t) {
            var key = t.kind + "|" + !!t.adjustment;
            var same = group(sources, function (s) { return s.kind === t.kind && !!s.adjustment === !!t.adjustment; });
            if (!same.length) same = group(sources, function (s) { return s.kind === t.kind; });
            if (!same.length) return null;
            var n = used[key] || 0;
            used[key] = n + 1;
            return same[n % same.length];
        });
    }

    // Posição de um keyframe no clipe de destino. Os tempos de keyframe são contados a partir
    // do In da mídia: mantém a distância até o In.
    function shiftKeyTicks(keyTicks, srcInTicks, dstInTicks) {
        return Math.round(keyTicks - srcInTicks + dstInTicks);
    }

    // ---------- "assar" a animação ----------
    // A API não copia a curva (Bézier, Atenuar): a interpolação sai linear. Então o painel lê o
    // valor a cada quadro (getValueAtTime, o Premiere calcula a curva) e grava keyframes
    // lineares. Para não encher de keyframes, tira os que ficam sobre a reta dos vizinhos.

    // Só números e pontos dá para assar.
    function canBake(enc) { return !!enc && (enc.t === "n" || enc.t === "pt"); }

    function coords(enc) { return enc.t === "pt" ? [enc.x, enc.y] : [enc.v]; }

    // Dois valores perto o bastante (eps em cada coordenada).
    function closeValue(a, b, eps) {
        if (!canBake(a) || !canBake(b) || a.t !== b.t) return false;
        var x = coords(a), y = coords(b);
        for (var i = 0; i < x.length; i++) if (Math.abs(x[i] - y[i]) > eps) return false;
        return true;
    }

    // Tempos para ler: de cada keyframe até o próximo, a cada "step" ticks, com os próprios
    // keyframes incluídos. max limita o total (animação longa demais: passo maior).
    function sampleTimes(keyTicks, step, max) {
        var keys = keyTicks.slice().sort(function (a, b) { return a - b; });
        if (keys.length < 2 || !(step > 0)) return keys;
        var total = keys[keys.length - 1] - keys[0];
        if (max && total / step > max) step = total / max;
        var out = [];
        for (var i = 0; i < keys.length - 1; i++) {
            out.push(keys[i]);
            for (var t = keys[i] + step; t < keys[i + 1] - step / 2; t += step) out.push(Math.round(t));
        }
        out.push(keys[keys.length - 1]);
        return out;
    }

    // Tolerância: 0,1% da variação do parâmetro (no mínimo 0,0001).
    function bakeTolerance(samples) {
        var range = 0;
        if (!samples.length) return 1e-4;
        var n = coords(samples[0].value).length;
        for (var c = 0; c < n; c++) {
            var lo = Infinity, hi = -Infinity;
            samples.forEach(function (s) { var v = coords(s.value)[c]; if (v < lo) lo = v; if (v > hi) hi = v; });
            range = Math.max(range, hi - lo);
        }
        return Math.max(range * 0.001, 1e-4);
    }

    // samples: [{ ticks, value }] em ordem; keep: tempos que nunca saem (os keyframes originais).
    // Devolve só os pontos necessários para a reta entre eles reproduzir o movimento (até eps).
    function simplifyBake(samples, keep, eps) {
        if (samples.length <= 2) return samples.slice();
        var must = {};
        (keep || []).forEach(function (t) { must[t] = true; });
        var mark = samples.map(function (s, i) { return i === 0 || i === samples.length - 1 || !!must[s.ticks]; });
        function err(a, b, i) {
            var A = samples[a], B = samples[b], P = samples[i];
            var f = (P.ticks - A.ticks) / ((B.ticks - A.ticks) || 1);
            var ca = coords(A.value), cb = coords(B.value), cp = coords(P.value), worst = 0;
            for (var c = 0; c < cp.length; c++) worst = Math.max(worst, Math.abs(ca[c] + (cb[c] - ca[c]) * f - cp[c]));
            return worst;
        }
        function rdp(a, b) {
            var idx = -1, worst = eps;
            for (var i = a + 1; i < b; i++) { var e = err(a, b, i); if (e > worst) { worst = e; idx = i; } }
            if (idx < 0) return;
            mark[idx] = true;
            rdp(a, idx); rdp(idx, b);
        }
        // entre cada par de pontos que ficam com certeza (keyframes originais)
        var fixed = [];
        mark.forEach(function (m, i) { if (m) fixed.push(i); });
        for (var k = 0; k < fixed.length - 1; k++) rdp(fixed[k], fixed[k + 1]);
        return samples.filter(function (s, i) { return mark[i]; });
    }

    return {
        encodeValue: encodeValue,
        canRebuild: canRebuild,
        sameValue: sameValue,
        pairSources: pairSources,
        shiftKeyTicks: shiftKeyTicks,
        canBake: canBake,
        closeValue: closeValue,
        sampleTimes: sampleTimes,
        bakeTolerance: bakeTolerance,
        simplifyBake: simplifyBake
    };
})();

if (typeof module !== "undefined" && module.exports) module.exports = HSRecipe;
