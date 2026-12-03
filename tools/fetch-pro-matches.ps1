# =====================================================================
#  PRO MATCH COLLECTOR  (tools/fetch-pro-matches.ps1)
# ---------------------------------------------------------------------
#  Downloads professional MLBB games (picks, bans, sides, winner,
#  duration) from Liquipedia and saves them to tools/output/pro-raw.json
#  Then run tools/build-pro-data.ps1 to turn them into js/data/proMatches.js
#
#  Run from the project folder:
#     powershell -ExecutionPolicy Bypass -File tools\fetch-pro-matches.ps1
#
#  Data source: Liquipedia (https://liquipedia.net/mobilelegends),
#  licence CC-BY-SA 3.0. Their API rules: identify yourself with a
#  User-Agent and wait at least 2 seconds between requests. This script
#  follows those rules - please don't make it faster.
# =====================================================================

# ---------- 1. Which tournaments to collect ----------
# Only the LATEST season of each league. The script finds it by itself, so
# a new MPL season replaces the old one automatically. If the newest season
# has no games yet (page made before it starts), the season before is used.
#   Prefix = Liquipedia page name before the season number
$Leagues = @(
  @{ Region = "ID";   Prefix = "MPL/Indonesia/Season " },
  @{ Region = "PH";   Prefix = "MPL/Philippines/Season " },
  @{ Region = "MY";   Prefix = "MPL/Malaysia/Season " },
  @{ Region = "SG";   Prefix = "MPL/Singapore/Season " },
  @{ Region = "KH";   Prefix = "MPL/Cambodia/Season " },
  @{ Region = "MENA"; Prefix = "MPL/MENA/Season " },
  @{ Region = "TR";   Prefix = "MTC Turkiye Championship/Season " }
)
# International: the newest events (M-Series World Championship and MSC
# together, ordered by start date) that already have games.
$InternationalEvents = 2
# Safety: fewer games than this means something went wrong -> don't save
$MinGames = 300

# ---------- 2. Settings ----------
$Api       = "https://liquipedia.net/mobilelegends/api.php"
$Headers   = @{ "User-Agent" = "MLBBDraftAssistant/0.2 (personal fan project; non-commercial)"; "Accept-Encoding" = "gzip" }
$WaitSec   = 2
$OutDir    = Join-Path $PSScriptRoot "output"
$OutFile   = Join-Path $OutDir "pro-raw.json"
New-Item -ItemType Directory -Force $OutDir | Out-Null
$Culture   = [System.Globalization.CultureInfo]::GetCultureInfo("en-US")

function Invoke-Api([string]$query) {
  Start-Sleep -Seconds $WaitSec
  return Invoke-RestMethod -Headers $Headers -Uri ($Api + "?" + $query + "&format=json")
}

# All sub-pages of a tournament page (skipping statistics pages)
function Get-TournamentPages([string]$root) {
  $r = Invoke-Api ("action=query&list=allpages&aplimit=500&apprefix=" + [uri]::EscapeDataString($root + "/"))
  $pages = @($root) + @($r.query.allpages | ForEach-Object { $_.title })
  return $pages | Where-Object { $_ -notmatch "Statistics|Additional Content|Qualification|Showmatch|Portal" }
}

# Wikitext of up to 50 pages per request
function Get-PageTexts([string[]]$titles) {
  $result = @{}
  for ($i = 0; $i -lt $titles.Count; $i += 50) {
    $batch = $titles[$i..([Math]::Min($i + 49, $titles.Count - 1))]
    $r = Invoke-Api ("action=query&prop=revisions&rvprop=content&rvslots=main&titles=" + [uri]::EscapeDataString(($batch -join "|")))
    foreach ($p in $r.query.pages.PSObject.Properties.Value) {
      if ($p.revisions) { $result[$p.title] = $p.revisions[0].slots.main.'*' }
    }
  }
  return $result
}

# Read "|name=value" parameters inside one template block
function Get-Params([string]$block) {
  $params = @{}
  foreach ($m in [regex]::Matches($block, '\|\s*([A-Za-z0-9_]+)\s*=\s*([^|\r\n]*)')) {
    $params[$m.Groups[1].Value.ToLower()] = ($m.Groups[2].Value -replace '<!--.*?-->', '').Trim()
  }
  return $params
}

function Convert-Date([string]$text) {
  $clean = ($text -split ' - ')[0] -replace '\{\{.*?\}\}', ''
  $d = [datetime]::MinValue
  if ([datetime]::TryParse($clean.Trim(), $Culture, [System.Globalization.DateTimeStyles]::None, [ref]$d)) { return $d.ToString("yyyy-MM-dd") }
  return $null
}

function Convert-Length([string]$text) {
  if ($text -match '^(\d+):(\d+)') { return [int]$matches[1] * 60 + [int]$matches[2] }
  return $null
}

