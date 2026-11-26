// tests/run-tests.js — testes automáticos do Helmet Select (fora do Premiere)
// Uso (na pasta helmet-select):  node tests/run-tests.js
// Confere: todos os .js do plugin abrem sem erro de sintaxe, o manifest é JSON válido, os
// ids usados no painel existem no index.html, todas as traduções são usadas, e as contas do
// core/library.js e do core/recipe.js.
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
["core/version.js", "core/recipe.js", "core/library.js", "strings/i18n.js", "premiere/files.js", "premiere/ppro.js", "premiere/effects.js", "ui/panel.js"].forEach((f) => {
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
    ["core/library.js", "premiere/ppro.js", "premiere/effects.js", "premiere/files.js", "ui/panel.js"].forEach((f) => {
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
    ["core/library.js", "premiere/ppro.js", "premiere/effects.js"].forEach((f) => {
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
test("grupo aleatório: criar, membros, mover, apagar", () => {
    let lib = L.parse(JSON.stringify({ profiles: [{ id: "p", name: "G" }, { id: "q", name: "H" }],
        items: [{ id: "a", name: "A", file: "a.prproj", profileId: "p" }, { id: "b", name: "B", file: "b.prproj", profileId: "p" }] }), "G");
    lib = L.addGroup(lib, "Whoosh", "p");
    const g = lib.items.filter(L.isRandom)[0];
    assert.strictEqual(g.file, "");
    lib = L.updateItem(lib, "a", { group: g.id });
    lib = L.updateItem(lib, "b", { group: g.id });
    assert.deepStrictEqual(L.groupMembers(lib, g.id).map((x) => x.id), ["a", "b"]);
    // grupo sobrevive a salvar e abrir
    lib = L.parse(L.stringify(lib), "G");
    assert.strictEqual(L.groupMembers(lib, g.id).length, 2);
    assert.throws(() => L.updateItem(lib, g.id, { group: g.id }));
    assert.throws(() => L.updateItem(lib, g.id, { profileId: "q" }));
    // mudar de perfil tira do grupo
    const moved = L.updateItem(lib, "a", { profileId: "q" });
    assert.strictEqual(L.itemById(moved, "a").group, "");
    assert.throws(() => L.updateItem(moved, "a", { group: g.id }));
    // apagar o grupo solta os itens
    const gone = L.removeItem(lib, g.id);
    assert.strictEqual(L.itemById(gone, "b").group, "");
    // grupo que não existe é descartado na leitura
    const bad = L.parse(JSON.stringify({ profiles: [{ id: "p", name: "G" }], items: [{ id: "a", name: "A", file: "a.prproj", profileId: "p", group: "zzz" }] }), "G");
    assert.strictEqual(bad.items[0].group, "");
});
test("sorteio não repete o último", () => {
    const m = [{ id: "a" }, { id: "b" }, { id: "c" }];
    for (let i = 0; i < 20; i++) assert.notStrictEqual(L.pickRandom(m, "b").id, "b");
    assert.strictEqual(L.pickRandom([{ id: "a" }], "a").id, "a");
    assert.strictEqual(L.pickRandom([], "a"), null);
    assert.strictEqual(L.pickRandom(m, "", () => 0.999).id, "c");
});
test("exportar e importar com grupo", () => {
    let lib = L.parse(JSON.stringify({ profiles: [{ id: "p", name: "G" }], items: [{ id: "a", name: "A", file: "a.prproj", profileId: "p" }] }), "G");
    lib = L.addGroup(lib, "R", "p");
    const gid = lib.items.filter(L.isRandom)[0].id;
    lib = L.updateItem(lib, "a", { group: gid });
    const pkg = L.parsePackage(JSON.stringify(L.exportProfile(lib, "p")));
    const empty = L.parse("", "X");
    const r = L.importPackage(empty, pkg);
    assert.strictEqual(r.added.length, 2);
    assert.strictEqual(L.itemById(r.lib, "a").group, gid);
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

test("transição: padrão, leitura defensiva e Editar", () => {
    let lib = L.empty("Geral");
    const pid = lib.currentProfile;
    lib = L.addItem(lib, L.newItem(lib, "a", pid));
    const it = lib.items[lib.items.length - 1];
    assert.deepStrictEqual(it.transition, { matchName: "", frames: 15, where: "cuts", align: 0.5 });
    lib = L.updateItem(lib, it.id, { transition: { matchName: "AE.ADBE Cross Dissolve New", frames: 10, where: "edges", align: 1 } });
    assert.deepStrictEqual(L.itemById(lib, it.id).transition, { matchName: "AE.ADBE Cross Dissolve New", frames: 10, where: "edges", align: 1 });
    const alignOf = (v) => L.updateItem(lib, it.id, { transition: { matchName: "x", frames: 5, align: v } }).items.filter((x) => x.id === it.id)[0].transition.align;
    assert.strictEqual(alignOf("0"), 0);
    assert.strictEqual(alignOf(0.5), 0.5);
    assert.strictEqual(alignOf(3), 0.5);   // valores de teste da 0.3.7 voltam ao padrão
    assert.strictEqual(alignOf(-1), 0.5);
    assert.throws(() => L.updateItem(lib, it.id, { transition: { matchName: "x", frames: 0 } }), /1 a 600/);
    lib = L.addGroup(lib, "g", pid);
    const g = lib.items[lib.items.length - 1];
    assert.throws(() => L.updateItem(lib, g.id, { transition: { matchName: "x", frames: 5 } }), /grupo aleatório/);
    // leitura do arquivo: valores ruins viram o padrão
    const back = L.parse(JSON.stringify(Object.assign({}, lib, { items: lib.items.map((x) => x.id === it.id ? Object.assign({}, x, { transition: { matchName: 5, frames: 9999, where: "x" } }) : x) })));
    assert.deepStrictEqual(L.itemById(back, it.id).transition, { matchName: "5", frames: 15, where: "cuts", align: 0.5 });
    assert.deepStrictEqual(L.itemById(L.parse(JSON.stringify(lib)), it.id).transition.where, "edges");
});
test("sequência inteira por item", () => {
    let lib = L.empty("Geral");
    const pid = lib.currentProfile;
    lib = L.addItem(lib, L.newItem(lib, "a", pid));
    const it = lib.items[lib.items.length - 1];
    assert.strictEqual(it.whole, false);
    lib = L.updateItem(lib, it.id, { whole: true });
    assert.strictEqual(L.itemById(lib, it.id).whole, true);
    assert.strictEqual(L.itemById(L.parse(JSON.stringify(lib)), it.id).whole, true);
    lib = L.addGroup(lib, "g", pid);
    const g = lib.items[lib.items.length - 1];
    assert.throws(() => L.updateItem(lib, g.id, { whole: true }), /modo de colar/);
    assert.strictEqual(L.itemById(L.parse(JSON.stringify(lib)), g.id).whole, false);
});
test("mensagens do programa de atalhos", () => {
    assert.deepStrictEqual(L.parseHelperMessage('{"type":"hotkey","n":3}'), { type: "hotkey", n: 3 });
    assert.deepStrictEqual(L.parseHelperMessage('{"type":"hello","app":"Helmet Select Hotkeys","version":"0.4.0"}'), { type: "hello", version: "0.4.0" });
    assert.strictEqual(L.parseHelperMessage('{"type":"hotkey","n":0}'), null);
    assert.strictEqual(L.parseHelperMessage('{"type":"hotkey","n":10}'), null);
    assert.strictEqual(L.parseHelperMessage('{"type":"hotkey","n":2.5}'), null);
    assert.strictEqual(L.parseHelperMessage('{"type":"apagar"}'), null);
    assert.strictEqual(L.parseHelperMessage("lixo"), null);
});
test("transição: nome para mostrar", () => {
    assert.strictEqual(L.transitionLabel("AE.ADBE Cross Dissolve New"), "Cross Dissolve New");
    assert.strictEqual(L.transitionLabel("AE.Impact_Push"), "Impact Push");
    assert.strictEqual(L.transitionLabel(""), "");
});
test("transição: onde entra", () => {
    // V1: 0-10 e 10-20 encostados; V2: 5-15 sozinho; áudio não conta
    const clips = [
        { kind: "video", track: 0, start: 0, end: 10 },
        { kind: "video", track: 0, start: 10, end: 20 },
        { kind: "video", track: 1, start: 5, end: 15 },
        { kind: "audio", track: 0, start: 0, end: 20 }
    ];
    const key = (l) => l.map((x) => x.index + (x.toStart ? "<" : ">") + (x.single ? "1" : "2")).join(" ");
    assert.strictEqual(key(L.transitionSpots(clips, "cuts", 0)), "1<2");
    assert.strictEqual(key(L.transitionSpots(clips, "start", 0)), "0<1 2<1");
    assert.strictEqual(key(L.transitionSpots(clips, "end", 0)), "1>1 2>1");
    assert.strictEqual(key(L.transitionSpots(clips, "edges", 0)), "0<1 1>1 2<1 2>1");
    assert.strictEqual(key(L.transitionSpots(clips, "all", 0)), "0<1 1<2 1>1 2<1 2>1");
    // tolerância de um quadro
    assert.strictEqual(key(L.transitionSpots([{ kind: "video", track: 0, start: 0, end: 10 }, { kind: "video", track: 0, start: 11, end: 20 }], "cuts", 1)), "1<2");
});

// ---------- apagar vários e limpar a pasta de itens ----------
test("removeItems: vários de uma vez, grupo apagado solta os membros", () => {
    let lib = L.parse(JSON.stringify({ profiles: [{ id: "p", name: "G" }],
        items: [{ id: "a", name: "A", file: "a.prproj", profileId: "p" }, { id: "b", name: "B", file: "b.prproj", profileId: "p" },
                { id: "c", name: "C", file: "c.prproj", profileId: "p" }] }), "G");
    lib = L.addGroup(lib, "Grupo", "p");
    const g = lib.items.filter(L.isRandom)[0];
    lib = L.updateItem(lib, "c", { group: g.id });
    const r = L.removeItems(lib, ["a", g.id, "nao-existe"]);
    assert.deepStrictEqual(r.removedItems.map((it) => it.id).sort(), ["a", g.id].sort());
    assert.deepStrictEqual(r.lib.items.map((it) => it.id), ["b", "c"]);
    assert.strictEqual(L.itemById(r.lib, "c").group, "");
    assert.strictEqual(lib.items.length, 4, "a biblioteca original não muda");
});
test("orphanEntries: só o que nenhum item usa, de qualquer perfil", () => {
    const lib = L.parse(JSON.stringify({ profiles: [{ id: "p", name: "G" }, { id: "q", name: "H" }],
        items: [{ id: "a", name: "A", file: "A.prproj", profileId: "p", media: true },
                { id: "b", name: "B", file: "b.prproj", profileId: "q" }] }), "G");
    const names = ["a.prproj", "A_midia", "b.prproj", "b_midia", "velho.prproj", "velho_midia"];
    assert.deepStrictEqual(L.orphanEntries(lib, names), ["velho.prproj", "velho_midia"], "a pasta de mídia de um item que existe fica, por segurança");
    assert.deepStrictEqual(L.orphanEntries(lib, []), []);
});

console.log(passed + " ok, " + failed + " falha(s)");
process.exit(failed ? 1 : 0);
