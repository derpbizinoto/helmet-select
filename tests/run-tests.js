// tests/run-tests.js — testes automáticos do Helmet Select (fora do Premiere)
// Uso (na pasta helmet-select):  node tests/run-tests.js
// Confere: todos os .js do plugin abrem sem erro de sintaxe, o manifest é JSON válido, os
// ids usados no painel existem no index.html, todas as traduções são usadas, e as contas do
// core/library.js, do core/recipe.js e do core/prproj.js (transições lidas do .prproj).
// Não substitui o teste dentro do Premiere.
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const ROOT = path.join(__dirname, "..", "plugin");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const R = require(path.join(ROOT, "core", "recipe.js"));

let passed = 0, failed = 0;
function test(name, fn) {
    try { fn(); passed++; }
    catch (e) { failed++; console.log("FALHOU: " + name + "\n   " + (e && e.message)); }
}

const L = require(path.join(ROOT, "core", "library.js"));
const VERSION = require(path.join(ROOT, "core", "version.js"));

// i18n.js roda num "window" falso (sem document): só o dicionário interessa aqui.
function loadI18n() {
    const ctx = { window: { localStorage: { getItem: () => null, setItem: () => {} } } };
    vm.createContext(ctx);
    vm.runInContext(read("strings/i18n.js") + "\nthis.HSI18n = HSI18n;", ctx);
    return ctx.HSI18n;
}
const I = loadI18n();

// ---------- sintaxe e estrutura ----------
["core/version.js", "core/recipe.js", "core/library.js", "vendor/fflate.js", "core/prproj.js", "strings/i18n.js", "premiere/files.js", "premiere/ppro.js", "premiere/effects.js", "ui/panel.js"].forEach((f) => {
    test("sintaxe " + f, () => { new vm.Script(read(f), { filename: f }); });
});

test("mesma versão no painel e no programinha; .bat com CRLF", () => {
    const top = path.join(ROOT, "..");
    const proj = fs.readFileSync(path.join(top, "atalhos", "HelmetSelectAtalhos.csproj"), "utf8");
    assert.ok(proj.includes("<Version>" + VERSION + "</Version>"), "programinha com outra versão");
    // copiar-para-premiere.bat é só local (fica fora do GitHub): confere se existir
    ["instalar-hotkeys.bat", "desinstalar-hotkeys.bat", "copiar-para-premiere.bat"].forEach((f) => {
        const file = path.join(top, f);
        if (!fs.existsSync(file)) { assert.ok(f === "copiar-para-premiere.bat", "faltando: " + f); return; }
        assert.ok(!/[^\r]\n/.test(fs.readFileSync(file, "utf8")), f + " precisa de CRLF");
    });
});
test("manifest", () => {
    const m = JSON.parse(read("manifest.json"));
    assert.strictEqual(m.manifestVersion, 5);
    assert.strictEqual(m.host.app, "premierepro");
    assert.strictEqual(m.version, VERSION, "versão do manifest diferente de core/version.js");
    m.entrypoints.concat(m.icons).forEach((e) => (e.icons || [e]).forEach((ic) => {
        assert.ok(fs.existsSync(path.join(ROOT, ic.path)), "ícone faltando: " + ic.path);
    }));
});

test("toda tradução é usada por algum texto do painel", () => {
    const used = new Set();
    const html = read("index.html").replace(/<script[\s\S]*?<\/script>/g, "");
    html.replace(/>([^<>]+)</g, (_, t) => { used.add(t.trim()); return ""; });
    html.replace(/(?:placeholder|title)="([^"]+)"/g, (_, t) => { used.add(t); return ""; });
    read("ui/panel.js").replace(/\btr\("((?:[^"\\]|\\.)*)"/g, (_, k) => { used.add(k); return ""; });
    ["core/library.js", "core/prproj.js", "premiere/ppro.js", "premiere/effects.js", "premiere/files.js", "ui/panel.js"].forEach((f) => {
        read(f).replace(/new Error\("((?:[^"\\]|\\.)*)"\)/g, (_, k) => { used.add(k); return ""; });
    });
    const unused = Object.keys(I.EN).filter((k) => !used.has(k));
    assert.deepStrictEqual(unused, [], "traduções sem uso");
});

test("ids do painel existem no index.html", () => {
    const html = read("index.html");
    const js = read("ui/panel.js");
    const ids = new Set();
    js.replace(/\$\("([A-Za-z0-9_]+)"\)/g, (_, id) => { ids.add(id); return ""; });
    js.replace(/\bon\("([A-Za-z0-9_]+)"/g, (_, id) => { ids.add(id); return ""; });
    ids.forEach((id) => assert.ok(html.includes('id="' + id + '"'), "id sem elemento: " + id));
});

// ---------- tradução ----------
function htmlTexts() {
    const html = read("index.html").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
    const out = new Set();
    html.replace(/>([^<>]+)</g, (_, t) => { t = t.trim(); if (t) out.add(t); return ""; });
    html.replace(/(?:placeholder|title)="([^"]+)"/g, (_, t) => { out.add(t); return ""; });
    return out;
}
test("todo texto do index.html tem tradução", () => {
    const missing = [...htmlTexts()].filter((t) => !(t in I.EN) && I.SAME_IN_BOTH.indexOf(t) < 0 && !/^<!--/.test(t));
    assert.deepStrictEqual(missing, []);
});
test("todo tr(\"…\") do painel tem tradução", () => {
    const js = read("ui/panel.js");
    const missing = [];
    js.replace(/\btr\("((?:[^"\\]|\\.)*)"/g, (_, k) => { if (!(k in I.EN)) missing.push(k); return ""; });
    assert.deepStrictEqual(missing, []);
});
test("toda mensagem de erro do core/premiere tem tradução", () => {
    const missing = [];
    ["core/library.js", "core/prproj.js", "premiere/ppro.js", "premiere/files.js", "premiere/effects.js"].forEach((f) => {
        read(f).replace(/new Error\("((?:[^"\\]|\\.)*)"\)/g, (_, k) => { if (!(k in I.EN)) missing.push(f + ": " + k); return ""; });
    });
    assert.deepStrictEqual(missing, []);
});
test("tradução: {0} e mensagens prontas", () => {
    I._setLangForTests("en");
    assert.strictEqual(I.t("{0} item(ns)", 3), "3 item(s)");
    assert.strictEqual(I.message("Item salvo: Zoom (1 vídeo)."), "Item saved: Zoom (1 vídeo).");
    assert.strictEqual(I.message("Dê um nome ao item."), "Give the item a name.");
    I._setLangForTests("pt");
    assert.strictEqual(I.t("{0} item(ns)", 3), "3 item(ns)");
    I._setLangForTests("en");
});

