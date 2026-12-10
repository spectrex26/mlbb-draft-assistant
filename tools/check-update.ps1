# =====================================================================
#  IS THE DAILY UPDATE WORKING ON THIS COMPUTER?  (tools/check-update.ps1)
# ---------------------------------------------------------------------
#  Easiest: double-click CHECK-UPDATE.bat in the project folder.
#  Shows when the daily task last ran, if it worked, and the last lines
#  of tools\output\auto-update.log.
#  If the project folder was moved, it offers to point the task at the
#  new folder.  -RunNow starts the update right away first.
#  Keep this file plain ASCII (Windows PowerShell 5.1).
# =====================================================================
param([switch]$RunNow)

$TaskName = "MLBB Draft Assistant - daily data update"
$Root = Split-Path $PSScriptRoot -Parent
$Log  = Join-Path $PSScriptRoot "output\auto-update.log"

Write-Host ""
Write-Host "Computer: $env:COMPUTERNAME"
Write-Host "Project folder: $Root"
Write-Host ""

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if (-not $task) {
  Write-Host "The daily task is NOT installed on this computer." -ForegroundColor Red
  $a = Read-Host "Install it now? (Y/N)"
  if ($a -match "^[Yy]") {
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "install-daily-task.ps1")
    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  }
  if (-not $task) { exit 1 }
}

# Folder moved? The task must run the scripts in THIS folder.
$taskFolder = $task.Actions[0].WorkingDirectory
if ($taskFolder -and ([System.IO.Path]::GetFullPath($taskFolder).TrimEnd('\') -ne $Root.TrimEnd('\'))) {
  Write-Host "The daily task still uses the OLD folder:" -ForegroundColor Yellow
  Write-Host "   $taskFolder" -ForegroundColor Yellow
  $a = Read-Host "Point it at this folder now? (Y/N)"
  if ($a -match "^[Yy]") {
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "install-daily-task.ps1")
    $task = Get-ScheduledTask -TaskName $TaskName
  }
  Write-Host ""
}

if ($RunNow) {
  Write-Host "Starting the update now (takes about 1-2 minutes)..."
  Start-ScheduledTask -TaskName $TaskName
  Start-Sleep -Seconds 5
  while ((Get-ScheduledTask -TaskName $TaskName).State -eq "Running") { Start-Sleep -Seconds 5 }
  Write-Host ""
}

$info = Get-ScheduledTaskInfo -TaskName $TaskName
$code = $info.LastTaskResult
if ($code -eq 0)          { $result = "OK" ; $color = "Green" }
elseif ($code -eq 267011) { $result = "has not run yet" ; $color = "Yellow" }
elseif ($code -eq 267009) { $result = "running right now" ; $color = "Yellow" }
else                      { $result = "PROBLEM (code $code) - read the log below" ; $color = "Red" }

Write-Host "Last run : $($info.LastRunTime)"
Write-Host "Result   : $result" -ForegroundColor $color
Write-Host "Next run : $($info.NextRunTime)"
Write-Host ""

if (Test-Path $Log) {
  Write-Host "Last lines of the log ($Log):"
  Write-Host "----------------------------------------------------------------"
  Get-Content $Log -Tail 12 | ForEach-Object { Write-Host $_ }
  Write-Host "----------------------------------------------------------------"
  Write-Host "Good signs: today's date with 'No new data today. Done.' or 'Uploaded new data'."
  Write-Host "Bad sign  : a line starting with 'STOPPED'."
} else {
  Write-Host "No log yet - the update has not run in this folder." -ForegroundColor Yellow
}
Write-Host ""
