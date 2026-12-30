@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
set "PYTHONUTF8=1"
set "ULTRON_SK_START=1"
if not exist ".venv\Scripts\python.exe" (
  echo Najprv spusti INSTALOVAT.cmd
  pause
  exit /b 1
)
".venv\Scripts\python.exe" -m ultron.sk_setup
if errorlevel 1 pause
