@echo off
setlocal
cd /d "%~dp0"
if exist ".runtime\node-v24.24.0-win-x64\node.exe" set "PATH=%CD%\.runtime\node-v24.24.0-win-x64;%PATH%"
if exist ".runtime\ux\pg17\PG_VERSION" (
  if exist "..\..\node-v24.24.0-win-x64\node.exe" set "PATH=%CD%\..\..\node-v24.24.0-win-x64;%PATH%"
  "%ProgramFiles%\PostgreSQL\17\bin\pg_ctl.exe" -D ".runtime\ux\pg17" status >nul 2>&1
  if errorlevel 1 (
    "%ProgramFiles%\PostgreSQL\17\bin\pg_ctl.exe" -D ".runtime\ux\pg17" -o "-p 55481 -h 127.0.0.1 -c shared_buffers=24MB -c max_connections=40" -l ".runtime\ux\pg.log" -w start
    if errorlevel 1 (
      echo Khong khoi dong duoc PostgreSQL nghiem thu UX-01.
      pause
      exit /b 1
    )
  )
)
call npm.cmd run shop:trial -- --open
if errorlevel 1 pause