// ---------- core/library.js ----------
test("biblioteca vazia e leitura defensiva", () => {
    const lib = L.empty("Geral");
    assert.strictEqual(lib.profiles.length, 1);
    assert.strictEqual(lib.currentProfile, lib.profiles[0].id);
    assert.strictEqual(L.parse("", "Geral").profiles[0].name, "Geral");
    assert.strictEqual(L.parse("{lixo", "X").profiles[0].name, "X");
    const back = L.parse(L.stringify(lib), "Y");
    assert.deepStrictEqual(back, lib);
    // item com perfil que não existe vai para o primeiro; atalho fora de 1–9 some
    const raw = { profiles: [{ id: "p1", name: "A" }], items: [{ id: "i1", name: "z", file: "z.prproj", profileId: "nada", hotkey: 12 }] };
    const fixed = L.parse(JSON.stringify(raw), "Y");
    assert.strictEqual(fixed.items[0].profileId, "p1");
    assert.strictEqual(fixed.items[0].hotkey, null);
});
test("perfis: criar, renomear, apagar", () => {
    let lib = L.empty("Geral");
    lib = L.addProfile(lib, "Zooms");
    assert.strictEqual(L.profileById(lib, lib.currentProfile).name, "Zooms");
    assert.throws(() => L.addProfile(lib, " zooms "), /Já existe/);
    assert.throws(() => L.addProfile(lib, "  "), /nome/);
    const zid = lib.currentProfile;
    lib = L.renameProfile(lib, zid, "Zoom rápido");
    assert.strictEqual(L.profileById(lib, zid).name, "Zoom rápido");
    const it = L.newItem(lib, "Punch", zid);
    lib = L.addItem(lib, it);
    const r = L.removeProfile(lib, zid);
    assert.strictEqual(r.removedItems.length, 1);
    assert.strictEqual(r.lib.items.length, 0);
    assert.strictEqual(r.lib.profiles.length, 1);
    assert.throws(() => L.removeProfile(r.lib, r.lib.profiles[0].id), /único/);
});
test("itens: novo, renomear, mover, atalho único por perfil", () => {
    let lib = L.empty("Geral");
    const p1 = lib.currentProfile;
    lib = L.addProfile(lib, "Outro");
    const p2 = lib.currentProfile;
    const a = L.newItem(lib, "Zoom: rápido?", p1);
    assert.ok(/^Zoom_ rápido_-i.+\.prproj$/.test(a.file), a.file);
    const b = L.newItem(lib, "Whoosh", p1);
    lib = L.addItem(L.addItem(lib, a), b);
    lib = L.updateItem(lib, a.id, { hotkey: 1 });
    lib = L.updateItem(lib, b.id, { hotkey: 1 });   // o 1 passa para o b
    assert.strictEqual(L.itemById(lib, a.id).hotkey, null);
    assert.strictEqual(L.itemByHotkey(lib, p1, 1).id, b.id);
    assert.throws(() => L.updateItem(lib, a.id, { hotkey: 10 }), /1 a 9/);
    lib = L.updateItem(lib, b.id, { profileId: p2 });   // mudar de perfil tira o atalho
    assert.strictEqual(L.itemById(lib, b.id).hotkey, null);
    lib = L.updateItem(lib, a.id, { name: "  Zoom   lento " });
    assert.strictEqual(L.itemById(lib, a.id).name, "Zoom lento");
    assert.throws(() => L.updateItem(lib, a.id, { name: "" }), /nome/);
    lib = L.removeItem(lib, a.id);
    assert.strictEqual(L.itemById(lib, a.id), null);
});
test("lista: busca sem acento e atalhos primeiro", () => {
    let lib = L.empty("Geral");
    const p = lib.currentProfile;
    const names = ["Transição", "Zoom", "Árvore", "beat"];
    names.forEach((n) => { lib = L.addItem(lib, L.newItem(lib, n, p)); });
    const zoom = lib.items.find((i) => i.name === "Zoom");
    lib = L.updateItem(lib, zoom.id, { hotkey: 2 });
    assert.deepStrictEqual(L.listItems(lib, p, "").map((i) => i.name), ["Zoom", "Árvore", "beat", "Transição"]);
    assert.deepStrictEqual(L.listItems(lib, p, "transicao").map((i) => i.name), ["Transição"]);
    assert.deepStrictEqual(L.listItems(lib, p, "arv").map((i) => i.name), ["Árvore"]);
});
test("nomes de arquivo seguros", () => {
    assert.strictEqual(L.safeFileName('a/b\\c:d*e?f"g<h>i|j'), "a_b_c_d_e_f_g_h_i_j");
    assert.strictEqual(L.safeFileName("con"), "_con");
    assert.strictEqual(L.safeFileName("fim. "), "fim");
    assert.strictEqual(L.safeFileName(""), "item");
    assert.ok(L.safeFileName("x".repeat(200)).length <= 60);
});
test("etiqueta na sequência", () => {
    const it = { id: "iabc123", name: "Zoom" };
    assert.strictEqual(L.sequenceNameFor(it), "HS · Zoom · #iabc123");
    assert.ok(L.hasTag("HS · Zoom · #iabc123", it));
    assert.ok(L.hasTag("HS · Nome antigo · #iabc123", it));
    assert.ok(!L.hasTag("HS · Zoom · #iabc1234", it));
    assert.ok(!L.hasTag("", it));
    assert.strictEqual(L.seconds(254016000000 * 3.46), 3.5);
});

// ---------- biblioteca: perfis, pacotes, atalhos ----------
test("campos novos: leitura defensiva e padrões", () => {
    const raw = { profiles: [{ id: "p1", name: "A", copyMedia: true }, { id: "p2", name: "B", copyMedia: "sim" }],
        items: [{ id: "i1", name: "z", file: "z.prproj", profileId: "p1", media: true, mediaDir: "G:\\x", videoTrack: "  SFX  ", audioTrack: 5 }] };
    const lib = L.parse(JSON.stringify(raw), "Y");
    assert.strictEqual(lib.profiles[0].copyMedia, true);
    assert.strictEqual(lib.profiles[1].copyMedia, false);
    assert.strictEqual(lib.items[0].media, true);
    assert.strictEqual(lib.items[0].videoTrack, "SFX");
    assert.strictEqual(lib.items[0].audioTrack, "5");
    // biblioteca antiga (sem os campos novos) continua abrindo
    const old = L.parse(JSON.stringify({ profiles: [{ id: "p", name: "G" }], items: [{ id: "i", name: "n", file: "n.prproj", profileId: "p" }] }), "G");
    assert.strictEqual(old.items[0].media, false);
    assert.strictEqual(old.items[0].mediaDir, "");
    assert.strictEqual(old.items[0].videoTrack, "");
    const it = L.newItem(old, "Novo", "p");
    assert.strictEqual(it.media, false);
    assert.strictEqual(it.audioTrack, "");
});
test("copiar mídia por perfil e faixas no item", () => {
    let lib = L.empty("Geral");
    const p = lib.currentProfile;
    assert.strictEqual(L.profileById(lib, p).copyMedia, false);
    lib = L.setProfileCopyMedia(lib, p, true);
    assert.strictEqual(L.profileById(lib, p).copyMedia, true);
    const a = L.newItem(lib, "Whoosh", p);
    lib = L.addItem(lib, a);
    lib = L.updateItem(lib, a.id, { videoTrack: " Títulos ", audioTrack: "", media: true, mediaDir: "C:\\lib\\itens\\w_midia" });
    const got = L.itemById(lib, a.id);
    assert.strictEqual(got.videoTrack, "Títulos");
    assert.strictEqual(got.audioTrack, "");
    assert.strictEqual(got.media, true);
    assert.strictEqual(L.mediaFolderName(got), got.file.replace(".prproj", "") + "_midia");
});
test("caminhos da mídia", () => {
    assert.strictEqual(L.mediaRelative("G:\\Lib\\itens\\zoom-i1_midia\\2\\clip.mp4"), "2\\clip.mp4");
    assert.strictEqual(L.mediaRelative("C:/x/y/clip.mp4"), "clip.mp4");
    assert.strictEqual(L.mediaRelative("D:\\a_midia\\b\\c_midia\\d.wav"), "d.wav");
    assert.ok(L.isInside("C:\\A\\B\\c.mp4", "c:/a/b/"));
    assert.ok(!L.isInside("C:\\A\\BC\\c.mp4", "C:\\A\\B"));
    assert.ok(L.samePath("C:/a/B.mov", "c:\\A\\b.mov"));
    assert.ok(!L.samePath("", ""));
    assert.strictEqual(L.baseName("C:\\a\\b.mov"), "b.mov");
    assert.ok(L.isFilePath("C:\\a\\b.mov") && L.isFilePath("d:/x.wav") && L.isFilePath("\\\\nas\\v\\a.mp4"));
    assert.ok(!L.isFilePath("1112293707") && !L.isFilePath("") && !L.isFilePath("clip.mp4"));
    const used = {};
    assert.deepStrictEqual([L.mediaSlot(used, "a.mp4"), L.mediaSlot(used, "A.MP4"), L.mediaSlot(used, "a.mp4"), L.mediaSlot(used, "b.mp4")], ["", "2", "3", ""]);
});
test("faixa pelo nome", () => {
    assert.strictEqual(L.matchTrack(["Video 1", "SFX", "Vídeo 3"], " sfx "), 1);
    assert.strictEqual(L.matchTrack(["Video 1", "Vídeo 3"], "video 3"), 1);
    assert.strictEqual(L.matchTrack(["Video 1"], "SFX"), -1);
    assert.strictEqual(L.matchTrack(["Video 1"], ""), -1);
});
test("exportar e importar perfil", () => {
    let lib = L.empty("Geral");
    const p = lib.currentProfile;
    lib = L.renameProfile(lib, p, "Zooms");
    lib = L.setProfileCopyMedia(lib, p, true);
    const a = L.newItem(lib, "Punch", p), b = L.newItem(lib, "Slow", p);
    lib = L.addItem(L.addItem(lib, a), b);
    lib = L.updateItem(lib, a.id, { hotkey: 3, media: true, mediaDir: "C:\\x", videoTrack: "FX" });
    const pkg = JSON.parse(JSON.stringify(L.exportProfile(lib, p)));
    assert.strictEqual(pkg.items.length, 2);
    assert.strictEqual(pkg.items[0].mediaDir, "");
    assert.ok(!("profileId" in pkg.items[0]));
    const back = L.parsePackage(JSON.stringify(pkg));
    assert.strictEqual(back.profile.name, "Zooms");
    // importar na mesma biblioteca: perfil novo "Zooms (2)", itens repetidos ficam de fora
    const r1 = L.importPackage(lib, back);
    assert.strictEqual(r1.profile.name, "Zooms (2)");
    assert.strictEqual(r1.added.length, 0);
    assert.strictEqual(r1.skipped.length, 2);
    // importar em outra biblioteca: itens entram no perfil novo com atalho, faixa e mídia
    const other = L.empty("General");
    const r2 = L.importPackage(other, back);
    assert.strictEqual(r2.lib.currentProfile, r2.profile.id);
    assert.strictEqual(r2.profile.copyMedia, true);
    const punch = r2.lib.items.find((i) => i.name === "Punch");
    assert.strictEqual(punch.profileId, r2.profile.id);
    assert.strictEqual(punch.hotkey, 3);
    assert.strictEqual(punch.videoTrack, "FX");
    assert.strictEqual(punch.media, true);
    assert.strictEqual(punch.mediaDir, "");
    assert.strictEqual(L.hasTag(L.sequenceNameFor(a), punch), true);   // mesmo código: acha a sequência
    assert.throws(() => L.parsePackage("{}"), /não tem um perfil/);
    assert.throws(() => L.parsePackage(JSON.stringify(Object.assign({}, pkg, { format: 99 }))), /mais nova/);
    assert.throws(() => L.exportProfile(lib, "nada"), /não encontrado/);
});
test("nome de perfil sem repetir", () => {
    let lib = L.empty("Geral");
    assert.strictEqual(L.uniqueProfileName(lib, "Novo"), "Novo");
    assert.strictEqual(L.uniqueProfileName(lib, "geral"), "geral (2)");
    lib = L.addProfile(lib, "Geral (2)");
    assert.strictEqual(L.uniqueProfileName(lib, "Geral"), "Geral (3)");
});

