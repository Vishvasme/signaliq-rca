@echo off
title SignalIQ Live Backend (FastAPI + Read-Only Agent)
cd /d "%~dp0"

if not exist ".venv" (
  echo Creating Python virtual environment (first time only)...
  python -m venv .venv
  if errorlevel 1 (
    echo Python was not found. Install Python 3.10+ from https://www.python.org/downloads/
    pause
    exit /b 1
  )
)

call .venv\Scripts\activate.bat

if not exist ".venv\.deps_installed" (
  echo Installing FastAPI dependencies (first time only)...
  pip install -r requirements.txt
  if errorlevel 1 (
    echo Failed to install Python packages.
    pause
    exit /b 1
  )
  echo ok > .venv\.deps_installed
)

echo.
echo Starting SignalIQ Read-Only Agent Backend at http://127.0.0.1:8000 ...
echo Prometheus scrape endpoint: http://127.0.0.1:8000/metrics
echo Swagger API docs:           http://127.0.0.1:8000/docs
echo.
uvicorn main:app --reload --host 127.0.0.1 --port 8000
pause
