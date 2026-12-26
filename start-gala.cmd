@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "scripts\event-gateway.ps1"
echo.
echo The gateway has stopped. If this was not intentional, close this window and run start-gala.cmd again.
pause
