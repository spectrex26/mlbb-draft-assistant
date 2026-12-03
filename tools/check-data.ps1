# =====================================================================
#  DATA CHECK + ALERTS  (tools/check-data.ps1)
# ---------------------------------------------------------------------
#  Run after the collectors. It:
#    1. STOPS (exit code 1) if the new data looks broken, so the website
#       is never updated with bad data
#    2. Looks for things a human must decide, and opens a GitHub Issue
#       for each (GitHub emails the repository owner):
#         - a NEW hero on the official site that heroes.js doesn't have
#         - a hero REVAMPED in a recent patch (its ratings may be outdated)
#         - hero nicknames in the pro data that the build didn't recognise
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
if ($games -lt 1000) { $problems += "Only $games pro games (expected 1000+)" }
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

# a) New heroes on the official hero list
try {
  $body = '{"pageSize":200,"pageIndex":1,"filters":[],"sorts":[{"data":{"field":"hero_id","order":"desc"},"type":"sequence"}],"object":[]}'
  $list = Invoke-RestMethod -Method Post -ContentType "application/json" -Body $body "https://api.gms.moontontech.com/api/gms/source/2669606/2756564"
  foreach ($rec in $list.data.records) {
    $name = $rec.data.hero.data.name
    if ($name -and ($ourKeys -notcontains (Get-Key $name))) {
      $alerts += @{
        title = "New hero needs ratings: $name"
        body  = "**$name** is on the official hero list (https://www.mobilelegends.com/hero) but not in ``js/data/heroes.js``.`n`n" +
                "Until it is added, the website cannot suggest $name and pro games with $name are skipped.`n`n" +
                "**What to do:** ask Claude: *""Add the new hero $name to heroes.js""*. Claude checks the official page, adds the hero with ratings, and the next daily update downloads the portrait automatically.`n`n" +
                "Close this issue when it is done."
      }
    }
  }
} catch { Write-Host "Could not read the official hero list: $($_.Exception.Message)" -ForegroundColor Yellow }

# b) Revamped heroes in patches from the last 60 days
$since = (Get-Date).AddDays(-60).ToString("yyyy-MM-dd")
foreach ($pm in [regex]::Matches($patchJs, 'name:\s*"([^"]+)",\s*release:\s*"([^"]+)",\s*changes:\s*\{([^}]*)\}')) {
  if ($pm.Groups[2].Value -lt $since) { continue }
  foreach ($c in [regex]::Matches($pm.Groups[3].Value, '"(\d+)":"revamp"')) {
    $hn = $heroNames[$c.Groups[1].Value]
    $alerts += @{
      title = "Hero revamped in patch $($pm.Groups[1].Value): $hn"
      body  = "**$hn** was revamped in patch $($pm.Groups[1].Value) ($($pm.Groups[2].Value)). Its ratings in ``js/data/heroes.js`` (CC, burst, mobility, lanes...) may no longer be right.`n`n" +
              "The META and statistics already adjust automatically (old games count only 20% for $hn).`n`n" +
              "**What to do:** ask Claude: *""Update $hn's ratings after the revamp""*. Close this issue when it is done (or if nothing needs to change)."
    }
  }
}

# c) Hero nicknames the build did not recognise
$unknownFile = Join-Path $PSScriptRoot "output\unknown-codes.txt"
if (Test-Path $unknownFile) {
  $codes = (Get-Content $unknownFile) -join ", "
  $alerts += @{
    title = "Unknown hero names in pro data: $codes"
    body  = "The pro match collector found hero nicknames it doesn't recognise: **$codes**. Games with them are skipped.`n`n" +
            "**What to do:** ask Claude: *""Add these hero codes to the aliases in tools/build-pro-data.ps1: $codes""*."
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