# ---------- 3. Parse games out of one page ----------
function Get-Games([string]$text, [string]$region, [string]$tournament, [string]$pageTitle) {
  $games = @()
  # Split the page into {{Match ... }} chunks
  $chunks = [regex]::Split($text, '\{\{Match\s*\|')
  foreach ($chunk in $chunks | Select-Object -Skip 1) {
    $date = $null
    if ($chunk -match '\|\s*date\s*=\s*([^|\r\n]+)') { $date = Convert-Date $matches[1] }
    $team1 = ""; $team2 = ""
    if ($chunk -match 'opponent1\s*=\s*\{\{TeamOpponent\|([^}|]+)') { $team1 = $matches[1].Trim() }
    if ($chunk -match 'opponent2\s*=\s*\{\{TeamOpponent\|([^}|]+)') { $team2 = $matches[1].Trim() }

    foreach ($mm in [regex]::Matches($chunk, '(?s)\{\{Map\s*\|(.*?)\}\}')) {
      $p = Get-Params ("|" + $mm.Groups[1].Value)
      if (-not $p["t1h1"] -or $p["finished"] -eq "skip") { continue }
      if ($p["winner"] -ne "1" -and $p["winner"] -ne "2") { continue }
      $t1h = 1..5 | ForEach-Object { $p["t1h$_"] }
      $t2h = 1..5 | ForEach-Object { $p["t2h$_"] }
      if (($t1h + $t2h | Where-Object { $_ }).Count -ne 10) { continue }   # incomplete draft
      $games += [ordered]@{
        region = $region; tournament = $tournament; page = $pageTitle; date = $date
        team1 = $team1; team2 = $team2
        side1 = $p["team1side"]; winner = [int]$p["winner"]; length = Convert-Length $p["length"]
        t1h = $t1h; t2h = $t2h
        t1b = @(1..5 | ForEach-Object { $p["t1b$_"] } | Where-Object { $_ })
        t2b = @(1..5 | ForEach-Object { $p["t2b$_"] } | Where-Object { $_ })
      }
    }
  }
  return $games
}

# ---------- 4. Collect ----------
$all = @()
$failedCount = 0
$seen = @{}
$used = @()

# Download and parse every game of one tournament. Returns how many NEW games it added.
function Add-Tournament([string]$region, [string]$page) {
  Write-Host "Collecting $page ..."
  $titles = @(Get-TournamentPages $page)
  $texts = Get-PageTexts $titles
  $count = 0
  foreach ($title in $texts.Keys) {
    foreach ($g in (Get-Games $texts[$title] $region $page $title)) {
      # The same game can appear on two pages - keep it once
      $key = "$($g.date)|$($g.team1)|$($g.team2)|$($g.t1h -join ',')|$($g.t2h -join ',')"
      if ($script:seen.ContainsKey($key)) { continue }
      $script:seen[$key] = $true
      $script:all += $g
      $count++
    }
  }
  Write-Host "   $count games from $($titles.Count) pages"
  return $count
}

# a) Latest season of every league (season numbers read from Liquipedia's page list)
foreach ($league in $Leagues) {
  try {
    $r = Invoke-Api ("action=query&list=allpages&aplimit=500&apprefix=" + [uri]::EscapeDataString($league.Prefix))
    $nums = @($r.query.allpages.title | ForEach-Object {
      if ($_ -match ('^' + [regex]::Escape($league.Prefix) + '(\d+)$')) { [int]$matches[1] }
    } | Sort-Object -Unique -Descending | Select-Object -First 2)
    foreach ($n in $nums) {
      $page = $league.Prefix + $n
      if ((Add-Tournament $league.Region $page) -gt 0) { $used += $page; break }
      Write-Host "   (no games yet - trying the season before)"
    }
  } catch {
    Write-Host "   FAILED: $($_.Exception.Message)" -ForegroundColor Red
    $failedCount++
  }
}

# b) International: newest events by start date, until $InternationalEvents have games
try {
  $year = (Get-Date).Year
  $candidates = @(5..20 | ForEach-Object { "M$_ World Championship" }) + @(($year - 2)..($year + 1) | ForEach-Object { "MSC/$_" })
  $texts = Get-PageTexts $candidates            # missing pages are simply not returned
  $events = foreach ($title in $texts.Keys) {
    $start = $null
    if ($texts[$title] -match '\|\s*sdate\s*=\s*(\d{4}-\d{2}-\d{2})') { $start = $matches[1] }
    elseif ($texts[$title] -match '\|\s*edate\s*=\s*(\d{4}-\d{2}-\d{2})') { $start = $matches[1] }
    if ($start) { [pscustomobject]@{ Page = $title; Start = $start } }
  }
  $taken = 0
  foreach ($ev in ($events | Sort-Object Start -Descending)) {
    if ($taken -ge $InternationalEvents) { break }
    if ($ev.Start -gt (Get-Date).ToString("yyyy-MM-dd")) { continue }   # not started yet
    if ((Add-Tournament "INTL" $ev.Page) -gt 0) { $used += $ev.Page; $taken++ }
  }
} catch {
  Write-Host "   FAILED: $($_.Exception.Message)" -ForegroundColor Red
  $failedCount++
}
Write-Host ""
Write-Host ("Used: " + ($used -join ", "))

# Safety: if Liquipedia refused us (or very little came back), keep the previous file
if ($failedCount -gt 0 -or $all.Count -lt $MinGames) {
  Write-Host "Only $($all.Count) games, $failedCount tournaments failed - NOT saving (previous data kept)" -ForegroundColor Red
  exit 1
}
$all | ConvertTo-Json -Depth 5 -Compress | Out-File -Encoding utf8 $OutFile
Write-Host ""
Write-Host "Saved $($all.Count) games to $OutFile"
Write-Host "Next: powershell -ExecutionPolicy Bypass -File tools\build-pro-data.ps1"
