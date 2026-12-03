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

# ---------- 1. Which tournaments to collect (edit this list) ----------
# Each entry is a Liquipedia page. All its sub-pages (Regular Season,
# Playoffs, ...) are collected automatically.
$Tournaments = @(
  @{ Region = "ID";   Page = "MPL/Indonesia/Season 17" },
  @{ Region = "ID";   Page = "MPL/Indonesia/Season 18" },
  @{ Region = "PH";   Page = "MPL/Philippines/Season 17" },
  @{ Region = "PH";   Page = "MPL/Philippines/Season 18" },
  @{ Region = "MY";   Page = "MPL/Malaysia/Season 17" },
  @{ Region = "MY";   Page = "MPL/Malaysia/Season 18" },
  @{ Region = "SG";   Page = "MPL/Singapore/Season 11" },
  @{ Region = "SG";   Page = "MPL/Singapore/Season 12" },
  @{ Region = "KH";   Page = "MPL/Cambodia/Season 10" },
  @{ Region = "KH";   Page = "MPL/Cambodia/Season 11" },
  @{ Region = "MENA"; Page = "MPL/MENA/Season 9" },
  @{ Region = "MENA"; Page = "MPL/MENA/Season 10" },
  @{ Region = "TR";   Page = "MTC Turkiye Championship/Season 7" },
  @{ Region = "TR";   Page = "MTC Turkiye Championship/Season 8" },
  @{ Region = "INTL"; Page = "M7 World Championship" },
  @{ Region = "INTL"; Page = "MSC/2026" }
)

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

# ---------- 4. Run ----------
$all = @()
$seen = @{}
foreach ($t in $Tournaments) {
  Write-Host "Collecting $($t.Page) ..."
  try {
    $titles = @(Get-TournamentPages $t.Page)
    $texts = Get-PageTexts $titles
    $count = 0
    foreach ($title in $texts.Keys) {
      foreach ($g in (Get-Games $texts[$title] $t.Region $t.Page $title)) {
        # The same game can appear on two pages - keep it once
        $key = "$($g.date)|$($g.team1)|$($g.team2)|$($g.t1h -join ',')|$($g.t2h -join ',')"
        if ($seen.ContainsKey($key)) { continue }
        $seen[$key] = $true
        $all += $g
        $count++
      }
    }
    Write-Host "   $count games from $($titles.Count) pages"
  } catch {
    Write-Host "   FAILED: $($_.Exception.Message)" -ForegroundColor Red
  }
}

$all | ConvertTo-Json -Depth 5 -Compress | Out-File -Encoding utf8 $OutFile
Write-Host ""
Write-Host "Saved $($all.Count) games to $OutFile"
Write-Host "Next: powershell -ExecutionPolicy Bypass -File tools\build-pro-data.ps1"
