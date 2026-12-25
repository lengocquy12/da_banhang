@echo off
setlocal
cd /d "%~dp0"
if exist ".runtime\node-v24.24.0-win-x64\node.exe" set "PATH=%CD%\.runtime\node-v24.24.0-win-x64;%PATH%"
call npm.cmd run shop:start -- --open
if errorlevel 1 pause