test("scripts do index.html existem", () => {
    const html = read("index.html");
    html.replace(/src="([^"]+)"/g, (_, src) => { assert.ok(fs.existsSync(path.join(ROOT, src)), "faltando: " + src); return ""; });
    html.replace(/href="([^"]+)"/g, (_, href) => { assert.ok(fs.existsSync(path.join(ROOT, href)), "faltando: " + href); return ""; });
});

// ---------- core/recipe.js ----------
test("encodeValue: tipos simples", () => {
    assert.deepStrictEqual(R.encodeValue(12.5), { t: "n", v: 12.5 });
    assert.deepStrictEqual(R.encodeValue(true), { t: "b", v: true });
    assert.deepStrictEqual(R.encodeValue("abc"), { t: "s", v: "abc" });
});
test("encodeValue: ponto ([x, y], {x, y} e { value: [x, y] })", () => {
    assert.deepStrictEqual(R.encodeValue([960, 540]), { t: "pt", x: 960, y: 540 });
    assert.deepStrictEqual(R.encodeValue({ x: 1, y: 2 }), { t: "pt", x: 1, y: 2 });
    assert.deepStrictEqual(R.encodeValue({ value: [3, 4] }), { t: "pt", x: 3, y: 4 });
});
test("encodeValue: cor e { value } aninhado", () => {
    assert.deepStrictEqual(R.encodeValue({ red: 1, green: 0.5, blue: 0, alpha: 1 }), { t: "color", r: 1, g: 0.5, b: 0, a: 1 });
    assert.deepStrictEqual(R.encodeValue({ value: 100 }), { t: "n", v: 100 });
    assert.deepStrictEqual(R.encodeValue({ value: { value: false } }), { t: "b", v: false });
});
test("encodeValue: desconhecido não reconstrói", () => {
    const e = R.encodeValue({ foo: 1 });
    assert.strictEqual(e.t, "?");
    assert.strictEqual(R.canRebuild(e), false);
    assert.strictEqual(R.canRebuild(R.encodeValue(null)), false);
    assert.strictEqual(R.canRebuild({ t: "n", v: 1 }), true);
});
test("posição dos keyframes", () => {
    assert.strictEqual(R.shiftKeyTicks(1500, 1000, 4000), 4500);
});
test("sameValue", () => {
    assert.strictEqual(R.sameValue({ t: "n", v: 100 }, { t: "n", v: 100.0000001 }), true);
    assert.strictEqual(R.sameValue({ t: "n", v: 100 }, { t: "n", v: 101 }), false);
    assert.strictEqual(R.sameValue({ t: "pt", x: 0.5, y: 0.5 }, { t: "pt", x: 0.5, y: 0.5 }), true);
    assert.strictEqual(R.sameValue({ t: "b", v: true }, { t: "n", v: 1 }), false);
    assert.strictEqual(R.sameValue({ t: "?", text: "x" }, { t: "?", text: "x" }), false);
});
test("pairSources: camada de ajuste com camada de ajuste", () => {
    const src = [
        { name: "clipe", kind: "video", adjustment: false },
        { name: "som", kind: "audio", adjustment: false },
        { name: "ajuste", kind: "video", adjustment: true }
    ];
    const got = R.pairSources(src, [
        { kind: "video", adjustment: false }, { kind: "audio" }, { kind: "video", adjustment: true }
    ]).map((s) => s && s.name);
    assert.deepStrictEqual(got, ["clipe", "som", "ajuste"]);
    // sem camada de ajuste na receita: usa o vídeo comum
    assert.strictEqual(R.pairSources([src[0]], [{ kind: "video", adjustment: true }])[0].name, "clipe");
    // dois destinos e duas origens do mesmo tipo: na ordem
    const two = R.pairSources([{ name: "a", kind: "video" }, { name: "b", kind: "video" }],
        [{ kind: "video" }, { kind: "video" }, { kind: "video" }]).map((s) => s.name);
    assert.deepStrictEqual(two, ["a", "b", "a"]);
    assert.strictEqual(R.pairSources([src[1]], [{ kind: "video" }])[0], null);
});
// ---------- grupos aleatórios, transições, ajustar até o corte ----------
test("biblioteca da 1.1.0: grupos aleatórios saem, transição escolhida é ignorada", () => {
    const old = { profiles: [{ id: "p", name: "G" }], items: [
        { id: "g", name: "Sorteio", kind: "random", profileId: "p", hotkey: 1 },
        { id: "a", name: "A", kind: "clip", file: "a.prproj", profileId: "p", group: "g", hotkey: 2, transition: { matchName: "AE.X", frames: 10 } }] };
    const lib = L.parse(JSON.stringify(old), "G");
    assert.deepStrictEqual(lib.items.map((i) => [i.id, i.hotkey, i.file]), [["a", 2, "a.prproj"]]);
    ["kind", "group", "transition"].forEach((k) => assert.ok(!(k in lib.items[0]), k));
    const pkg = L.parsePackage(JSON.stringify({ format: 1, kind: "helmet-select-profile", profile: { name: "G" }, items: old.items }));
    assert.deepStrictEqual(pkg.items.map((i) => i.id), ["a"]);
});
test("faixas selecionadas: para onde o item vai", () => {
    const go = (tracks, targets) => { const t = L.targetOffset(tracks, targets); return [t.offset, t.track]; };
    assert.deepStrictEqual(go([0], [false, true, false]), [1, 1]);
    assert.deepStrictEqual(go([1, 2], [false, false, true, true]), [1, 2], "a mais baixa do item na mais baixa selecionada");
    assert.deepStrictEqual(go([2], [true, false, false]), [-2, 0], "também desce");
    assert.deepStrictEqual(go([1], [true, true]), [0, null], "todas: fica onde foi salvo");
    assert.deepStrictEqual(go([1], [false, false]), [0, null], "nenhuma: fica onde foi salvo");
    assert.deepStrictEqual(go([], [false, true]), [0, null]);
    assert.deepStrictEqual(go([1], null), [0, null]);
});
test("próximo corte e lugares da seleção", () => {
    const clips = [{ start: 0, end: 100 }, { start: 100, end: 250 }, { start: 40, end: 60 }];
    assert.strictEqual(L.nextCut(clips, 50, 1), 60);
    assert.strictEqual(L.nextCut(clips, 100, 1), 250);   // o corte no próprio playhead não conta
    assert.strictEqual(L.nextCut(clips, 250, 1), null);
    const places = L.placesFromSelection([
        { kind: "audio", start: 100, end: 400 }, { kind: "video", start: 100, end: 250 },
        { kind: "video", start: 0, end: 100 }, { kind: "audio", start: 500, end: 600 }], 1);
    assert.deepStrictEqual(places, [{ start: 0, end: 100 }, { start: 100, end: 250 }, { start: 500, end: 600 }]);
});
test("plano de ajuste até o corte", () => {
    const clips = [
        { kind: "video", track: 1, start: 0, end: 50 },     // termina antes: estica (último da faixa)
        { kind: "video", track: 2, start: 0, end: 200 },    // passa do corte: encurta
        { kind: "audio", track: 0, start: 0, end: 30 },     // tem outro depois na faixa: fica
        { kind: "audio", track: 0, start: 40, end: 90 },    // último da faixa: estica
        { kind: "audio", track: 1, start: 120, end: 150 }   // começa depois do corte: fica de fora
    ];
    const plan = L.fitPlan(clips, 100, 1, true);
    assert.deepStrictEqual(plan.map((p) => p.skip ? "skip" : p.end), [100, 100, 30, 100, "skip"]);
    const short = L.fitPlan(clips, 100, 1, false);
    assert.deepStrictEqual(short.map((p) => p.skip ? "skip" : p.end), [50, 100, 30, 90, "skip"]);
});

