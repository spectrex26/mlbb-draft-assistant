@echo off
rem Double-click: run the daily update right now, then show the result
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\check-update.ps1" -RunNow
pause
