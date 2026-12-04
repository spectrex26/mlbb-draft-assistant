# =====================================================================
#  INSTALL THE DAILY UPDATE ON THIS LAPTOP  (tools/install-daily-task.ps1)
# ---------------------------------------------------------------------
#  Creates a Windows Task Scheduler task "MLBB Draft Assistant - daily
#  data update" for the current user (no administrator rights needed).
#    - runs tools\auto-update-local.ps1 every day at 03:30
#    - if the laptop was off/asleep at 03:30, it runs as soon as possible
#    - only when the internet is available
#
#  Run once:   powershell -ExecutionPolicy Bypass -File tools\install-daily-task.ps1
#  Remove it:  powershell -ExecutionPolicy Bypass -File tools\install-daily-task.ps1 -Remove
#  Keep this file plain ASCII (Windows PowerShell 5.1).
# =====================================================================
param([switch]$Remove, [string]$Time = "03:30")

$TaskName = "MLBB Draft Assistant - daily data update"

if ($Remove) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Removed the task '$TaskName'."
  exit 0
}

$script = Join-Path $PSScriptRoot "auto-update-local.ps1"
# Started through "conhost --headless" (no window at all). A hidden PowerShell started
# directly gets closed by Windows 11 when Windows Terminal is the default terminal.
$action = New-ScheduledTaskAction -Execute "conhost.exe" `
  -Argument ('--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + $script + '"') `
  -WorkingDirectory (Split-Path $PSScriptRoot -Parent)
$trigger = New-ScheduledTaskTrigger -Daily -At $Time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description "Downloads new MLBB patches and pro matches from Liquipedia and uploads them to GitHub, which publishes the website." -Force | Out-Null

$t = Get-ScheduledTask -TaskName $TaskName
Write-Host "Installed '$TaskName' - runs daily at $Time (or as soon as possible after). State: $($t.State)"