test("assar animação: tempos de leitura", () => {
    assert.deepStrictEqual(R.sampleTimes([0, 10], 4), [0, 4, 10]);          // 8 ficaria a meio passo do fim
    assert.deepStrictEqual(R.sampleTimes([20, 0, 10], 5), [0, 5, 10, 15, 20]);
    assert.strictEqual(R.sampleTimes([0, 1000], 1, 10).length, 11);        // limite de leituras
    assert.deepStrictEqual(R.sampleTimes([7], 1), [7]);
});
test("assar animação: reta continua só com os keyframes originais", () => {
    const s = [0, 1, 2, 3, 4].map((t) => ({ ticks: t, value: { t: "n", v: t * 10 } }));
    assert.deepStrictEqual(R.simplifyBake(s, [0, 4], R.bakeTolerance(s)).map((p) => p.ticks), [0, 4]);
});
test("assar animação: curva guarda os pontos que precisa", () => {
    // ease in-out (S) de 0 a 100 em 20 quadros
    const s = [];
    for (let t = 0; t <= 20; t++) { const f = t / 20; s.push({ ticks: t, value: { t: "n", v: 100 * f * f * (3 - 2 * f) } }); }
    const out = R.simplifyBake(s, [0, 20], R.bakeTolerance(s));
    assert.ok(out.length > 4 && out.length < 21, "pontos: " + out.length);
    assert.strictEqual(out[0].ticks, 0);
    assert.strictEqual(out[out.length - 1].ticks, 20);
    // keyframe do meio sempre fica
    const mid = R.simplifyBake(s.map((p) => ({ ticks: p.ticks, value: { t: "pt", x: p.value.v, y: 5 } })), [0, 10, 20], 0.5);
    assert.ok(mid.some((p) => p.ticks === 10));
    assert.ok(R.closeValue({ t: "pt", x: 1, y: 2 }, { t: "pt", x: 1.00001, y: 2 }, 0.001));
    assert.ok(!R.canBake({ t: "b", v: true }));
});

test("sequência inteira por item", () => {
    let lib = L.empty("Geral");
    const pid = lib.currentProfile;
    lib = L.addItem(lib, L.newItem(lib, "a", pid));
    const it = lib.items[lib.items.length - 1];
    assert.strictEqual(it.whole, false);
    lib = L.updateItem(lib, it.id, { paste: "whole" });
    assert.strictEqual(L.itemById(lib, it.id).whole, true);
    assert.strictEqual(L.itemById(L.parse(JSON.stringify(lib)), it.id).whole, true);
});
test("mensagens do programa de atalhos", () => {
    assert.deepStrictEqual(L.parseHelperMessage('{"type":"hotkey","n":3}'), { type: "hotkey", n: 3 });
    assert.deepStrictEqual(L.parseHelperMessage('{"type":"hello","app":"Helmet Select Hotkeys","version":"0.4.0"}'), { type: "hello", version: "0.4.0" });
    assert.strictEqual(L.parseHelperMessage('{"type":"hotkey","n":0}'), null);
    assert.strictEqual(L.parseHelperMessage('{"type":"hotkey","n":10}'), null);
    assert.strictEqual(L.parseHelperMessage('{"type":"hotkey","n":2.5}'), null);
    assert.strictEqual(L.parseHelperMessage('{"type":"apagar"}'), null);
    assert.deepStrictEqual(L.parseHelperMessage('{"type":"pasted","id":4,"ok":true,"why":""}'), { type: "pasted", id: 4, ok: true, why: "" });
    assert.deepStrictEqual(L.parseHelperMessage('{"type":"pasted","id":4,"ok":false,"why":"front"}'), { type: "pasted", id: 4, ok: false, why: "front" });
    assert.deepStrictEqual(["1.1.0", "1.2.0", "1.10.0", "2.0.0", "", "x"].map(L.helperCanPaste), [false, true, true, true, false, false]);
    assert.strictEqual(L.parseHelperMessage("lixo"), null);
});
test("transição: nome para mostrar", () => {
    assert.strictEqual(L.transitionLabel("AE.ADBE Cross Dissolve New"), "Cross Dissolve New");
    assert.strictEqual(L.transitionLabel("AE.Impact_Push"), "Impact Push");
    assert.strictEqual(L.transitionLabel(""), "");
});
// ---------- apagar vários e limpar a pasta de itens ----------
test("removeItems: vários de uma vez", () => {
    const lib = L.parse(JSON.stringify({ profiles: [{ id: "p", name: "G" }],
        items: [{ id: "a", name: "A", file: "a.prproj", profileId: "p" }, { id: "b", name: "B", file: "b.prproj", profileId: "p" },
                { id: "c", name: "C", file: "c.prproj", profileId: "p" }] }), "G");
    const r = L.removeItems(lib, ["a", "c", "nao-existe"]);
    assert.deepStrictEqual(r.removedItems.map((it) => it.id), ["a", "c"]);
    assert.deepStrictEqual(r.lib.items.map((it) => it.id), ["b"]);
    assert.strictEqual(lib.items.length, 3, "a biblioteca original não muda");
});
test("orphanEntries: só o que nenhum item usa, de qualquer perfil", () => {
    const lib = L.parse(JSON.stringify({ profiles: [{ id: "p", name: "G" }, { id: "q", name: "H" }],
        items: [{ id: "a", name: "A", file: "A.prproj", profileId: "p", media: true },
                { id: "b", name: "B", file: "b.prproj", profileId: "q" }] }), "G");
    const names = ["a.prproj", "A_midia", "b.prproj", "b_midia", "velho.prproj", "velho_midia"];
    assert.deepStrictEqual(L.orphanEntries(lib, names), ["velho.prproj", "velho_midia"], "a pasta de mídia de um item que existe fica, por segurança");
    assert.deepStrictEqual(L.orphanEntries(lib, []), []);
});

// ---------- transições lidas do .prproj ----------
const zlib = require("zlib");
const X = require(path.join(ROOT, "core", "prproj.js"));
const ITEM = { id: "iteste1", sequenceId: "seq-item" };
const AT0 = "-91445760000000000";

// Projeto pequeno no formato do Premiere. seqs: [{ uid, name, video: [faixa], audio: [n transições] }],
// faixa: { clips: [[início, fim]], trans: [{ start, end, align, match, name, in, out, extra, params }] }
function project(seqs) {
    let next = 1;
    const objs = [];
    const add = (tag, body) => { const id = next++; objs.push(`<${tag} ObjectID="${id}">${body}</${tag}>`); return id; };
    const span = (s, e) => `<TrackItem Version="4">${s ? `<Start>${s}</Start>` : ""}<End>${e}</End></TrackItem>`;
    const refs = (ids) => ids.length ? `<TrackItems>${ids.map((id, i) => `<TrackItem Index="${i}" ObjectRef="${id}"/>`).join("")}</TrackItems>` : "";
    seqs.forEach((s) => {
        const group = (kind, tracks) => {
            const list = (tracks || []).map((t, i) => {
                const clips = (t.clips || []).map((c) => add("VideoClipTrackItem", `<ClipTrackItem>${span(c[0], c[1])}</ClipTrackItem>`));
                const trans = (t.trans || []).map((r) => {
                    let comp = "";
                    if (r.params) {
                        const ps = Object.keys(r.params).map((id) => {
                            const p = r.params[id];
                            return add("VideoComponentParam", `<Name>Nome traduzido</Name><ParameterID>${id}</ParameterID>` + (p === "" ? "" : p.keys
                                ? `<IsTimeVarying>true</IsTimeVarying><StartKeyframe>${AT0},${p.value},0,0</StartKeyframe><Keyframes>${p.keys}</Keyframes>`
                                : `<StartKeyframe>${AT0},${p},0,0,0,0,0,0</StartKeyframe>`));
                        });
                        comp = `<VideoFilterComponent ObjectRef="${add("VideoFilterComponent", `<Component><Params>${ps.map((id, k) => `<Param Index="${k}" ObjectRef="${id}"/>`).join("")}</Params></Component>`)}"/>`;
                    }
                    return add("VideoTransitionTrackItem", `<TransitionTrackItem>${span(r.start, r.end)}${r.align ? `<Alignment>${r.align}</Alignment>` : ""}<DisplayName>${r.name || "T &amp; U"}</DisplayName><MatchName>${r.match || "AE.X"}</MatchName>` +
                        `<HasOutgoingClip>${r.out !== false}</HasOutgoingClip><HasIncomingClip>${r.in !== false}</HasIncomingClip></TransitionTrackItem>${r.extra || ""}${comp}`);
                });
                const uid = `${s.uid}-${kind}-${i}`;
                objs.push(`<${kind}ClipTrack ObjectUID="${uid}"><ClipTrack><ClipItems>${refs(clips)}</ClipItems><TransitionItems>${refs(trans)}</TransitionItems></ClipTrack></${kind}ClipTrack>`);
                return `<Track Index="${i}" ObjectURef="${uid}"/>`;
            });
            return add(kind + "TrackGroup", `<TrackGroup><Tracks>${list.join("")}</Tracks></TrackGroup>`);
        };
        const v = group("Video", s.video), a = group("Audio", s.audio);
        objs.push(`<Sequence ObjectUID="${s.uid}"><TrackGroups><TrackGroup Index="0"><Second ObjectRef="${v}"/></TrackGroup><TrackGroup Index="1"><Second ObjectRef="${a}"/></TrackGroup></TrackGroups><Name>${s.name}</Name></Sequence>`);
    });
    return `<?xml version="1.0" encoding="UTF-8" ?>\n<PremiereData Version="3">\n${objs.join("\n")}\n</PremiereData>\n`;
}
const seqOf = (video, audio) => ({ uid: "seq-item", name: "HS · Zoom · #iteste1", video, audio });
const readXml = (xml, opts) => X.read(Buffer.from(xml), ITEM, opts);
const readTracks = (video) => readXml(project([seqOf(video)]));
const TWO = [[0, 100], [100, 200]];
const DISSOLVE = "AE.AE_Impact_Dissolve";
const standardParams = (changes) => Object.assign({ "24": "260501." }, X.STANDARD[DISSOLVE].controls, X.STANDARD[DISSOLVE].others, changes);

