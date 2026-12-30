@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
title OpenUltron SK - Inštalácia a spustenie / Install and start

echo ============================================================
echo  OpenUltron SK
echo  Inštalácia a spustenie / Install and start
echo ============================================================
echo.
echo Tento skript za vás skontroluje potrebné nástroje, nainštaluje
echo OpenUltron a na konci ho spustí. Stačí sledovať hlášky na obrazovke.
echo This script checks the required tools for you, installs OpenUltron
echo and starts it at the end. Just follow the messages on the screen.
echo.

echo [1/4] Kontrolujem nástroj uv... / Checking the uv tool...
where uv >nul 2>nul
if errorlevel 1 goto chyba_uv
uv --version
echo.

echo [2/4] Kontrolujem Node.js... / Checking Node.js...
where node >nul 2>nul
if errorlevel 1 goto chyba_node
node -e "const [m,n]=process.versions.node.split('.').map(Number);process.exit(m>22||(m===22&&n>=22)?0:1)"
if errorlevel 1 goto stary_node
node --version
echo.

echo [3/4] Inštalujem OpenUltron, chvíľu to potrvá... / Installing OpenUltron, this can take a while...
call INSTALOVAT.cmd
if errorlevel 1 goto chyba_instalacia
echo.

echo [4/4] Kontrolujem Ollamu (voliteľná)... / Checking Ollama (optional)...
where ollama >nul 2>nul
if errorlevel 1 goto bez_ollamy
ollama list
goto po_ollame
:bez_ollamy
echo Ollama sa nenašla - nevadí, je len voliteľná. Program vie bežať aj čisto na cloude.
echo Ollama was not found - no problem, it is optional only. The app can also run cloud-only.
:po_ollame
echo.

echo Hotovo! Spúšťam OpenUltron... / Done! Starting OpenUltron...
call SPUSTIT.cmd
exit /b 0

:chyba_uv
echo.
echo CHYBA: Nástroj uv sa nenašiel. / ERROR: The uv tool was not found.
echo Stiahnite si ho z: / Download it from:
echo https://docs.astral.sh/uv/getting-started/installation/
echo alebo v CMD spustite: / or run this in CMD:
echo winget install --id astral-sh.uv -e
echo Potom toto okno zavrite a spustite tento súbor znova.
echo Then close this window and run this file again.
pause
exit /b 1

:chyba_node
echo.
echo CHYBA: Node.js sa nenašiel. / ERROR: Node.js was not found.
echo Stiahnite si verziu LTS z: / Download the LTS version from:
echo https://nodejs.org/
echo alebo v CMD spustite: / or run this in CMD:
echo winget install --id OpenJS.NodeJS.LTS -e
echo Potom toto okno zavrite a spustite tento súbor znova.
echo Then close this window and run this file again.
pause
exit /b 1

:stary_node
echo.
echo CHYBA: Node.js je príliš starý, treba verziu 22.22 alebo novšiu. / ERROR: Node.js is too old, version 22.22 or newer is required.
echo Aktualizujte ho z: / Update it from:
echo https://nodejs.org/
echo alebo v CMD spustite: / or run this in CMD:
echo winget upgrade --id OpenJS.NodeJS.LTS -e
echo Potom toto okno zavrite a spustite tento súbor znova.
echo Then close this window and run this file again.
pause
exit /b 1

:chyba_instalacia
echo.
echo CHYBA: Inštalácia zlyhala. / ERROR: The installation failed.
echo Pozrite si hlášku vyššie v tomto okne. Ak si neviete rady, urobte
echo snímku (screenshot) celého tohto okna a pošlite ju autorovi projektu.
echo See the message above in this window. If you are stuck, take a
echo screenshot of this whole window and send it to the project author.
pause
exit /b 1
