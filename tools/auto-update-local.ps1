# =====================================================================
#  DAILY DATA UPDATE ON THIS COMPUTER  (tools/auto-update-local.ps1)
# ---------------------------------------------------------------------
#  Windows Task Scheduler runs this once a day (see install-daily-task.ps1).
#  It collects patches + pro matches from Liquipedia (which blocks GitHub's
#  computers but allows normal home connections), checks them, and pushes
#  them to GitHub. GitHub then publishes the website automatically.
#
#  Safe by design: if anything fails, nothing is uploaded and the website
#  keeps the last good data. Everything is written to
#  tools\output\auto-update.log
#
#  Run by hand any time:
#     powershell -ExecutionPolicy Bypass -File tools\auto-update-local.ps1
#  Keep this file plain ASCII (Windows PowerShell 5.1).
# =====================================================================

$Root = Split-Path $PSScriptRoot -Parent
$Log  = Join-Path $PSScriptRoot "output\auto-update.log"
New-Item -ItemType Directory -Force (Split-Path $Log) | Out-Null
Set-Location $Root

function Write-Log([string]$text) {
  $line = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss") + "  " + $text
  Add-Content -Path $Log -Value $line
  Write-Host $line
}

# Run one step; stop everything if it fails
function Invoke-Step([string]$name, [string]$script) {
  Write-Log "START $name"
  $out = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot $script) 2>&1
  $out | ForEach-Object { Add-Content -Path $Log -Value ("      " + $_) }
  if ($LASTEXITCODE -ne 0) {
    Write-Log "STOPPED: $name failed (exit $LASTEXITCODE). Nothing uploaded; the website keeps its last good data."
    exit 1
  }
}

# Find git (installed by winget in Program Files)
$git = (Get-Command git -ErrorAction SilentlyContinue).Source
if (-not $git) { $git = "C:\Program Files\Git\cmd\git.exe" }
if (-not (Test-Path $git)) { Write-Log "STOPPED: git not found"; exit 1 }

Write-Log ("===== Daily update on " + $env:COMPUTERNAME + " =====")
# Get GitHub's latest (e.g. portraits added there); --autostash keeps any of your unfinished edits safe
& $git pull --quiet --rebase --autostash 2>&1 | ForEach-Object { Add-Content -Path $Log -Value ("      " + $_) }

Invoke-Step "patches"     "fetch-patches.ps1"
Invoke-Step "pro matches" "fetch-pro-matches.ps1"
Invoke-Step "build"       "build-pro-data.ps1"
Invoke-Step "check"       "check-data.ps1"

# Upload ONLY the generated data files (never anything else you are working on)
# Only files that exist now or are already tracked (git refuses unknown paths)
$dataFiles = @("js/data/proMatches.js", "js/data/patches.js", "tools/unknown-codes.txt") |
  Where-Object { (Test-Path $_) -or (& $git ls-files -- $_) }
foreach ($f in $dataFiles) { & $git add -A -- $f 2>$null }
& $git diff --cached --quiet -- $dataFiles
if ($LASTEXITCODE -eq 0) {
  Write-Log "No new data today. Done."
  exit 0
}
& $git commit -q -m ("Daily data update from " + $env:COMPUTERNAME + ": patches and pro matches") -- $dataFiles 2>&1 |
  ForEach-Object { Add-Content -Path $Log -Value ("      " + $_) }
if ($LASTEXITCODE -ne 0) { Write-Log "STOPPED: could not save the commit (nothing uploaded)"; exit 1 }
& $git push --quiet 2>&1 | ForEach-Object { Add-Content -Path $Log -Value ("      " + $_) }
if ($LASTEXITCODE -ne 0) {
  # GitHub got something newer meanwhile (e.g. the other computer uploaded today).
  # Put our data on top of it and try once more.
  & $git pull --quiet --rebase --autostash 2>&1 | ForEach-Object { Add-Content -Path $Log -Value ("      " + $_) }
  if ($LASTEXITCODE -ne 0) { & $git rebase --abort 2>$null }
  & $git push --quiet 2>&1 | ForEach-Object { Add-Content -Path $Log -Value ("      " + $_) }
}

# Double-check the upload really reached GitHub
& $git fetch --quiet 2>$null
$local = (& $git rev-parse HEAD).Trim()
$remote = (& $git rev-parse "@{u}").Trim()
if ($local -ne $remote) {
  # Don't leave an unsent commit behind: go back to GitHub's version (your
  # own unfinished edits are kept); tomorrow's run collects the data again.
  & $git reset --quiet --keep "@{u}" 2>$null
  Write-Log "STOPPED: upload to GitHub failed (will retry tomorrow)"; exit 1
}
Write-Log "Uploaded new data ($($local.Substring(0,7))). GitHub will publish the website in about a minute. Done."
exit 0