test("prproj: gzip e XML puro dão o mesmo resultado; Start omitido vale 0", () => {
    const xml = project([seqOf([{ clips: TWO, trans: [{ start: 0, end: 20, align: 0, out: false, match: "AE.A" }] }])]);
    const plain = readXml(xml), gz = X.read(zlib.gzipSync(xml), ITEM);
    assert.deepStrictEqual(gz, plain);
    // o UXP entrega um ArrayBuffer
    assert.deepStrictEqual(X.read(new Uint8Array(zlib.gzipSync(xml)).buffer, ITEM), plain);
    const t = plain.transitions[0];
    assert.deepStrictEqual([t.startTicks, t.endTicks, t.cutTicks, t.durationTicks, t.alignRatio, t.hasIncoming, t.hasOutgoing], [0, 20, 0, 20, 0, true, false]);
    assert.strictEqual(t.displayName, "T & U");
    assert.deepStrictEqual(plain.clips, [{ track: 0, start: 0, end: 100 }, { track: 0, start: 100, end: 200 }]);
});
test("prproj: corte com dois lados, começo, fim, várias faixas, tipos e durações", () => {
    const r = readTracks([
        { clips: TWO, trans: [{ start: 90, end: 130, align: 10, match: "AE.A" }] },
        { clips: [] },
        { clips: [[50, 150]], trans: [{ start: 50, end: 60, out: false, match: "AE.B" }, { start: 130, end: 150, align: 20, in: false, match: "AE.C" }] }
    ]);
    assert.deepStrictEqual(r.transitions.map((t) => [t.track, t.matchName, t.cutTicks, t.durationTicks, t.alignRatio]),
        [[0, "AE.A", 100, 40, 0.25], [2, "AE.B", 50, 10, 0], [2, "AE.C", 150, 20, 1]]);
});
test("prproj: só a sequência do item, pela etiqueta e pelo sequenceId", () => {
    const nested = { uid: "seq-outra", name: "Aninhada", video: [{ clips: TWO, trans: [{ start: 90, end: 110, align: 10, match: "AE.NESTED" }] }] };
    const main = seqOf([{ clips: TWO, trans: [{ start: 90, end: 110, align: 10, match: "AE.MAIN" }] }], [{ trans: [{ start: 0, end: 5 }] }]);
    const r = readXml(project([nested, main]));
    assert.deepStrictEqual(r.transitions.map((t) => t.matchName), ["AE.MAIN"]);
    assert.strictEqual(r.audio, 1);
    const xml = project([nested, Object.assign({}, main, { name: "sem etiqueta" })]);
    assert.strictEqual(readXml(xml).transitions[0].matchName, "AE.MAIN");       // pelo sequenceId
    assert.throws(() => X.read(Buffer.from(xml), { id: "i9", sequenceId: "nada" }), /não está no arquivo/);
});
test("prproj: arquivo corrompido, truncado, malformado ou grande demais dá erro claro", () => {
    const xml = project([seqOf([{ clips: TWO }])]);
    const gz = zlib.gzipSync(xml);
    assert.throws(() => X.read(gz.subarray(0, gz.length - 30), ITEM), /corrompido|grande demais/);
    const bad = Buffer.from(gz); bad[bad.length - 6] ^= 255;   // CRC
    assert.throws(() => X.read(bad, ITEM), /corrompido/);
    assert.throws(() => X.read(Buffer.alloc(0), ITEM), /vazio/);
    ["lixo", xml.slice(0, -20), xml.replace("</Sequence>", "</Outra>"), "<Outro></Outro>", xml + "<b/>"].forEach((t) => assert.throws(() => readXml(t), /válido/, t.slice(0, 20)));
    assert.throws(() => X.read(gz, ITEM, { maxBytes: 100 }), /grande demais/);
    assert.throws(() => readXml(xml, { maxBytes: 100 }), /grande demais/);
});
test("personalização: padrão, personalizada e desconhecida", () => {
    const kind = (params, match, extra) => {
        const t = readTracks([{ clips: TWO, trans: [{ start: 90, end: 110, align: 10, match: match || DISSOLVE, params, extra }] }]).transitions[0];
        return t.custom;
    };
    assert.strictEqual(kind(standardParams()), "no");
    assert.strictEqual(kind(standardParams({ "3": "100" })), "no", "100 e 100. são o mesmo valor");
    assert.strictEqual(kind(standardParams({ "16": "80." })), "yes");
    assert.strictEqual(kind(standardParams({ "32": "0.5:0.7" })), "yes");
    assert.strictEqual(kind(standardParams({ "2": { value: "0.", keys: "0,0.,0;10,5.,0;" } })), "yes", "keyframes");
    // não prova nada: campo interno, parâmetro a mais ou a menos, padrão de outra versão
    assert.strictEqual(kind(standardParams({ "8280": "1" })), "unknown");
    assert.strictEqual(kind(standardParams({ "999": "1" })), "unknown");
    const less = standardParams(); delete less["31"];
    assert.strictEqual(kind(less), "unknown");
    assert.strictEqual(kind(standardParams({ "24": "270000.", "16": "80." })), "unknown");
    assert.strictEqual(kind(standardParams({ "24": "270000." })), "no");
    // ter um VideoFilterComponent não é sinal de nada
    assert.strictEqual(kind({ "1": "5" }, "AE.FORA"), "unknown");
    assert.strictEqual(kind(null, "ADBE Antiga"), "unknown");
    assert.strictEqual(kind(null, "ADBE Antiga", "<BorderWidth>0</BorderWidth><Reverse>false</Reverse><Direction>2</Direction>"), "unknown");
    assert.strictEqual(kind(null, "ADBE Antiga", "<BorderWidth>4</BorderWidth>"), "yes");
    assert.strictEqual(kind(null, "ADBE Antiga", "<Reverse>true</Reverse>"), "yes");
});

test("tabela de padrões: cada transição é reconhecida, e um controle mudado conta", () => {
    Object.keys(X.STANDARD).forEach((match) => {
        const std = X.STANDARD[match];
        const kind = (changes) => {
            const params = Object.assign({ [std.versionId]: std.versions[0] }, std.controls, std.others, changes);
            return readTracks([{ clips: TWO, trans: [{ start: 90, end: 110, align: 10, match, params }] }]).transitions[0].custom;
        };
        assert.strictEqual(kind(), "no", match);
        Object.keys(std.controls).forEach((id) => {
            assert.ok(!(id in std.others) && id !== std.versionId, match + ": parâmetro repetido " + id);
            assert.strictEqual(kind({ [id]: "77" }), "yes", match + " " + id);
        });
    });
});

test("faixas selecionadas lidas do projeto salvo", () => {
    const names = { "seq-item-Video-0": "1", "seq-item-Video-1": "0", "seq-item-Audio-1": "1", "seq-outra-Video-0": "0" };
    const other = { uid: "seq-outra", name: "Outra", video: [{ clips: TWO }], audio: [{}] };
    let xml = project([other, seqOf([{ clips: TWO }, { clips: [] }, { clips: TWO }], [{}, {}])]);
    Object.keys(names).forEach((uid) => {
        const at = `ObjectUID="${uid}"><ClipTrack>`;
        assert.ok(xml.includes(at), uid);
        xml = xml.replace(at, at + `<Track Version="4"><Node Version="1"><Properties Version="1"><MZ.TrackTargeted>${names[uid]}</MZ.TrackTargeted><MZ.TrackName>x</MZ.TrackName></Properties></Node></Track>`);
    });
    const want = { video: [true, false, false], audio: [false, true] };   // sem o campo = não selecionada
    assert.deepStrictEqual(X.readTargets(Buffer.from(xml), "seq-item"), want);
    assert.deepStrictEqual(X.readTargets(zlib.gzipSync(xml), "{SEQ-ITEM}"), want);
    assert.deepStrictEqual(X.readTargets(Buffer.from(xml), "seq-outra"), { video: [false], audio: [false] });
    assert.throws(() => X.readTargets(Buffer.from(xml), "nada"), /não está no projeto/);
    assert.throws(() => X.readTargets(Buffer.from(xml), ""), /não está no projeto/);
});

