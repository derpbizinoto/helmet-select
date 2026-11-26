@echo off
rem Removes Helmet Select Hotkeys (the program, its Start menu shortcut and the start-with-Windows entry).
rem Remove o Helmet Select Hotkeys (o programinha, o atalho do Menu Iniciar e o inicio com o Windows).
setlocal
set "APPDIR=%LOCALAPPDATA%\Programs\Helmet Select Hotkeys"
choice /c YN /m "Remove Helmet Select Hotkeys / Remover"
if errorlevel 2 exit /b 0

taskkill /im HelmetSelectHotkeys.exe /f >nul 2>&1
if exist "%APPDIR%" rmdir /s /q "%APPDIR%"
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v "Helmet Select Hotkeys" /f >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -Command "Remove-Item -LiteralPath ([Environment]::GetFolderPath('Programs')+'\Helmet Select Hotkeys.lnk') -ErrorAction SilentlyContinue" >nul 2>&1

echo.
echo Done. Settings stay in / As configuracoes ficam em: %LOCALAPPDATA%\Helmet Select Hotkeys
pause
exit /b 0
