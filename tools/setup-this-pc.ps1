# =====================================================================
#  ONE-TIME SETUP ON ANOTHER COMPUTER  (tools/setup-this-pc.ps1)
# ---------------------------------------------------------------------
#  Makes this computer do the daily data update too (like the laptop).
#  Whichever computer is switched on does the update; if both are on,
#  the second one simply finds nothing new.
#
#  On the new PC, open PowerShell (Start menu -> type "PowerShell") and paste:
#
#    irm https://raw.githubusercontent.com/spectrex26/mlbb-draft-assistant/main/tools/setup-this-pc.ps1 -OutFile "$env:TEMP\mlbb-setup.ps1"; powershell -ExecutionPolicy Bypass -File "$env:TEMP\mlbb-setup.ps1"
#
#  What it does (safe to run again any time):
#    1. installs Git if it is missing (free, from Microsoft's winget)
#    2. downloads the project into  C:\Users\<you>\MLBB-Draft-Assistant
#       (another folder: add  -Folder "D:\Games\MLBB-Draft-Assistant"  at the end of the command)
#    3. asks you to sign in to GitHub ONCE in the browser (so it may upload)
#    4. installs the daily task (03:30, or as soon as the PC is on)
#    5. runs the update once now so you can see it works
#  Keep this file plain ASCII (Windows PowerShell 5.1).
# =====================================================================

param([string]$Folder = (Join-Path $env:USERPROFILE "MLBB-Draft-Assistant"))   # default: outside OneDrive on purpose

$Repo   = "https://github.com/spectrex26/mlbb-draft-assistant.git"
$Folder = [System.IO.Path]::GetFullPath($Folder)
if ($Folder -match "OneDrive") {
  Write-Host "Note: $Folder is inside OneDrive. That works, but OneDrive syncing can lock files during the update." -ForegroundColor Yellow
}
New-Item -ItemType Directory -Force (Split-Path $Folder -Parent) | Out-Null

function Say([string]$t) { Write-Host ""; Write-Host "== $t" -ForegroundColor Cyan }

# ---------- 1. Git ----------
Say "1/5 Checking Git"
$git = (Get-Command git -ErrorAction SilentlyContinue).Source
if (-not $git -and (Test-Path "C:\Program Files\Git\cmd\git.exe")) { $git = "C:\Program Files\Git\cmd\git.exe" }
if (-not $git) {
  Write-Host "Git is not installed. Installing it now (free)..."
  winget install --id Git.Git -e --silent --accept-source-agreements --accept-package-agreements
  $git = "C:\Program Files\Git\cmd\git.exe"
  if (-not (Test-Path $git)) {
    Write-Host "Could not install Git automatically. Install it from https://git-scm.com/download/win and run this again." -ForegroundColor Red
    exit 1
  }
}
Write-Host "Git found: $git"

# ---------- 2. Project files ----------
Say "2/5 Getting the project"
if (Test-Path (Join-Path $Folder ".git")) {
  & $git -C $Folder pull --quiet --rebase --autostash
  Write-Host "Updated $Folder"
} else {
  & $git clone --quiet $Repo $Folder
  if ($LASTEXITCODE -ne 0) { Write-Host "Download failed. Check the internet and run this again." -ForegroundColor Red; exit 1 }
  Write-Host "Downloaded to $Folder"
}
# Name shown on the daily data commits (GitHub's private no-reply address, not your e-mail)
& $git -C $Folder config user.name "spectrex26"
& $git -C $Folder config user.email "spectrex26@users.noreply.github.com"

# ---------- 3. GitHub sign-in (once) ----------
Say "3/5 GitHub sign-in"
Write-Host "If a browser or window opens, sign in to GitHub (account spectrex26) and press Authorize."
Write-Host "You type your password yourself - it is saved by Windows, not by this script."
& $git -C $Folder push --dry-run --quiet
if ($LASTEXITCODE -ne 0) {
  Write-Host "Sign-in did not finish. Run this script again and complete the sign-in." -ForegroundColor Red
  exit 1
}
Write-Host "Signed in - this PC may upload data."

# ---------- 4. Daily task ----------
Say "4/5 Installing the daily task"
powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Folder "tools\install-daily-task.ps1")

# ---------- 5. First run ----------
Say "5/5 Running the update once now (takes a few minutes)"
powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Folder "tools\auto-update-local.ps1")

Write-Host ""
Write-Host "ALL DONE. You never need to do anything again - the update runs by itself every day." -ForegroundColor Green
Write-Host "Log file: $Folder\tools\output\auto-update.log"
