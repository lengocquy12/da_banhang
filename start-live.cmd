@echo off
setlocal
cd /d "%~dp0"
if exist ".runtime\node-v24.24.0-win-x64\node.exe" set "PATH=%CD%\.runtime\node-v24.24.0-win-x64;%PATH%"
node -e "process.exit(parseInt(process.versions.node, 10) >= 24 ? 0 : 1)" 2>nul
if errorlevel 1 (
  echo Can Node.js 24 LTS. Xem README.md de cai dat.
  exit /b 1
)
if not exist "node_modules\tiktok-live-connector\package.json" (
  call npm.cmd ci
  if errorlevel 1 exit /b 1
)
call npm.cmd start
