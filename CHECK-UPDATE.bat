@echo off
rem Double-click: is the daily update working on this computer?
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\check-update.ps1"
pause