const clipsOf = (tracks) => [].concat(...tracks.map((t, i) => t.clips.map((c) => ({ kind: "video", track: i, start: c[0], end: c[1] }))));
const pastedOf = (clips, at, place) => clips.map((c, i) => ({ src: i, place: place || 0, found: true, start: c.start + at, end: c.end + at }));
test("lugar das transições: dois lados, um lado, vários lugares, origem dos tempos", () => {
    const tracks = [{ clips: TWO, trans: [{ start: 90, end: 110, align: 10 }, { start: 0, end: 10, out: false }, { start: 180, end: 200, align: 20, in: false }] }];
    const r = readTracks(tracks), clips = clipsOf(tracks);
    const key = (p) => p.jobs.map((j) => j.pasted + (j.toStart ? "<" : ">") + (j.single ? "1" : "2:" + j.align) + "/" + j.duration).join(" ");
    assert.strictEqual(key(X.planJobs(r.transitions, clips, pastedOf(clips, 500), 1, 0, 1)), "1<2:0.5/20 0<1/10 1>1/20");
    const two = X.planJobs(r.transitions, clips, pastedOf(clips, 500).concat(pastedOf(clips, 900, 1)), 2, 0, 1);
    assert.strictEqual(two.jobs.length, 6);
    // API contando a partir de outro zero
    const moved = clips.map((c) => Object.assign({}, c, { start: c.start + 1000, end: c.end + 1000 }));
    assert.strictEqual(X.timeOffset(r.clips, clips, 1), 0);
    assert.strictEqual(X.timeOffset(r.clips, moved, 1), 1000);
    assert.strictEqual(X.timeOffset(r.clips, moved.slice(1), 1), null);
    assert.strictEqual(X.planJobs(r.transitions, moved, pastedOf(moved, 0), 1, 1000, 1).jobs.length, 3);
    // tolerância de um quadro, e faixa errada não vale
    assert.strictEqual(X.planJobs(r.transitions, clips.map((c) => Object.assign({}, c, { start: c.start + 1, end: c.end + 1 })), pastedOf(clips, 0), 1, 0, 1).jobs.length, 3);
    assert.strictEqual(X.planJobs(r.transitions, clips.map((c) => Object.assign({}, c, { track: 1 })), pastedOf(clips, 0), 1, 0, 1).lost.length, 3);
    // clipe que não apareceu na timeline
    const gone = pastedOf(clips, 0); gone[1] = { src: 1, place: 0, found: false };
    assert.strictEqual(X.planJobs(r.transitions, clips, gone, 1, 0, 1).lost.length, 2);
});
test("lugar das transições: ajustar até o corte", () => {
    const tracks = [{ clips: TWO, trans: [{ start: 90, end: 110, align: 10 }, { start: 160, end: 200, align: 40, in: false }] }];
    const r = readTracks(tracks), clips = clipsOf(tracks);
    const fit = (end) => { const p = pastedOf(clips, 0); if (end <= 100) { p.pop(); p[0].end = end; } else p[1].end = end; return X.planJobs(r.transitions, clips, p, 1, 0, 1); };
    let p = fit(180);   // cabem as duas: 10 no começo e 40 no fim
    assert.deepStrictEqual([p.jobs.length, p.shortened, p.dropped], [2, 0, 0]);
    p = fit(130);       // sobram 20 para a do fim
    assert.deepStrictEqual([p.jobs.map((j) => j.duration), p.shortened, p.dropped], [[20, 20], 1, 0]);
    p = fit(110);       // a do corte ocupa o clipe inteiro
    assert.deepStrictEqual([p.jobs.length, p.shortened, p.dropped], [1, 0, 1]);
    p = fit(80);        // o segundo clipe saiu
    assert.deepStrictEqual([p.jobs.length, p.lost.length, p.dropped], [0, 0, 2]);
});
test("alinhamento: valor exato perto de 0, 0.5 e 1", () => {
    assert.strictEqual(X.snapAlign(32 / 65, 65, 1), 0.5);
    assert.strictEqual(X.snapAlign(0.3, 100, 1), 0.3);
    assert.deepStrictEqual([0, 0.2, 0.3, 0.7, 0.8].map(X.roundAlign), [0, 0, 0.5, 0.5, 1]);
});

test("modo de colar: migração de whole e gravação coerente", () => {
    const parse1 = (extra) => L.parse(JSON.stringify({ profiles: [{ id: "p", name: "G" }], items: [Object.assign({ id: "a", name: "A", file: "a.prproj", profileId: "p" }, extra)] }), "G");
    const modeOf = (extra) => { const it = parse1(extra).items[0]; return [it.paste, it.whole]; };
    assert.deepStrictEqual(modeOf({ whole: true }), ["whole", true]);
    assert.deepStrictEqual(modeOf({ whole: false }), ["auto", false]);
    assert.deepStrictEqual(modeOf({}), ["auto", false]);
    assert.deepStrictEqual(modeOf({ paste: "clips", whole: false }), ["clips", false]);
    assert.deepStrictEqual(modeOf({ paste: "whole" }), ["whole", true]);
    assert.deepStrictEqual(modeOf({ paste: "x", whole: true }), ["whole", true]);
    const lib = L.updateItem(parse1({}), "a", { paste: "whole" });
    assert.strictEqual(L.exportProfile(lib, "p").items[0].whole, true);
    assert.strictEqual(L.updateItem(lib, "a", { paste: "clips" }).items[0].whole, false);
    assert.strictEqual(L.parsePackage(JSON.stringify(L.exportProfile(lib, "p"))).items[0].paste, "whole");
});
test("modo de colar: regras do automático", () => {
    const item = (extra) => Object.assign({ paste: "auto", videoTrack: "", audioTrack: "" }, extra);
    const no = { custom: "no" }, yes = { custom: "yes" }, unk = { custom: "unknown" };
    const go = (it, opts, list, audio) => { const d = L.decidePaste(it, opts || {}, list, audio); return d.use + " " + d.reason; };
    assert.strictEqual(go(item(), {}, [no]), "clips standard");
    assert.strictEqual(go(item(), {}, []), "clips standard");
    assert.strictEqual(go(item(), {}, [no, yes]), "ask custom");
    assert.strictEqual(go(item(), { insert: true }, [yes]), "ask custom");
    assert.strictEqual(go(item(), {}, [no, unk]), "clips unknown");
    assert.strictEqual(go(item(), {}, null), "clips unread");
    [{ each: true }, { fit: true }].forEach((o) => assert.strictEqual(go(item(), o, [yes]), "ask custom", JSON.stringify(o)));
    assert.strictEqual(go(item({ videoTrack: "FX" }), {}, [yes]), "ask custom");
    assert.deepStrictEqual(L.decidePaste(item({ audioTrack: "SFX" }), { each: true, fit: true }, [yes]).conflicts, ["each", "fit", "track"]);
    // transição de áudio: pergunta também
    assert.strictEqual(go(item(), {}, [no], 1), "ask audio");
    assert.strictEqual(go(item(), {}, [], 2), "ask audio");
    assert.strictEqual(go(item(), {}, [yes], 1), "ask custom");
    // os outros dois modos não dependem do que há no item
    assert.strictEqual(go(item({ paste: "clips" }), {}, [no], 1), "clips mode");
    assert.strictEqual(go(item({ paste: "whole" }), {}, null, 0), "whole mode");
    assert.strictEqual(go(item({ paste: "clips" }), {}, [yes]), "clips mode");
});

