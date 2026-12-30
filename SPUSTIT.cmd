@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Najprv spusti INSTALOVAT.cmd
  pause
  exit /b 1
)
call "Start Ultron SK.cmd"
