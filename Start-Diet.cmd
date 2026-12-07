@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-live.ps1" %*
set "dietExitCode=%errorlevel%"
if not "%dietExitCode%"=="0" pause
exit /b %dietExitCode%