// ---------- colar com um Premiere de mentira ----------
// Só confere a ordem das chamadas e as contas; não prova que o Premiere aceita cada uma.
function fakePremiere(refuse) {
    const TPF = 10, state = { undo: [], added: [] };
    const time = (n) => ({ ticksNumber: Number(n) });
    let locked = false;
    const action = (run) => { assert.ok(locked, "ação criada fora do lockedAccess"); return { run }; };
    function clip(track, start, end) {
        const c = { track, start, end };
        Object.assign(c, {
            getName: () => "c", getTrackIndex: async () => track, getStartTime: async () => time(c.start), getEndTime: async () => time(c.end),
            createSetEndAction: (t) => action(() => { c.end = t.ticksNumber; }),
            createMoveAction: (t) => action(() => { c.start += t.ticksNumber; c.end += t.ticksNumber; }),
            createAddVideoTransitionAction: (tr, o) => { if (refuse(tr.name, o)) throw new Error("recusada"); return action(() => state.added.push({ at: c.start, track, name: tr.name, o })); }
        });
        return c;
    }
    function sequence(name, guid, tracks) {
        return { name, guid, tracks,
            getVideoTrackCount: async () => tracks.length, getVideoTrack: async (i) => ({ name: "F" + (i + 1), getTrackItems: () => tracks[i].slice() }),
            getAudioTrackCount: async () => 0, getPlayerPosition: async () => time(1000) };
    }
    const template = sequence("HS · Zoom · #iteste1", "t", [[clip(0, 0, 100), clip(0, 100, 200)]]);
    const target = sequence("Edição", "e", [[], [], []]);
    const api = {
        TickTime: { createWithTicks: (s) => time(s) },
        Markers: { getMarkers: async () => ({ getMarkers: () => [] }) },
        SequenceEditor: { getEditor: () => ({ createCloneTrackItemAction: (c, t, v) => action(() => target.tracks[c.track + v].push(clip(c.track + v, c.start + t.ticksNumber, c.end + t.ticksNumber))) }) },
        TransitionFactory: { getVideoTransitionMatchNames: async () => ["AE.A", "AE.B"], createVideoTransition: async (name) => ({ name }) },
        AddTransitionOptions: function () {
            const self = this;
            ["ApplyToStart", "Duration", "ForceSingleSided", "TransitionAlignment"].forEach((k) => { self["set" + k] = (v) => { self[k] = v && v.ticksNumber !== undefined ? v.ticksNumber : v; return self; }; });
        }
    };
    state.targets = { video: [true, true, true], audio: [] };
    state.saved = 0;
    const proj = {
        path: "C:\\p.prproj", save: async () => { state.saved++; return true; },
        getSequences: async () => [template, target],
        lockedAccess: (fn) => { locked = true; try { fn(); } finally { locked = false; } },
        executeTransaction: (fn, label) => { const list = []; fn({ addAction: (a) => { list.push(a); return true; } }); list.forEach((a) => a.run()); state.undo.push(label); return true; }
    };
    const ctx = vm.createContext({ HSLibrary: L, HSPrproj: Object.assign({}, X, { readTargets: (bytes, guid) => { assert.deepStrictEqual([bytes, guid], ["bytes", "e"]); if (!state.targets) throw new Error("x"); return state.targets; } }),
        HSFiles: { readPath: async () => "bytes" }, require: () => api, setTimeout });
    vm.runInContext(read("premiere/ppro.js") + "\nthis.HSPremiere = HSPremiere;", ctx);
    state.use = (trans, opts, extra) => {
        const r = readXml(project([seqOf([{ clips: TWO, trans }])]));
        return ctx.HSPremiere.insertItem({ project: proj, sequence: target, ticksPerFrame: TPF }, Object.assign({ id: "iteste1", name: "Zoom" }, extra), "x", opts || {},
            { transitions: r.transitions, fileClips: r.clips }, () => {});
    };
    return state;
}
const CUT = { start: 60, end: 140, align: 40, match: "AE.A", name: "A" }, HEAD = { start: 0, end: 30, out: false, match: "AE.B", name: "B" };
const asyncTests = [];
function testAsync(name, fn) { asyncTests.push([name, fn]); }

