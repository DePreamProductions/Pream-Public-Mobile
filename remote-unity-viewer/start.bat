@echo off
REM Startet den Host-Agent und richtet beim ersten Mal alles ein.
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo Richte virtuelle Umgebung ein ...
  py -3 -m venv .venv 2>nul || python -m venv .venv
  if errorlevel 1 (
    echo Python 3.10 oder neuer wird benoetigt: https://www.python.org/downloads/
    pause
    exit /b 1
  )
  ".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
  ".venv\Scripts\pip.exe" install -r requirements.txt
)

".venv\Scripts\python.exe" run_host.py %*
if errorlevel 1 pause
