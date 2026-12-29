@echo off
setlocal
rem Jednoduche nastavenie Ultronu po slovensky: len 3 otazky (ktora AI, kluc,
rem slovencina), zvysok sa doplni sam. Velke nastavenie v anglictine je
rem "Start Ultron.cmd" --setup.
title Ultron - nastavenie
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo [X] Ultron v tomto priecinku este nie je nainstalovany: chyba priecinok .venv.
  echo.
  echo     Nainstalujes ho cez uv ^(https://docs.astral.sh/uv/^), v tomto priecinku:
  echo       uv sync --extra desktop --extra voice --extra ultron-desktop --extra browser
  echo       cd frontend
  echo       npx -y npm@11.19.0 install
  echo.
  pause
  exit /b 1
)

".venv\Scripts\python.exe" -m ultron.launcher --simple-setup --no-start
echo.
pause
exit /b 0
