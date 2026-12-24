// premiere/files.js — Helmet Select
// Arquivos e pastas pelo UXP (require("uxp").storage.localFileSystem):
//   getFolder()                     escolher pasta (janela do Windows)
//   createPersistentToken / getEntryForPersistentToken   lembrar a pasta escolhida
//   getEntryWithUrl("file:/C:/...") abrir um arquivo qualquer pelo caminho (precisa de
//                                   "localFileSystem": "fullAccess" no manifest)
//   File.read({ format: formats.binary }) -> ArrayBuffer; Entry.getMetadata() -> { size, dateModified }
//   Entry.copyTo(pasta, { overwrite }), Folder.getEntries / getEntry / createFolder / createFile
var HSFiles = (function () {
    "use strict";

    function lfs() { return require("uxp").storage.localFileSystem; }

    function join(folder, name) {
        var base = typeof folder === "string" ? folder : folder.nativePath;
        return String(base).replace(/[\\\/]+$/, "") + "\\" + name;
    }

    // Pasta "name" dentro de "parent"; cria se não existir.
    async function sub(parent, name) {
        var e = null;
        try { e = await parent.getEntry(name); } catch (err) { e = null; }
        if (e && e.isFolder) return e;
        return await parent.createFolder(name);
    }

    async function child(parent, name) {
        try { return await parent.getEntry(name); } catch (e) { return null; }
    }

    // Arquivo ou pasta pelo caminho completo do Windows. null se não existir (ou sem permissão).
    async function entryAt(path) {
        var p = String(path || "").replace(/\\/g, "/").replace(/^\/+/, "");
        if (!p) return null;
        var tries = ["file:/" + p, "file:///" + p, "file:/" + encodeURI(p)];
        for (var i = 0; i < tries.length; i++) {
            try {
                var e = await lfs().getEntryWithUrl(tries[i]);
                if (e) return e;
            } catch (err) { /* tenta o próximo formato */ }
        }
        return null;
    }

    // Texto de um arquivo; null se ele não existe. Existe mas não abre (nuvem fora do ar, arquivo em
    // uso) é erro: quem chama não pode confundir com "ainda não existe" e gravar por cima.
    async function readText(folder, name) {
        var list = (await folder.getEntries()) || [];
        var f = list.filter(function (e) { return !e.isFolder && String(e.name).toLowerCase() === name.toLowerCase(); })[0];
        if (!f) return null;
        try { return String(await f.read()); }
        catch (e) { throw new Error("Não consegui ler o arquivo da biblioteca ou do perfil. Confira se a pasta está disponível e tente de novo."); }
    }

    async function writeText(folder, name, text) {
        var f = await folder.createFile(name, { overwrite: true });
        await f.write(text);
    }

    async function readBytes(entry) {
        return new Uint8Array(await entry.read({ format: require("uxp").storage.formats.binary }));
    }

    // fn(bytes) de um arquivo, guardando o resultado enquanto ele não mudar (caminho + data de
    // modificação + tamanho). Sem esses dados, lê toda vez.
    var parsed = {};
    async function readParsed(path, fn) {
        var entry = await entryAt(path);
        if (!entry || entry.isFolder) throw new Error("Não achei o arquivo do item.");
        var stamp = "";
        try {
            var m = await entry.getMetadata();
            var time = Number(new Date(m.dateModified));
            if (time > 0 && m.size !== undefined) stamp = time + "|" + m.size;
        } catch (e) { stamp = ""; }
        var key = String(path).toLowerCase();
        if (stamp && parsed[key] && parsed[key].stamp === stamp) return parsed[key].value;
        var value = fn(await readBytes(entry));
        if (stamp) parsed[key] = { stamp: stamp, value: value };
        return value;
    }

    // Bytes de um arquivo pelo caminho, sem guardar nada (o projeto aberto muda a cada salvamento).
    async function readPath(path) {
        var entry = await entryAt(String(path || "").replace(/^\\\\\?\\/, ""));
        if (!entry || entry.isFolder) throw new Error("Não achei o arquivo do projeto.");
        return await readBytes(entry);
    }

    async function copyFile(entry, destFolder) {
        await entry.copyTo(destFolder, { overwrite: true });
        return join(destFolder, entry.name);
    }

    // Copia a pasta inteira (com subpastas) para dentro de destParent, com o nome "name".
    // keepExisting: arquivo que já existe no destino fica como está (ele pode estar em uso pelo
    // Premiere, e sobrescrever daria "resource busy or locked").
    async function copyFolder(src, destParent, name, onFile, keepExisting) {
        var dest = await sub(destParent, name || src.name);
        var list = (await src.getEntries()) || [];
        for (var i = 0; i < list.length; i++) {
            var e = list[i];
            if (e.isFolder) { await copyFolder(e, dest, e.name, onFile, keepExisting); continue; }
            if (keepExisting && await child(dest, e.name)) { if (onFile) onFile(e.name, true); continue; }
            if (onFile) onFile(e.name, false);
            await e.copyTo(dest, { overwrite: true });
        }
        return dest;
    }

    async function isEmpty(folder) {
        try { return !((await folder.getEntries()) || []).length; } catch (e) { return false; }
    }

    // ---------- pasta escolhida pelo usuário ----------
    async function pickFolder() {
        return await lfs().getFolder();
    }
    async function tokenFor(folder) {
        return await lfs().createPersistentToken(folder);
    }
    // O token continua devolvendo a pasta mesmo depois que ela foi apagada; por isso confere
    // se dá para listar o conteúdo (pasta apagada dá "no such file or directory").
    async function folderExists(folder) {
        if (!folder || !folder.isFolder) return false;
        try { await folder.getEntries(); return true; } catch (err) { return false; }
    }
    async function folderFromToken(token) {
        if (!token) return null;
        try {
            var e = await lfs().getEntryForPersistentToken(token);
            return (await folderExists(e)) ? e : null;
        } catch (err) { return null; }
    }
    async function dataFolder() {
        return await lfs().getDataFolder();
    }

    return {
        join: join,
        sub: sub,
        child: child,
        entryAt: entryAt,
        readText: readText,
        writeText: writeText,
        readParsed: readParsed,
        readPath: readPath,
        copyFile: copyFile,
        copyFolder: copyFolder,
        isEmpty: isEmpty,
        pickFolder: pickFolder,
        tokenFor: tokenFor,
        folderExists: folderExists,
        folderFromToken: folderFromToken,
        dataFolder: dataFolder
    };
})();
