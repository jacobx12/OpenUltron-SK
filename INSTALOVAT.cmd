@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
title OpenUltron - instalacia
echo [1/4] Kontrolujem uv a Node.js
where uv >nul 2>nul || goto missing
where node >nul 2>nul || goto missing
where npx >nul 2>nul || goto missing
node -e "const [m,n]=process.versions.node.split('.').map(Number);process.exit(m>22||(m===22&&n>=22)?0:1)" || goto missing
echo [2/4] Instalujem Python 3.12 a sucasti OpenUltron
uv sync --frozen --python 3.12 --extra desktop --extra voice --extra ultron-desktop --extra browser
if errorlevel 1 goto failed
echo [3/4] Instalujem pouzivatelske rozhranie
pushd frontend
call npx -y npm@11.19.0 ci --no-audit --no-fund
if errorlevel 1 goto npmfailed
popd
where cargo >nul 2>nul || goto norust
call ".venv\Scripts\activate.bat"
maturin develop -m rust/crates/ultron-python/Cargo.toml
if errorlevel 1 goto failed
python -c "from ultron._rust_bridge import RUST_AVAILABLE; assert RUST_AVAILABLE"
if errorlevel 1 goto failed
goto voice
:norust
echo Chyba Rust. Pamatovy modul sa nezostavil. Pozri README_SK.md.
:voice
echo [4/4] Kontrolujem lokalny hlas
".venv\Scripts\python.exe" -c "from ultron.slovak import offline; x,sr=offline('Ahoj'); assert len(x)>0; print('Hlas OK',sr,'Hz')"
if errorlevel 1 goto failed
echo Hotovo. V nastaveniach vyber 1 pre hlas a 3 pre hlavny model.
echo Potom spusti SPUSTIT.cmd
call NASTAVENIA.cmd
exit /b
:missing
echo Nainstaluj uv a aktualny Node.js LTS. V CMD pouzi:
echo winget install --id astral-sh.uv -e
echo winget install --id OpenJS.NodeJS.LTS -e
echo Potom zavri CMD a spusti INSTALOVAT.cmd znova.
pause
exit /b 1
:npmfailed
popd
:failed
echo Instalacia zlyhala. Pozri chybu vyssie a README_SK.md
pause
exit /b 1