testAsync("colar: todas numa transação, com faixa e lugar certos", async () => {
    const p = fakePremiere(() => false);
    p.targets.video = [false, true, false];
    const r = await p.use([CUT, HEAD]);
    assert.strictEqual(p.saved, 1);
    assert.deepStrictEqual(Array.from(r.tracks.used), ["V2"]);
    assert.strictEqual(p.undo.length, 2);
    assert.deepStrictEqual([r.transitions.added, r.transitions.steps, r.transitions.problems.length], [2, 1, 0]);
    assert.deepStrictEqual(p.added.map((x) => [x.name, x.at, x.track, x.o.ApplyToStart, x.o.ForceSingleSided, x.o.Duration, x.o.TransitionAlignment]),
        [["AE.A", 1100, 1, true, false, 80, 0.5], ["AE.B", 1000, 1, true, true, 30, undefined]]);
});
testAsync("colar: uma recusada não derruba as outras; não instalada é informada", async () => {
    const p = fakePremiere((name) => name === "AE.B");
    const r = await p.use([CUT, HEAD, { start: 180, end: 200, align: 20, in: false, match: "AE.Z", name: "Z" }]);
    assert.deepStrictEqual([r.transitions.added, r.transitions.steps], [1, 1]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r.transitions.problems)), [{ why: "missing", names: ["Z"] }, { why: "refused", names: ["B"] }]);
});
testAsync("colar: alinhamento em fração, arredondado só se for recusado", async () => {
    const odd = Object.assign({}, CUT, { start: 76, end: 156, align: 24 });   // 0.3
    let p = fakePremiere(() => false);
    await p.use([odd]);
    assert.strictEqual(p.added[0].o.TransitionAlignment, 0.3);
    p = fakePremiere((name, o) => o.TransitionAlignment === 0.3);
    const r = await p.use([odd, HEAD]);
    assert.deepStrictEqual([r.transitions.added, r.transitions.steps, p.added[0].o.TransitionAlignment], [2, 1, 0.5]);
});
testAsync("colar: Inserir", async () => {
    const p = fakePremiere(() => false);
    const r = await p.use([CUT], { insert: true });
    assert.strictEqual(r.transitions.added, 1);
});
testAsync("colar: faixas selecionadas, faixa pelo nome e leitura que falha", async () => {
    let p = fakePremiere(() => false);
    let r = await p.use([CUT]);   // todas selecionadas
    assert.deepStrictEqual([p.added[0].track, r.tracks.used.length, r.tracks.unread], [0, 0, false]);
    p = fakePremiere(() => false); p.targets = null;
    r = await p.use([CUT]);
    assert.deepStrictEqual([p.added[0].track, r.tracks.unread], [0, true]);
    // com a faixa do item pelo nome, nem salva o projeto; se ela não existe, vale a selecionada
    p = fakePremiere(() => false); p.targets.video = [false, true, false];
    r = await p.use([CUT], {}, { videoTrack: "f3" });
    assert.deepStrictEqual([p.added[0].track, p.saved], [2, 0]);
    r = await p.use([CUT], {}, { videoTrack: "nada" });
    assert.deepStrictEqual([p.added[1].track, p.saved, Array.from(r.missingTracks)], [1, 1, ["nada"]]);
});
// salvar guarda a sequência no projeto: usar logo depois não importa nada (a importação de um item
// recém-salvo travou o Premiere de verdade)
testAsync("salvar: a sequência fica na pasta e o uso seguinte não importa", async () => {
    const run = async (libEmpty) => {
        const st = { imports: 0, deleted: 0, moved: [], sets: 0 }, T = (n) => ({ ticksNumber: Number(n) });
        const clip = { getName: async () => "c", getTrackIndex: async () => 0, getStartTime: async () => T(0), getEndTime: async () => T(100) };
        const seq = (name, guid, items) => ({ name, guid, getVideoTrackCount: async () => 1, getVideoTrack: async () => ({ getTrackItems: () => items }), getAudioTrackCount: async () => 0,
            getPlayerPosition: async () => T(0), getInPoint: async () => T(0), getOutPoint: async () => T(0), createSetInPointAction: () => () => {}, createSetOutPointAction: () => () => {} });
        const main = seq("Edição", "e", [clip]), sub = seq("Edição Sub", "s", [clip]), all = [main];
        main.getSelection = async () => ({ getTrackItems: async () => [clip] });
        main.createSubsequence = async () => { all.push(sub); st.active = sub; return sub; };   // pior caso: a nova fica aberta
        sub.getProjectItem = async () => ({ createSetNameAction: (n) => () => { sub.name = n; } });
        const bin = { name: "Helmet Select", getItems: async () => [] };
        const project = { path: "C:\\p.prproj", save: async () => true, getSequences: async () => all.slice(), importSequences: async () => { st.imports++; return false; },
            getActiveSequence: async () => st.active || main, setActiveSequence: async (q) => { st.sets++; st.active = q; return true; },
            deleteSequence: async (q) => { st.deleted++; all.splice(all.indexOf(q), 1); return true; },
            getRootItem: async () => ({ getItems: async () => [bin], createMoveItemAction: (pi, to) => () => st.moved.push(to.name) }),
            lockedAccess: (fn) => fn(), executeTransaction: (fn) => { const l = []; fn({ addAction: (a) => { l.push(a); return true; } }); l.forEach((a) => a()); return true; } };
        const lib = { save: async () => true, close: async () => true, importSequences: async () => true, getSequences: async () => (libEmpty ? [] : [{ name: sub.name, guid: "g-lib" }]) };
        const api = { TickTime: { createWithTicks: T }, FolderItem: { cast: (x) => x }, Markers: { getMarkers: async () => ({ createAddMarkerAction: () => () => {} }) },
            Project: { createProject: async () => lib }, CloseProjectOptions: function () { this.setPromptIfDirty = () => this; } };
        const c = vm.createContext({ HSLibrary: L, HSPrproj: X, HSFiles: {}, require: () => api, setTimeout: (f) => setTimeout(f, 0) });
        vm.runInContext(read("premiere/ppro.js") + "\nthis.HSPremiere = HSPremiere;", c);
        const pctx = { project, sequence: main, ticksPerFrame: 1 }, item = { id: "inovo1", name: "Novo" };
        try { st.data = await c.HSPremiere.saveSelection(pctx, item, "C:\\i.prproj", () => {}, null); } catch (e) { st.error = e.message; }
        try { st.tpl = await c.HSPremiere._util.prepareTemplate(pctx, Object.assign({ sequenceId: "g-lib" }, item), "x", () => {}); } catch (e) { st.useError = e.message; }
        return Object.assign(st, { sub, main });
    };
    let s = await run(false);
    assert.deepStrictEqual([s.error, s.useError, s.data.sequenceId, s.data.binned, s.deleted, s.imports], [undefined, undefined, "g-lib", true, 0, 0]);
    assert.deepStrictEqual(s.moved, ["Helmet Select"]);
    assert.ok(s.tpl.seq === s.sub && s.tpl.imported === false);
    assert.ok(s.active === s.main && s.sets === 1);   // volta para a sequência da pessoa
    // salvar falhou: a sequência sai do projeto, e a importação recusada dá o aviso certo
    s = await run(true);
    assert.match(s.error, /ficou vazio/);
    assert.deepStrictEqual([s.deleted, s.moved.length, s.imports], [1, 0, 1]);
    assert.match(s.useError, /não conseguiu importar/);
});
// Sequência inteira: um Premiere de mentira com foco, área de transferência e a regra de faixas do
// Colar vista no Premiere de verdade (a mais baixa selecionada; sem nenhuma, as do item).
function fakePaste(o) {
    o = Object.assign({ focused: true, targets: [false, true, false], start: 0, mark: null, refuse: "" }, o);
    const T = (n) => ({ ticksNumber: Number(n) }), st = { keys: [], closed: 0, board: null };
    const clip = (track, start, end) => ({ track, getName: async () => "c", getTrackIndex: async () => track, getStartTime: async () => T(start), getEndTime: async () => T(end), start, end });
    const seq = (name, guid, clips, at) => {
        const s = { name, guid, clips, at, sel: [] };
        return Object.assign(s, { getVideoTrackCount: async () => 3, getVideoTrack: async (i) => ({ getTrackItems: () => s.clips.filter((c) => c.track === i) }), getAudioTrackCount: async () => 0,
            getPlayerPosition: async () => T(s.at), setPlayerPosition: async (t) => { s.at = t.ticksNumber; return true; },
            clearSelection: async () => { s.sel = []; return true; }, getSelection: async () => ({ getTrackItems: async () => s.sel }) });
    };
    const tpl = seq("HS · Zoom · #iteste1", "t", [clip(1, o.start, o.start + 100), clip(1, o.start + 100, o.start + 150)], 0);
    const mine = seq("Edição", "e", [clip(0, 0, 5000)], 1000);
    let active = mine;
    const project = { path: "p", save: async () => true, getSequences: async () => [mine, tpl], getActiveSequence: async () => active,
        openSequence: async () => true, setActiveSequence: async (s) => { active = s; return true; }, closeSequence: async (s) => { st.closed++; if (active === s) active = mine; return true; } };
    const press = async (key) => {
        st.keys.push(key + "@" + active.guid);
        if (o.refuse === key) return { ok: false, why: "front" };
        if (key === "focus") { if (o.focused) active = active === tpl ? mine : tpl; o.focused = o.deaf ? false : true; return { ok: true }; }
        if (!o.focused) return { ok: true };
        if (key === "all") active.sel = active.clips.slice();
        if (key === "copy") st.board = active.sel.slice();
        if (key === "overwrite" || key === "insert") {
            const first = Math.min(...st.board.map((c) => c.start)), low = Math.min(...st.board.map((c) => c.track)), to = o.targets.indexOf(true);
            st.board.forEach((c) => active.clips.push(clip(to < 0 ? c.track : c.track - low + to, c.start - first + active.at, c.end - first + active.at)));
            active.at += 150;
        }
        return { ok: true };
    };
    const api = { TickTime: { createWithTicks: T }, Markers: { getMarkers: async () => ({ getMarkers: () => [] }) } };
    const c = vm.createContext({ HSLibrary: L, HSPrproj: Object.assign({}, X, { readTargets: () => ({ video: o.targets, audio: [] }) }), HSFiles: { readPath: async () => "b" }, require: () => api, setTimeout: (f) => setTimeout(f, 0) });
    vm.runInContext(read("premiere/ppro.js") + "\nthis.HSPremiere = HSPremiere;", c);
    const go = (opts, noHelper) => c.HSPremiere.pasteWhole({ project, sequence: mine, ticksPerFrame: 10 }, { id: "iteste1", name: "Zoom" }, "x", opts || {}, noHelper ? null : press, () => {});
    return { st, mine, tpl, go, active: () => active, pasted: () => mine.clips.slice(1).map((c) => [c.track, c.start, c.end]) };
}
testAsync("sequência inteira: copia do item, cola na sua e fecha a aba", async () => {
    let p = fakePaste({ start: 300 });
    let r = await p.go();
    assert.deepStrictEqual(p.st.keys, ["all@t", "copy@t", "overwrite@e"]);
    assert.deepStrictEqual([r.done, r.match, Array.from(r.used)], [true, true, ["V2"]]);
    assert.deepStrictEqual(p.pasted().map((x) => x[0]), [1, 1]);
    assert.deepStrictEqual([p.st.closed, p.active() === p.mine], [1, true]);
    // nenhuma selecionada: fica na faixa salva; Inserir usa a outra tecla
    p = fakePaste({ targets: [false, false, false] });
    r = await p.go({ insert: true });
    assert.deepStrictEqual([p.st.keys[2], r.match, r.used.length, p.pasted()[0][0]], ["insert@e", true, 0, 1]);
});
testAsync("sequência inteira: timeline fora de foco usa Shift+3 e nunca cola na sequência do item", async () => {
    const p = fakePaste({ focused: false });
    const r = await p.go();
    assert.deepStrictEqual(p.st.keys, ["all@t", "focus@t", "all@t", "copy@t", "overwrite@e"]);
    assert.deepStrictEqual([r.match, p.tpl.clips.length], [true, 2]);
});
testAsync("sequência inteira: todas selecionadas, tecla recusada ou sem efeito não mexem na timeline", async () => {
    let p = fakePaste({ targets: [true, true, true] });
    await assert.rejects(p.go(), /todas as faixas selecionadas/);
    assert.strictEqual(p.st.keys.length, 0);
    for (const o of [{ refuse: "all" }, { refuse: "copy" }, { refuse: "overwrite" }, { focused: false, deaf: true }]) {
        p = fakePaste(o);
        const r = await p.go();
        assert.deepStrictEqual([r.done, r.why, p.pasted().length, p.mine.at, p.active() === p.mine], [false, o.refuse ? "front" : "nochange", 0, 1000, true]);
    }
    p = fakePaste({});   // sem o Hotkeys: só abre a sequência do item
    const r = await p.go({}, true);
    assert.deepStrictEqual([r.done, p.st.keys.length, p.active() === p.tpl], [false, 0, true]);
});
testAsync("biblioteca: arquivo que falta, que não abre e danificado são coisas diferentes", async () => {
    const ctx = vm.createContext({ require: () => ({}) });
    vm.runInContext(read("premiere/files.js") + "\nthis.HSFiles = HSFiles;", ctx);
    const folder = (list) => ({ getEntries: async () => list });
    const file = (fn) => ({ name: "Biblioteca.json", isFolder: false, read: fn });
    const get = (list) => ctx.HSFiles.readText(folder(list), "biblioteca.json");
    assert.strictEqual(await get([]), null);
    assert.strictEqual(await get([file(async () => "")]), "");
    await assert.rejects(get([file(async () => { throw new Error("offline"); })]), /Não consegui ler/);
    assert.deepStrictEqual(["", "{lixo", "[]", "{}", L.stringify(L.empty("Geral"))].map(L.isLibraryText), [false, false, false, false, true]);
});
testAsync("leitura binária: cache por data e tamanho", async () => {
    let meta = { size: 3, dateModified: new Date(1) }, reads = 0;
    const entry = { getMetadata: async () => meta, read: async (o) => { assert.strictEqual(o.format, "bin"); reads++; return new Uint8Array([1, 2, 3]).buffer; } };
    const uxp = { storage: { formats: { binary: "bin" }, localFileSystem: { getEntryWithUrl: async (u) => { if (/nada/.test(u)) throw new Error("x"); return entry; } } } };
    const ctx = vm.createContext({ require: () => uxp, Uint8Array });
    vm.runInContext(read("premiere/files.js") + "\nthis.HSFiles = HSFiles;", ctx);
    const get = () => ctx.HSFiles.readParsed("C:\\a.prproj", (b) => b.length);
    assert.strictEqual(await get(), 3);
    await get();
    assert.strictEqual(reads, 1);
    meta = { size: 3, dateModified: new Date(2) };
    await get();
    assert.strictEqual(reads, 2);
    await assert.rejects(ctx.HSFiles.readParsed("C:\\nada.prproj", () => 0), /Não achei/);
});

(async () => {
    for (const [name, fn] of asyncTests) {
        try { await fn(); passed++; }
        catch (e) { failed++; console.log("FALHOU: " + name + "\n   " + (e && e.message)); }
    }
    console.log(passed + " ok, " + failed + " falha(s)");
    process.exit(failed ? 1 : 0);
})();
