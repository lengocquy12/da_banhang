@echo off
setlocal
set "doctor=%~dp0Check-Printer.exe"
if not exist "%doctor%" if exist "%~dp0build.js" set "doctor=%~dp0..\..\.runtime\print\Check-Printer.exe"
if not exist "%doctor%" goto failed
"%doctor%" 2>nul
if not errorlevel 1 goto done
:failed
echo Khong mo duoc Check-Printer.exe. Kiem tra Windows Settings - Printers ^& scanners.
echo Khong can thay doi chinh sach Windows.
:done
pause
