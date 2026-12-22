@echo off
title SignalIQ — Agentic RCA Console
cd /d "%~dp0"

if not exist "node_modules" (
  echo Installing dependencies (first time only)...
  call npm.cmd install
  if errorlevel 1 (
    echo Failed to install dependencies. Make sure Node.js is installed.
    pause
    exit /b 1
  )
)

echo Starting SignalIQ at http://localhost:5173 ...
start "" http://localhost:5173
call npm.cmd run dev
pause
