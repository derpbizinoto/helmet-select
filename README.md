# Helmet Select — Premiere Pro panel

**English** · [Português](README.pt-BR.md)

Version **1.2.0** · **Premiere Pro 26.5 or later on Windows** · UXP panel. What changed is in [CHANGELOG.md](CHANGELOG.md) (Portuguese).

A library of timeline selections you can reuse. Select clips in the timeline, click **Save selection**, and the clips come back later at the playhead with one click, with their effects and keyframes. Titles, adjustment layers, sound effects and lower thirds you build once can be used in every project.

Free and open source ([MIT license](LICENSE)).

<img src="docs/screenshots/en/painel.png" alt="Helmet Select panel" width="420">

**[⬇ Download the latest version](https://github.com/derpbizinoto/helmet-select/releases/latest)**: Premiere Pro on Windows.

---

## What it does

- **Save selection:** the selected clips become an item in the library, with effects, keyframes and the position of each clip. The playhead marks the item's start point.
- **Use an item:** click it and it goes in at the playhead. Keys **1 to 9** call the items with a shortcut while the panel is focused.
- **Shortcuts anywhere:** with the small **Helmet Select Hotkeys** program (it comes in the package), **Ctrl+Alt+1 to 9** work with Premiere in front, without clicking the panel. A Stream Deck can use them with a Hotkey action.
- **When using an item:**
  - **Overwrite** or **Insert (push)**. Insert pushes every track, so nothing goes out of sync.
  - **Selected tracks:** the item goes in from the lowest video and audio tracks selected in the timeline, or on a target track by name set per item. With all or none selected, it stays on the tracks it was saved on.
  - **Fit to the next cut:** the item ends at the next cut in the timeline.
  - **On each selected clip:** the item goes in at every selected clip.
  - **Effects only (experimental):** copies only the item's effects onto the selected clips. Bezier keyframes are baked into linear ones that play the same motion.
- **Select several:** mark many items and delete them at once.
- **Open the items folder:** opens it in Explorer (Premiere asks for permission the first time).
- **Clean the items folder / Empty the trash:** deleted items go to the Helmet Select trash. The first button moves leftovers no item uses (for example media that was in use when its item was deleted) to the trash; the second deletes the trash for good.
- **Transitions:** see [Transitions](#transitions).
- **Profiles:** separate libraries (for example, one per client), with export and import to share them.
- **Library folder:** you choose where the library lives (it can be a synced cloud folder). The media can be referenced or copied into the library, so it travels with it.
- **English or Portuguese:** **Language / Idioma** toggle.

## Requirements

- **Premiere Pro 26.5 or newer** on Windows.
- For the hotkeys program: Windows 10 or 11 (it uses .NET Framework 4.8, which comes with Windows).
- To load the panel during development: **UXP Developer Tool 2.2 or newer** (free, from Creative Cloud).
- To run the automated tests: **Node.js** and the **.NET SDK**.

## Install

1. Download `HelmetSelect-<version>.zip` from the [releases page](https://github.com/derpbizinoto/helmet-select/releases/latest) and extract it.
2. Close Premiere.
3. Double-click `HelmetSelect-<version>.ccx`. The Creative Cloud app opens and installs the panel.
4. Optional, for Ctrl+Alt+1 to 9: double-click **`instalar-hotkeys.bat`**. No administrator needed. It copies **Helmet Select Hotkeys** to `%LocalAppData%\Programs\Helmet Select Hotkeys`, adds it to the Start menu and opens it.
5. Open Premiere and go to **Window › UXP Plugins › Helmet Select**.

Windows may show "Windows protected your PC" when the hotkeys program opens for the first time. Click **More info › Run anyway**. It shows up because the program isn't signed yet.

**Updating:** do the same with the new version's `.ccx` (and `instalar-hotkeys.bat`). Your library is kept: it lives in another folder.

**Removing:** remove the panel in the plugins area of the Creative Cloud app. Run `desinstalar-hotkeys.bat` to remove the hotkeys program, its Start menu shortcut and the start-with-Windows entry. Your library is kept.

## Helmet Select Hotkeys

A small program (about 45 KB) that stays near the clock.

- With **Premiere Pro** in front, it catches **Ctrl+Alt+1 to 9** and sends the number to the panel. In any other program the keys work as usual.
- The link is a WebSocket on `127.0.0.1:8787`. Nothing leaves your computer.
- When an item goes in as a Whole sequence, it presses Premiere's copy and paste keys for you (**Ctrl+A**, **Ctrl+C** and **Ctrl+V** or **Ctrl+Shift+V**, and sometimes **Shift+3** to focus the timeline), only with Premiere in front. It uses the default shortcuts.
- The panel connects by itself (it tries every 5 seconds). Its Log shows "Helmet Select Hotkeys connected".
- Menu (right-click the icon): turn the hotkeys off or on, **Start with Windows**, **Language / Idioma**, **How it works**, **Open the log folder**, **Exit**.
- Settings and log: `%LocalAppData%\Helmet Select Hotkeys`.
- It uses .NET Framework 4.8, which comes with Windows 10 and 11, so there's nothing else to install.

**Limits:**

- While the hotkeys are on, Ctrl+Alt+1 to 9 don't reach Premiere.
- On keyboards where AltGr types symbols (ABNT2, for example), AltGr counts as Ctrl+Alt.

## Transitions

Premiere's panel API can't read the transitions of a clip, and it can't set the controls of a transition it creates. So the panel reads the video transitions from the item's file (`.prproj`, read only) and recreates them on the pasted clips: which one, where, length and alignment. Items saved with earlier versions work without saving them again.

The paste mode is chosen per item in **Edit**:

- **Automatic** (recommended, the default): pastes clip by clip and recreates the transitions. If the item has an audio transition or one with custom settings, which the panel can't recreate, it **asks before pasting**: add it without them or add the Whole sequence.
  - On each selected clip, Fit to the next cut and track by name don't apply in Whole sequence. The box says so when one of them is in use.
  - To skip the question for an item, choose Clip by clip or Whole sequence for it.
  - When there's no way to tell whether a transition is customized, it goes in with its default settings, and the Log records it.
- **Clip by clip:** always recreates the transitions, with their default settings.
- **Whole sequence:** the panel opens the item's sequence, copies everything, goes back to yours and pastes at the playhead, with the **Overwrite** or **Insert** chosen in the panel. The clips come loose, with their transitions (video and audio) and all their settings. Only the tracks that have clips in the item are touched.
  - **Helmet Select Hotkeys** 1.2.0 or later must be open: it presses the keys. Without it, the panel opens the item's sequence and says what to press. Don't touch the keyboard or mouse while the item goes in (a few seconds).
  - The destination follows the tracks selected in the timeline, as in Clip by clip. One exception: with **all** of them selected, Premiere would paste on V1. If the item wasn't saved on V1, the panel doesn't paste and asks you to leave only the destination track selected, or none.
  - Whatever was copied in Premiere is replaced by the item.

**Which transitions the panel can check:** for now, Cross Dissolve, Roll, Glitch and VHS Damage (the `AE.AE_Impact_…` ones). The others are pasted the same way, but count as "can't tell" unless they have a clear sign (keyframes, a border or reverse). To add one, see the comment on the `STANDARD` table in `plugin/core/prproj.js`.

## Other limits

- The API can't tell which tracks are selected; only the saved project can. So the panel **saves your project** each time an item is pasted (except in Clip by clip when the item has target tracks by name). In very large projects this takes a little longer.
- Video and audio come in **unlinked**. The API has no way to link them. The pasted clips stay selected, so **Ctrl+L** links them.
- Audio transitions aren't recreated: the API has no way to do it. Only Whole sequence can bring them; in Automatic, the panel asks before pasting.
- Lumetri curves, LUTs and other "blob" settings can't be read by the API. **Effects only** skips them, but pasting the clips carries everything.
- Saving an item keeps its sequence in the **Helmet Select** bin of the project. The first time an item is used in another project it is imported, so it takes a little longer, and undoing it takes one more Ctrl+Z.
- The clips and the transitions are separate Ctrl+Z steps. The panel says how many there are.

## Privacy

- The panel doesn't connect to the internet.
- The only connection is the local one to Helmet Select Hotkeys (`ws://localhost:8787`).
- Your library stays in the folder you choose.

## Load during development (UXP Developer Tool)

Once:

1. In the **Creative Cloud** app, go to **All apps**, search for **UXP Developer Tools** and click **Install**.
2. Open the **UXP Developer Tool**. The first time it asks to enable developer mode: click **Enable** (needs administrator rights).
3. In Premiere, go to **Settings › Plugins**, check **Enable developer mode** and restart Premiere.

Every time:

1. Open Premiere and a project.
2. In the UXP Developer Tool, click **Add Plugin** and choose `plugin\manifest.json` from this folder (first time only).
3. On the Helmet Select row, click **••• › Load** (or **Load & Watch**, which reloads when the code changes).
4. The panel opens in Premiere. If you close it, reopen it from **Window › UXP Plugins › Helmet Select**.
5. If `manifest.json` changes, click **Unload** and then **Load** again.
6. **Debug** opens the panel console.

## Hotkeys program from source

`atalhos/` is the program (C#, .NET Framework 4.8, built with the .NET SDK):

```powershell
dotnet build atalhos -c Release
```

## Package (.ccx)

- **Script:** in the project folder, run
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\empacotar.ps1
  ```
  It builds the hotkeys program, runs every test, checks the versions and creates `dist\HelmetSelect-<version>.ccx` plus a `.zip` with the .ccx, the hotkeys program and its installer, license, readmes and changelog.
- **UXP Developer Tool:** on the plugin row, **••• › Package**, then choose a folder.

## Automated tests

```powershell
node tests\run-tests.js
dotnet run --project atalhos-testes
```

The first covers the part of the panel that doesn't depend on Premiere (`plugin\core\`): the library, profiles and packages, selected tracks, transitions, fit to the cut, the effect values and baked keyframes, the hotkeys messages and the translations. The second covers the hotkeys program (key filter, messages, settings). They don't replace testing inside Premiere.

## Code layout

| Folder | Contents |
|---|---|
| `plugin/core/` | Pure logic (library, positions, effect values, reading transitions from the `.prproj`). No Premiere calls; tested with Node. |
| `plugin/premiere/` | The layer that reads the timeline and pastes items (`ppro.js`), copies effects (`effects.js`) and handles files (`files.js`). |
| `plugin/vendor/` | [fflate](https://github.com/101arrowz/fflate) 0.8.4, to open the gzip of the `.prproj`. |
| `plugin/ui/` | The panel. |
| `plugin/strings/` | All interface text (Portuguese and English). |
| `atalhos/` | Helmet Select Hotkeys (C#). |
| `atalhos-testes/` | Tests for the hotkeys program. |

## Language

The panel opens in English. Switch it in **Language / Idioma**; the choice is remembered. The hotkeys program has the same option in its menu.

## License

[MIT](LICENSE). The Roboto and Geo fonts are under the SIL Open Font License (`plugin/fonts/*-OFL.txt`). The fflate library is under the MIT license (`plugin/vendor/fflate-LICENSE.txt`).
