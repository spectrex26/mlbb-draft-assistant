# =====================================================================
#  DATA CHECK + ALERTS  (tools/check-data.ps1)
# ---------------------------------------------------------------------
#  Run after the collectors. It:
#    1. STOPS (exit code 1) if the new data looks broken, so the website
#       is never updated with bad data
#    2. Opens a GitHub Issue (GitHub emails the owner) only for hero
#       nicknames in the pro data that could not be matched (optional fix).
#       New heroes and revamps need no alert: they are handled automatically.
#  Issues are only opened when GH_TOKEN is set (in GitHub Actions) and
#  never twice for the same title. Run locally, it only prints.
#
#  Run:  powershell -ExecutionPolicy Bypass -File tools\check-data.ps1
#  Keep this file plain ASCII (Windows PowerShell 5.1).
# =====================================================================

$Root = Split-Path $PSScriptRoot -Parent
$problems = @()

# ---------- 1. Is the data healthy? ----------
$pro = Get-Content (Join-Path $Root "js\data\proMatches.js") -Raw
$games = ([regex]::Matches($pro, '(?m)^\s+\["\d{4}-\d{2}-\d{2}"')).Count
$patchJs = Get-Content (Join-Path $Root "js\data\patches.js") -Raw
$patchCount = ([regex]::Matches($patchJs, 'release:\s*"\d{4}-\d{2}-\d{2}"')).Count
Write-Host "Pro games: $games   Patches: $patchCount"
if ($games -lt 300) { $problems += "Only $games pro games (expected 300+)" }
if ($patchCount -lt 1) { $problems += "No patches found" }
if ($problems.Count) {
  Write-Host ("DATA CHECK FAILED: " + ($problems -join "; ")) -ForegroundColor Red
  exit 1
}

# ---------- 2. Things a human must decide ----------
function Get-Key([string]$name) { return ($name.ToLower() -replace "[^a-z0-9]", "") }
$heroJs = Get-Content (Join-Path $Root "js\data\heroes.js") -Raw
$ourKeys = @([regex]::Matches($heroJs, 'hero\(\d+,\s*"([^"]+)"') | ForEach-Object { Get-Key $_.Groups[1].Value })
$heroNames = @{}
foreach ($m in [regex]::Matches($heroJs, 'hero\((\d+),\s*"([^"]+)"')) { $heroNames[$m.Groups[1].Value] = $m.Groups[2].Value }

$alerts = @()   # each: @{ title; body }

# a) New heroes: no alert any more - tools\sync-heroes.ps1 adds them
#    automatically every day (ratings estimated, then corrected by real data).
# b) Revamps: no alert - the META trusts games played after the patch
#    (older games count only 20%), so the score corrects itself from data.
$since = (Get-Date).AddDays(-60).ToString("yyyy-MM-dd")
foreach ($pm in [regex]::Matches($patchJs, 'name:\s*"([^"]+)",\s*release:\s*"([^"]+)",\s*changes:\s*\{([^}]*)\}')) {
  if ($pm.Groups[2].Value -lt $since) { continue }
  foreach ($c in [regex]::Matches($pm.Groups[3].Value, '"(\d+)":"revamp"')) {
    Write-Host "Info: $($heroNames[$c.Groups[1].Value]) was revamped in patch $($pm.Groups[1].Value) - handled automatically."
  }
}

# c) Hero nicknames the build did not recognise
$unknownFile = Join-Path $PSScriptRoot "unknown-codes.txt"
if (Test-Path $unknownFile) {
  $codes = (Get-Content $unknownFile) -join ", "
  $alerts += @{
    title = "Unknown hero names in pro data: $codes"
    body  = "The pro match collector found hero nicknames it could not match to a hero: **$codes** (x = how often). " +
            "Only those few games are skipped - everything else keeps working, so you can **ignore this** if you like.`n`n" +
            "**Optional fix (2 minutes, on github.com):** open ``tools/build-pro-data.ps1``, press the pencil (Edit), find the line " +
            "``""cecil"" = ""Cecilion""; ""rora"" = ""Aurora""`` and add the nickname and hero name the same way, " +
            "e.g. ``; ""abc"" = ""Hero Name""``. Press *Commit changes*, then close this issue."
  }
}

# ---------- 3. Open issues (only in GitHub Actions) ----------
if (-not $alerts.Count) { Write-Host "No alerts. Everything is up to date."; exit 0 }
foreach ($a in $alerts) { Write-Host ("ALERT: " + $a.title) -ForegroundColor Yellow }

if (-not $env:GH_TOKEN -or -not (Get-Command gh -ErrorAction SilentlyContinue)) {
  Write-Host "(Not in GitHub Actions - alerts only printed.)"
  exit 0
}
$existingTitles = @(gh issue list --state all --limit 300 --json title --jq ".[].title")
foreach ($a in $alerts) {
  if ($existingTitles -contains $a.title) { Write-Host "Already reported: $($a.title)"; continue }
  $tmp = New-TemporaryFile
  $a.body | Out-File -Encoding utf8 $tmp
  gh issue create --title $a.title --body-file $tmp | Out-Null
  Remove-Item $tmp
  Write-Host "Opened issue: $($a.title)"
}
exit 0
