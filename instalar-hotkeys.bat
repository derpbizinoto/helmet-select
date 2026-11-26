@echo off
rem Helmet Select Hotkeys: installs the small program that sends Ctrl+Alt+1 to 9 to the Helmet Select panel.
rem Instala o programinha que manda Ctrl+Alt+1 a 9 para o painel Helmet Select. No administrator / sem administrador.
setlocal
set "HERE=%~dp0"
set "APPDIR=%LOCALAPPDATA%\Programs\Helmet Select Hotkeys"
set "EXE=%HERE%HelmetSelectHotkeys.exe"
if not exist "%EXE%" set "EXE=%HERE%atalhos\bin\Release\net48\HelmetSelectHotkeys.exe"
if not exist "%EXE%" goto semexe

echo Helmet Select Hotkeys
echo.

rem closes a running copy, then copies to a fixed folder / fecha o que estiver aberto e copia para uma pasta fixa
taskkill /im HelmetSelectHotkeys.exe /f >nul 2>&1
if not exist "%APPDIR%" mkdir "%APPDIR%"
copy /y "%EXE%" "%APPDIR%\HelmetSelectHotkeys.exe" >nul
if errorlevel 1 goto erroexe
echo [ok] %APPDIR%

rem Start menu shortcut / atalho no Menu Iniciar
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Programs')+'\Helmet Select Hotkeys.lnk'); $s.TargetPath=$env:LOCALAPPDATA+'\Programs\Helmet Select Hotkeys\HelmetSelectHotkeys.exe'; $s.Description='Ctrl+Alt+1-9 in Premiere for Helmet Select'; $s.Save()" >nul 2>&1
if not errorlevel 1 echo [ok] Start menu / Menu Iniciar: Helmet Select Hotkeys

start "" "%APPDIR%\HelmetSelectHotkeys.exe"

echo.
echo Done. The program is running near the clock. To open it with Windows, use its menu: Start with Windows.
echo Pronto. O programinha esta aberto perto do relogio. Para abrir com o Windows, use o menu dele: Iniciar com o Windows.
echo.
pause
exit /b 0

:semexe
echo ERROR: HelmetSelectHotkeys.exe not found next to this file. Extract the whole .zip first.
echo ERRO: nao achei o HelmetSelectHotkeys.exe ao lado deste arquivo. Extraia o .zip inteiro antes.
pause
exit /b 1
:erroexe
echo ERROR / ERRO: %APPDIR%
pause
exit /b 1
