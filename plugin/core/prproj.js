// core/prproj.js — Helmet Select
// Lê as transições de vídeo de um .prproj de item. A API do Premiere não informa quais são nem
// onde estão (getTrackItems(TRANSITION) devolve null), mas o arquivo tem tudo. Só lógica: recebe
// os bytes do arquivo, não grava nada e roda também no Node.
//
// O .prproj é um XML, normalmente em gzip (1F 8B). O caminho seguido é:
//   Sequence > TrackGroups/TrackGroup/Second (ObjectRef) > VideoTrackGroup >
//   TrackGroup/Tracks/Track (ObjectURef) > VideoClipTrack >
//   ClipTrack/TransitionItems/TrackItems/TrackItem (ObjectRef) > VideoTransitionTrackItem
// Só a sequência do item é percorrida, então transições de sequências aninhadas ficam de fora.
//   Start      começo da transição em ticks (não aparece no arquivo quando vale 0)
//   Alignment  quantos ticks da transição ficam ANTES do corte: corte = Start + Alignment
//
// O UXP pode não ter DecompressionStream, TextDecoder nem DOMParser: o gzip é aberto pelo
// vendor/fflate.js e o XML é lido aqui.
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory(require("./library.js"), require("../vendor/fflate.js"));
    else root.HSPrproj = factory(root.HSLibrary, root.fflate);
})(typeof window !== "undefined" ? window : this, function (L, fflate) {
    "use strict";

    var MAX_BYTES = 64 * 1024 * 1024;   // tamanho máximo do XML aberto

    // ---------- valores padrão das transições ----------
    // Só entra aqui o que foi confirmado em arquivos reais. Transição fora da tabela é "unknown".
    //
    // Para acrescentar uma transição:
    //   1. Aplique a transição num corte, SEM mexer em nada nos controles dela, e salve a seleção
    //      como item.
    //   2. Use o item em Automático ou Clipe a clipe. O Log mostra uma linha "valores de <matchName>:".
    //   3. Copie os pares id: "valor" para cá. Vão em controls os controles que a pessoa vê e muda em
    //      Controles de efeito; em others, o resto (grupos, campos internos, curvas "Arb").
    //      A chave é o ParameterID: o nome muda com o idioma, e o ObjectID muda em cada arquivo.
    //   4. Em versionId vai o ParameterID do campo "_ Applied Version" (a versão que aplicou a
    //      transição) e em versions os valores vistos. Com outra versão, um valor diferente não
    //      prova nada (o padrão pode ter mudado) e vira "unknown".
    //   5. Personalize a mesma transição, salve outro item e confira que ele dá "yes".
    //
    // Diferença em controls = personalizada. Diferença em others, ou parâmetro a mais ou a menos
    // = "unknown". Duração, posição e alinhamento não entram na comparação.
    var STANDARD = {
        // "Cross Dissolve" (Impact), item teste-padrao, Premiere 26.5.2
        "AE.AE_Impact_Dissolve": {
            versionId: "24",
            versions: ["260501."],
            controls: {
                "2": "0.", "3": "100.",                              // Start, End
                "22": "0.", "16": "34.", "17": "34.",                // Seed, Ease In, Ease Out
                "5": "0", "34": "0",                                 // Type
                "31": "0.", "32": "0.5:0.5", "33": "false"           // Focus Amount, Position, Invert
            },
            others: {
                "8100": "false", "8120": "false", "8121": "false", "19": "false", "20": "false",
                "8040": "false", "8020": "false", "8021": "false", "8022": "",
                "8280": "0", "8281": "false", "8141": "false", "8300": "0.", "8301": "0.",
                "9000": "4294967293", "9020": "false", "9040": "-1.", "9041": "-1.", "9042": "-1."
            }
        },
        // "Roll" (Impact), item com os controles como vieram, Premiere 26.5.2
        "AE.AE_Impact_Roll": {
            versionId: "34",
            versions: ["260501."],
            controls: {
                "2": "0.", "3": "100.", "19": "0.", "22": "2",                       // Start, End, Seed, Type
                "23": "6.", "24": "0.", "25": "12.", "26": "3.",                     // Bounces, Initial Velocity, Elasticity, Frequency
                "27": "20.", "28": "80.", "29": "false", "7124": "0.",               // Amplitude, Decay, Prevent Undershoot, Anticipate
                "30": "32.", "31": "100.", "7022": "0.", "7023": "0.",               // Ease In, Ease Out, Anticipate, Overshoot
                "5": "1", "7": "2.", "8": "0", "42": "0.",                           // Direction, Rolls, Ease, Zoom
                "41": "0.", "38": "0.", "39": "0.", "6": "30.",                      // Stretch, Skew, Skew Curve, Blur Amount
                "46": "0.", "37": "0."                                               // Rolling Shutter, Chromatic Aberration
            },
            others: {
                "8100": "false", "8120": "false", "8121": "false", "16": "false", "8040": "false",
                "8020": "false", "8022": "", "8021": "false", "17": "false", "8280": "0",
                "8281": "false", "8141": "false", "8300": "0.", "8301": "0.", "9000": "4294967293",
                "9020": "false", "9040": "-1.", "9041": "-1.", "9042": "-1."
            }
        },
        // "Glitch" (Impact), item com os controles como vieram, Premiere 26.5.2
        "AE.AE_Impact_Glitch": {
            versionId: "39",
            versions: ["260501."],
            controls: {
                "2": "0.", "3": "100.", "37": "0.", "5": "1.",                       // Start, End, Seed, Pattern
                "19": "2.", "9": "55.", "11": "65.", "47": "400.",                   // Strobe, Resolution, Crunch, Aspect Ratio
                "6": "0.5", "7": "0.", "8": "0:0", "53": "10.",                      // Horizontal Distortion, Vertical Distortion, Shake Offset, Scale
                "60": "50.", "49": "28.", "12": "25.", "16": "18374740359583416832", // Vertical Lines, Artifacts, Blur Amount, Color
                "14": "50.", "48": "50.", "10": "32.", "13": "40.",                  // Colorize, Color Variation, Chromatic Aberration, Contrast
                "43": "25.", "52": "18.", "50": "15.", "51": "22.",                  // Desaturation, Dark Bars, Bit Flip, Noise
                "20": "65.", "54": "100."                                            // Dissolve Time, Master
            },
            others: {
                "8100": "false", "8120": "false", "8121": "false", "28": "false", "8040": "false",
                "32": "false", "57": "false", "33": "false", "34": "false", "59": "false",
                "35": "false", "29": "false", "8280": "0", "8281": "false", "8141": "false",
                "8300": "0.", "8301": "0.", "9000": "4294967293", "9020": "false", "9040": "-1.",
                "9041": "-1.", "9042": "-1."
            }
        },
        // "VHS Damage" (Impact), item com os controles como vieram, Premiere 26.5.2
        "AE.AE_Impact_VHS_Damage": {
            versionId: "26",
            versions: ["260501."],
            controls: {
                "2": "0.", "3": "100.", "24": "0.", "5": "50.",                      // Start, End, Seed, Pattern
                "7": "50.", "8": "65.", "9": "40.", "10": "0.",                      // Detune, Ramp Height, Ramp Length, Pixel Distortion
                "6": "100.", "13": "50.", "11": "20.", "12": "20."                   // Grain Thickness, Vertical Jump, Channel Noise, Desaturation
            },
            others: {
                "8100": "false", "8120": "false", "8121": "false", "21": "false", "8040": "false",
                "22": "false", "8280": "0", "8281": "false", "8141": "false", "8300": "0.",
                "8301": "0.", "9000": "4294967293", "9020": "false", "9040": "-1.", "9041": "-1.",
                "9042": "-1."
            }
        }
    };

    function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

    // ---------- bytes -> texto ----------
    var crcTable = null;
    function crc32(bytes) {
        if (!crcTable) {
            crcTable = [];
            for (var n = 0; n < 256; n++) {
                var c = n;
                for (var k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1;
                crcTable.push(c >>> 0);
            }
        }
        var crc = 0xFFFFFFFF;
        for (var i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }
    function uint32(b, at) { return (b[at] | b[at + 1] << 8 | b[at + 2] << 16 | b[at + 3] << 24) >>> 0; }

    function toText(data, maxBytes) {
        var max = maxBytes || MAX_BYTES;
        var bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
        if (!bytes.length) throw new Error("O arquivo do item está vazio.");
        if (bytes[0] === 0x1F && bytes[1] === 0x8B) {
            if (bytes.length < 18) throw new Error("O arquivo do item está corrompido.");
            // o fim do gzip traz o tamanho aberto, e o fflate não escreve além dele
            var size = uint32(bytes, bytes.length - 4), crc = uint32(bytes, bytes.length - 8);
            if (size > max) throw new Error("O arquivo do item é grande demais para ler as transições.");
            var out = null;
            try { out = fflate.gunzipSync(bytes); } catch (e) { out = null; }
            if (!out || out.length !== size || crc32(out) !== crc) throw new Error("O arquivo do item está corrompido.");
            bytes = out;
        }
        if (bytes.length > max) throw new Error("O arquivo do item é grande demais para ler as transições.");
        return fflate.strFromU8(bytes).replace(/^\uFEFF/, "");
    }

    // ---------- XML ----------
    function malformed() { return new Error("O arquivo do item não é um projeto do Premiere válido."); }

    function unescapeXml(s) {
        if (s.indexOf("&") < 0) return s;
        return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, function (m, e) {
            if (e.charAt(0) !== "#") return { lt: "<", gt: ">", amp: "&", quot: "\"", apos: "'" }[e];
            var n = e.charAt(1) === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            if (!(n <= 0x10FFFF)) return m;
            if (n < 0x10000) return String.fromCharCode(n);
            n -= 0x10000;
            return String.fromCharCode(0xD800 + (n >> 10), 0xDC00 + (n & 1023));
        });
    }

    // Percorre xml[from, to) e confere se as etiquetas fecham na ordem certa.
    // h: { open(nome, texto dos atributos, posição), close(nome, posição depois de fechar), text(texto) }
    function scan(xml, from, to, h) {
        var stack = [], i = from;
        function skipTo(mark, start) {
            var at = xml.indexOf(mark, start);
            if (at < 0 || at + mark.length > to) throw malformed();
            return at + mark.length;
        }
        while (i < to) {
            var lt = xml.indexOf("<", i);
            if (lt < 0 || lt >= to) lt = to;
            if (lt > i) {
                var chunk = xml.slice(i, lt);
                if (!stack.length && /\S/.test(chunk)) throw malformed();
                if (h.text) h.text(unescapeXml(chunk));
            }
            if (lt === to) break;
            if (xml.charAt(lt + 1) === "?") { i = skipTo("?>", lt); continue; }
            if (xml.substr(lt, 4) === "<!--") { i = skipTo("-->", lt + 4); continue; }
            if (xml.substr(lt, 9) === "<![CDATA[") {
                i = skipTo("]]>", lt);
                if (h.text) h.text(xml.slice(lt + 9, i - 3));
                continue;
            }
            if (xml.charAt(lt + 1) === "!") { i = skipTo(">", lt); continue; }
            // fim da etiqueta: um ">" dentro de aspas não conta
            var j = lt + 1, ch;
            for (; j < to; j++) {
                ch = xml.charAt(j);
                if (ch === ">") break;
                if (ch === "<") throw malformed();
                if (ch === "\"" || ch === "'") { j = xml.indexOf(ch, j + 1); if (j < 0) throw malformed(); }
            }
            if (j >= to) throw malformed();
            var body = xml.slice(lt + 1, j);
            i = j + 1;
            if (body.charAt(0) === "/") {
                var closing = body.slice(1).trim();
                if (stack.pop() !== closing) throw malformed();
                h.close(closing, i, stack.length);
                continue;
            }
            var empty = body.charAt(body.length - 1) === "/";
            if (empty) body = body.slice(0, -1);
            var cut = body.search(/\s/);
            var name = cut < 0 ? body : body.slice(0, cut);
            if (!name) throw malformed();
            h.open(name, cut < 0 ? "" : body.slice(cut), lt, stack.length);
            if (empty) h.close(name, i, stack.length);
            else stack.push(name);
        }
        if (stack.length) throw malformed();
    }

    function readAttrs(text) {
        var out = {}, re = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, m;
        while ((m = re.exec(text))) out[m[1]] = unescapeXml(m[2] !== undefined ? m[2] : m[3]);
        return out;
    }

    // Pedaço do XML -> { name, attrs, kids, text }
    function readNode(xml, from, to) {
        var top = { name: "", attrs: {}, kids: [], text: "" }, path = [top];
        scan(xml, from, to, {
            open: function (name, attrs) {
                var n = { name: name, attrs: readAttrs(attrs), kids: [], text: "" };
                path[path.length - 1].kids.push(n);
                path.push(n);
            },
            close: function () { path.pop(); },
            text: function (t) { path[path.length - 1].text += t; }
        });
        return top.kids[0];
    }

    // Os objetos do projeto ficam logo abaixo de PremiereData, cada um com ObjectID (número) ou
    // ObjectUID (guid). Guarda só onde cada um está; o conteúdo é lido quando alguém pede.
    function openProject(xml) {
        var places = {}, sequences = [], cur = null, roots = 0;
        scan(xml, 0, xml.length, {
            open: function (name, attrs, at, depth) {
                if (depth === 0) { roots++; if (name !== "PremiereData" || roots > 1) throw malformed(); }
                if (depth !== 1) return;
                var a = readAttrs(attrs);
                var key = a.ObjectID ? "id:" + a.ObjectID : a.ObjectUID ? "uid:" + a.ObjectUID : "";
                cur = key ? { key: key, name: name, from: at } : null;
            },
            close: function (name, end, depth) {
                if (depth !== 1 || !cur) return;
                places[cur.key] = { from: cur.from, to: end };
                if (cur.name === "Sequence") sequences.push(cur.key);
                cur = null;
            }
        });
        if (!roots) throw malformed();
        var cache = {};
        function get(key) {
            if (!has(places, key)) return null;
            if (!cache[key]) cache[key] = readNode(xml, places[key].from, places[key].to);
            return cache[key];
        }
        return {
            sequences: sequences.map(get),
            follow: function (n) {   // objeto apontado por ObjectRef ou ObjectURef
                if (!n) return null;
                return n.attrs.ObjectRef ? get("id:" + n.attrs.ObjectRef) : n.attrs.ObjectURef ? get("uid:" + n.attrs.ObjectURef) : null;
            }
        };
    }

    function kids(n, name) { return n ? n.kids.filter(function (k) { return k.name === name; }) : []; }
    function dig(n, path) {
        path.split("/").forEach(function (p) { n = kids(n, p)[0] || null; });
        return n;
    }
    function textOf(n, path) { var k = dig(n, path); return k ? k.text.trim() : ""; }
    function numberOf(n, path) {
        var t = textOf(n, path);
        if (!t) return 0;
        var v = Number(t);
        if (!isFinite(v)) throw malformed();
        return v;
    }

    // ---------- personalização ----------
    function sameText(a, b) {
        if (a === b) return true;
        var x = String(a).split(":"), y = String(b).split(":");   // pontos vêm como "x:y"
        return x.length === y.length && x.every(function (p, i) {
            if (p === y[i]) return true;
            if (!p || !y[i]) return false;
            var m = Number(p), n = Number(y[i]);
            // cores passam de 2^53: aí só vale o texto igual
            return isFinite(m) && isFinite(n) && Math.abs(m) < 9007199254740992 && Math.abs(m - n) <= 1e-6 * Math.max(1, Math.abs(m));
        });
    }

    // Parâmetros de um componente: { id: { value, animated } }
    function readParams(project, component) {
        var out = {};
        kids(dig(component, "Component/Params"), "Param").forEach(function (ref) {
            var p = project.follow(ref);
            if (!p) return;
            var start = textOf(p, "StartKeyframe").split(",");   // "tempo,valor,…"
            out[textOf(p, "ParameterID")] = {
                value: dig(p, "StartKeyframe") ? String(start[1]) : textOf(p, "StartKeyframeValue"),
                animated: textOf(p, "IsTimeVarying") === "true" || !!textOf(p, "Keyframes")
            };
        });
        return out;
    }

    // t: { matchName, params, borderWidth, reverse }. Devolve { custom: "no"|"yes"|"unknown", reasons }.
    function classify(t, table) {
        table = table || STANDARD;
        var yes = [], unsure = [];
        if (t.borderWidth > 0) yes.push("BorderWidth = " + t.borderWidth);
        if (t.reverse) yes.push("Reverse = true");
        var ids = Object.keys(t.params);
        ids.forEach(function (id) { if (t.params[id].animated) yes.push("parâmetro " + id + " com keyframes"); });
        var std = has(table, t.matchName) ? table[t.matchName] : null;
        if (!std) unsure.push("transição fora da tabela de valores padrão");
        else {
            var ver = std.versionId ? (t.params[std.versionId] || {}).value : undefined;
            var known = !std.versionId || std.versions.some(function (v) { return sameText(v, ver); });
            ids.forEach(function (id) {
                var got = t.params[id];
                if (got.animated || id === std.versionId) return;
                var control = has(std.controls, id);
                if (!control && !has(std.others, id)) { unsure.push("parâmetro " + id + " não está na tabela"); return; }
                var want = control ? std.controls[id] : std.others[id];
                if (sameText(got.value, want)) return;
                var what = "parâmetro " + id + ": " + (got.value || "?") + " (padrão " + (want || "vazio") + ")";
                if (control && known) yes.push(what);
                else unsure.push(what + (control ? ", aplicado por outra versão (" + ver + ")" : ""));
            });
            Object.keys(std.controls).concat(Object.keys(std.others)).forEach(function (id) {
                if (!has(t.params, id)) unsure.push("falta o parâmetro " + id);
            });
        }
        if (yes.length) return { custom: "yes", reasons: yes };
        return unsure.length ? { custom: "unknown", reasons: unsure } : { custom: "no", reasons: [] };
    }

    // ---------- leitura ----------
    function readTransition(project, node, track, table) {
        var tt = dig(node, "TransitionTrackItem");
        var start = numberOf(tt, "TrackItem/Start"), end = numberOf(tt, "TrackItem/End");
        if (!(end > start)) throw malformed();
        var before = numberOf(tt, "Alignment");
        var comp = project.follow(kids(node, "VideoFilterComponent")[0]);
        function legacy(name) { return textOf(node, name) || textOf(tt, name); }
        var params = readParams(project, comp);
        var matchName = textOf(tt, "MatchName") || textOf(comp, "MatchName");
        var c = classify({ matchName: matchName, params: params, borderWidth: Number(legacy("BorderWidth")) || 0, reverse: legacy("Reverse") === "true" }, table);
        return {
            track: track, startTicks: start, endTicks: end, cutTicks: start + before,
            durationTicks: end - start, alignRatio: Math.min(1, Math.max(0, before / (end - start))),
            matchName: matchName, displayName: textOf(tt, "DisplayName"),
            hasIncoming: textOf(tt, "HasIncomingClip") === "true", hasOutgoing: textOf(tt, "HasOutgoingClip") === "true",
            custom: c.custom, reasons: c.reasons,
            // no formato da tabela STANDARD, para o Log
            values: Object.keys(params).map(function (id) { return "\"" + id + "\": \"" + params[id].value + "\""; }).join(", ")
        };
    }

    // item: { id, sequenceId } da biblioteca. opts (testes): { maxBytes, table }.
    // Devolve { transitions, clips: [{ track, start, end }] (só vídeo), audio (quantas transições
    // de áudio a sequência tem) }.
    function read(data, item, opts) {
        opts = opts || {};
        var project = openProject(toText(data, opts.maxBytes));
        var tagged = project.sequences.filter(function (s) { return L.hasTag(textOf(s, "Name"), item); });
        // nos arquivos gravados pelo painel, o sequenceId é o ObjectUID da sequência
        var byId = (tagged.length ? tagged : project.sequences).filter(function (s) { return !!item.sequenceId && s.attrs.ObjectUID === item.sequenceId; })[0];
        var seq = byId || tagged[0];
        if (!seq) throw new Error("A sequência do item não está no arquivo dele.");
        var out = { transitions: [], clips: [], audio: 0 };
        kids(dig(seq, "TrackGroups"), "TrackGroup").forEach(function (g) {
            var group = project.follow(dig(g, "Second"));
            if (!group || (group.name !== "VideoTrackGroup" && group.name !== "AudioTrackGroup")) return;
            kids(dig(group, "TrackGroup/Tracks"), "Track").forEach(function (ref, i) {
                var track = project.follow(ref);
                if (!track) return;
                var index = has(ref.attrs, "Index") ? Number(ref.attrs.Index) : i;
                var trans = kids(dig(track, "ClipTrack/TransitionItems/TrackItems"), "TrackItem");
                if (group.name === "AudioTrackGroup") { out.audio += trans.length; return; }
                trans.forEach(function (r) {
                    var node = project.follow(r);
                    if (!node) throw malformed();
                    if (node.name === "VideoTransitionTrackItem") out.transitions.push(readTransition(project, node, index, opts.table));
                });
                kids(dig(track, "ClipTrack/ClipItems/TrackItems"), "TrackItem").forEach(function (r) {
                    var ti = dig(project.follow(r), "ClipTrackItem/TrackItem");
                    if (ti) out.clips.push({ track: index, start: numberOf(ti, "Start"), end: numberOf(ti, "End") });
                });
            });
        });
        return out;
    }

    // ---------- faixas selecionadas ----------
    // A API não diz quais faixas estão selecionadas na timeline, mas o projeto salvo diz: cada faixa
    // tem <MZ.TrackTargeted>1</MZ.TrackTargeted>. O projeto da pessoa pode ser enorme: em vez de
    // percorrer tudo, vai direto aos objetos da sequência pelos códigos deles.
    // Devolve { video: [true/false], audio: [true/false] }, uma por faixa.
    var MAX_PROJECT = 400 * 1024 * 1024;
    function readTargets(data, sequenceGuid, opts) {
        var xml = toText(data, (opts && opts.maxBytes) || MAX_PROJECT);
        function object(tag, attr, id) {
            var from = id ? xml.indexOf("<" + tag + " " + attr + "=\"" + id + "\"") : -1;
            var end = from < 0 ? -1 : xml.indexOf("</" + tag + ">", from);
            return end < 0 ? null : readNode(xml, from, end + tag.length + 3);
        }
        var guid = String(sequenceGuid || "").replace(/[{}]/g, "");
        var seq = object("Sequence", "ObjectUID", guid) || object("Sequence", "ObjectUID", guid.toLowerCase());
        if (!seq) throw new Error("A sequência aberta não está no projeto salvo.");
        function targets(kind) {
            var out = [];
            kids(dig(seq, "TrackGroups"), "TrackGroup").forEach(function (g) {
                var ref = dig(g, "Second");
                var group = ref && object(kind + "TrackGroup", "ObjectID", ref.attrs.ObjectRef);
                kids(dig(group, "TrackGroup/Tracks"), "Track").forEach(function (t, i) {
                    var track = object(kind + "ClipTrack", "ObjectUID", t.attrs.ObjectURef);
                    var on = textOf(track, "ClipTrack/Track/Node/Properties/MZ.TrackTargeted");
                    out[has(t.attrs, "Index") ? Number(t.attrs.Index) : i] = on === "1" || on === "true";
                });
            });
            for (var k = 0; k < out.length; k++) out[k] = out[k] === true;
            return out;
        }
        var r = { video: targets("Video"), audio: targets("Audio") };
        if (!r.video.length && !r.audio.length) throw new Error("A sequência aberta não está no projeto salvo.");
        return r;
    }

    // ---------- onde cada transição entra ----------
    // Diferença entre a origem dos tempos da API e a do arquivo. 0 quando as duas contam do mesmo
    // ponto; null quando os clipes não batem (a sequência importada foi mudada depois de salva).
    function timeOffset(fileClips, apiClips, tol) {
        var video = apiClips.filter(function (c) { return c.kind === "video"; });
        if (!fileClips.length || !video.length) return null;
        function first(list) { return Math.min.apply(null, list.map(function (c) { return c.start; })); }
        function fits(d) {
            return fileClips.every(function (f) {
                return video.some(function (c) { return c.track === f.track && Math.abs(c.start - f.start - d) <= tol && Math.abs(c.end - f.end - d) <= tol; });
            });
        }
        if (fits(0)) return 0;
        var d = first(video) - first(fileClips);
        return fits(d) ? d : null;
    }

    // Alinhamento para setTransitionAlignment (0 começa no corte, 0.5 centralizada, 1 termina).
    // A menos de um quadro de um desses três, usa o valor exato: numa duração ímpar o Premiere
    // centraliza com meio quadro de diferença.
    function snapAlign(ratio, duration, tol) {
        var near = roundAlign(ratio);
        return Math.abs(near - ratio) * duration < tol ? near : ratio;
    }
    function roundAlign(ratio) { return ratio < 0.25 ? 0 : ratio > 0.75 ? 1 : 0.5; }

    // Relaciona as transições do arquivo com os clipes colados, por faixa e ponto de corte.
    //   clips:  clipes da sequência do item [{ kind, track, start, end }]
    //   pasted: clipes colados [{ src (índice em clips), place, start, end }]. Clipe que ficou de
    //           fora do ajuste até o corte não está na lista; found: false = não apareceu na timeline.
    // Devolve { jobs: [{ pasted (índice), toStart, single, duration, align, matchName, label }],
    //   lost: [nome] (sem clipe correspondente), shortened, dropped (não cabem por causa do ajuste) }
    function planJobs(transitions, clips, pasted, places, offset, tol) {
        var out = { jobs: [], lost: [], shortened: 0, dropped: 0 };
        var used = {};   // quanto de cada clipe colado as transições do começo ocupam
        function nearest(track, field, at) {
            var best = -1;
            clips.forEach(function (c, i) {
                var d = Math.abs(c[field] - at);
                if (c.kind === "video" && c.track === track && d <= tol && (best < 0 || d < Math.abs(clips[best][field] - at))) best = i;
            });
            return best;
        }
        var spots = [];
        transitions.forEach(function (t) {
            var label = t.displayName || L.transitionLabel(t.matchName);
            var into = nearest(t.track, "start", t.cutTicks + offset), from = nearest(t.track, "end", t.cutTicks + offset);
            if (into < 0 && t.hasIncoming && !t.hasOutgoing) into = nearest(t.track, "start", t.startTicks + offset);
            if (from < 0 && t.hasOutgoing && !t.hasIncoming) from = nearest(t.track, "end", t.endTicks + offset);
            var s = { t: t, label: label, toStart: t.hasIncoming && into >= 0, single: true, clip: -1 };
            if (s.toStart) { s.clip = into; s.single = !(t.hasOutgoing && from >= 0); }
            else if (t.hasOutgoing && from >= 0) s.clip = from;
            if (s.clip < 0) { for (var p = 0; p < places; p++) out.lost.push(label); return; }
            spots.push(s);
        });
        // as do começo primeiro: as do fim ficam com o que sobrar do clipe
        spots.sort(function (a, b) { return (a.toStart ? 0 : 1) - (b.toStart ? 0 : 1); });
        spots.forEach(function (s) {
            var src = clips[s.clip], seen = {};
            pasted.forEach(function (p, i) {
                if (p.src !== s.clip) return;
                seen[p.place] = true;
                if (p.found === false) { out.lost.push(s.label); return; }
                var align = s.single ? null : snapAlign(s.t.alignRatio, s.t.durationTicks, tol);
                var duration = s.t.durationTicks;
                var part = s.single ? 1 : 1 - s.t.alignRatio;   // fração que fica dentro deste clipe
                var length = p.end - p.start;
                if (Math.abs(length - (src.end - src.start)) > tol) {   // o fim do clipe mudou
                    var room = length - (used[i] || 0);
                    if (part * duration > room) {
                        duration = Math.floor(room / part / tol) * tol;
                        if (!(duration >= tol)) { out.dropped++; return; }
                        out.shortened++;
                    }
                }
                if (s.toStart) used[i] = (used[i] || 0) + part * duration;
                out.jobs.push({ pasted: i, toStart: s.toStart, single: s.single, duration: duration, align: align, matchName: s.t.matchName, label: s.label });
            });
            for (var k = 0; k < places; k++) if (!seen[k]) out.dropped++;
        });
        return out;
    }

    return {
        STANDARD: STANDARD,
        toText: toText,
        read: read,
        readTargets: readTargets,
        classify: classify,
        timeOffset: timeOffset,
        snapAlign: snapAlign,
        roundAlign: roundAlign,
        planJobs: planJobs
    };
});
