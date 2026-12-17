# =====================================================================
#  NOTE: keep this file plain ASCII (Windows PowerShell 5.1 misreads
#  other characters). Write special letters as JS escapes, e.g. \u00fc = u-umlaut.
#  BUILD PRO DATA  (tools/build-pro-data.ps1)
# ---------------------------------------------------------------------
#  Reads tools/output/pro-raw.json (made by fetch-pro-matches.ps1),
#  converts Liquipedia hero nicknames into our hero ids, and writes
#  js/data/proMatches.js for the website.
#
#  Run:  powershell -ExecutionPolicy Bypass -File tools\build-pro-data.ps1
# =====================================================================

$Root    = Split-Path $PSScriptRoot -Parent
$RawFile = Join-Path $PSScriptRoot "output\pro-raw.json"
$OutFile = Join-Path $Root "js\data\proMatches.js"

# ---------- 1. Our hero list (read from js/data/heroes.js) ----------
$heroJs = Get-Content (Join-Path $Root "js\data\heroes.js") -Raw
$nameToId = @{}
foreach ($m in [regex]::Matches($heroJs, 'hero\((\d+),\s*"([^"]+)"')) {
  $key = ($m.Groups[2].Value.ToLower() -replace "[^a-z0-9]", "")
  $nameToId[$key] = [int]$m.Groups[1].Value
}

# ---------- 2. Liquipedia nicknames -> our hero names ----------
# Add a line here if the build reports an "unknown hero code".
# A code mapped to "" is ignored on purpose (unclear meaning).
$Aliases = @{
  "arlot" = "Arlott"; "bal" = "Balmond"; "bea" = "Beatrix"; "bene" = "Benedetta"
  "ceci" = "Cecilion"; "dyr" = "Dyrroth"; "esme" = "Esmeralda"; "fara" = "Faramis"
  "fred" = "Fredrinn"; "gatot" = "Gatotkaca"; "gs" = "Gusion"; "guin" = "Guinevere"
  "haya" = "Hayabusa"; "hel" = "Helcurt"; "kag" = "Kagura"; "khu" = "Khufra"
  "lance" = "Lancelot"; "lapu" = "Lapu-Lapu"; "lapulapu" = "Lapu-Lapu"; "leo" = "Leomord"
  "loli" = "Lolita"; "luo" = "Luo Yi"; "mathil" = "Mathilda"; "melis" = "Melissa"
  "mino" = "Minotaur"; "minsi" = "Minsitthar"; "nova" = "Novaria"; "obsi" = "Obsidia"
  "paq" = "Paquito"; "paqu" = "Paquito"; "paqui" = "Paquito"; "phove" = "Phoveus"
  "pove" = "Phoveus"; "rafa" = "Rafaela"; "sele" = "Selena"; "teri" = "Terizla"
  "teriz" = "Terizla"; "valen" = "Valentina"; "wan" = "Wanwan"; "xb" = "X.Borg"
  "yss" = "Yi Sun-shin"; "yu" = "Yu Zhong"; "yz" = "Yu Zhong"; "zx" = "Zhuxin"
  "jh" = "Jawhead"; "jaw" = "Jawhead"; "iri" = "Irithel"; "wu zetian" = "Zetian"; "wuzetian" = "Zetian"
  "cecil" = "Cecilion"; "rora" = "Aurora"
  "yi" = "Yin"     # checked: on those pages Yi Sun-shin is written "yss", Yin never as "yin"
  "val" = ""; "none" = ""
}

$unknown = @{}
function Get-HeroId([string]$code) {
  if (-not $code) { return $null }
  $k = ($code.ToLower().Trim() -replace "[^a-z0-9]", "")
  if ($nameToId.ContainsKey($k)) { return $nameToId[$k] }
  $raw = $code.ToLower().Trim()
  $alias = $Aliases[$raw]; if ($null -eq $alias) { $alias = $Aliases[$k] }
  if ($alias -eq "") { return $null }   # deliberately ignored
  if ($alias) {
    $ak = ($alias.ToLower() -replace "[^a-z0-9]", "")
    if ($nameToId.ContainsKey($ak)) { return $nameToId[$ak] }
  }
  # Automatic guess for a new nickname: it must be the START of exactly ONE
  # hero name (e.g. "hira" -> Hirara). Ambiguous ones ("val") are not guessed.
  if ($k.Length -ge 3) {
    $hits = @($nameToId.Keys | Where-Object { $_.StartsWith($k) })
    if ($hits.Count -eq 1) { return $nameToId[$hits[0]] }
  }
  $script:unknown[$raw] = 1 + [int]$script:unknown[$raw]
  return $null
}

# ---------- 3. Convert every game ----------
$raw = Get-Content $RawFile -Raw | ConvertFrom-Json
if (@($raw).Count -lt 300) { Write-Host "Raw data has only $(@($raw).Count) games - NOT building (previous data kept)" -ForegroundColor Red; exit 1 }
$lines = New-Object System.Collections.Generic.List[string]
$skipped = 0
foreach ($g in $raw) {
  $t1 = @($g.t1h | ForEach-Object { Get-HeroId $_ })
  $t2 = @($g.t2h | ForEach-Object { Get-HeroId $_ })
  if (($t1 + $t2 | Where-Object { $_ }).Count -ne 10 -or -not $g.date) { $skipped++; continue }
  $b1 = @($g.t1b | ForEach-Object { Get-HeroId $_ } | Where-Object { $_ })
  $b2 = @($g.t2b | ForEach-Object { Get-HeroId $_ } | Where-Object { $_ })
  $side = if ($g.side1 -eq "red") { "r" } else { "b" }
  $len = if ($g.length) { $g.length } else { 0 }
  $lines.Add(('["{0}","{1}",[{2}],[{3}],[{4}],[{5}],{6},"{7}",{8}]' -f `
    $g.date, $g.region, ($t1 -join ","), ($t2 -join ","), ($b1 -join ","), ($b2 -join ","), $g.winner, $side, $len))
}

# Name of the international event actually used, e.g. "M8" or "MSC 2026"
# (so the label follows the data instead of being typed by hand)
$intlNames = @($raw | Where-Object { $_.region -eq "INTL" -and $_.tournament } | ForEach-Object { $_.tournament } | Sort-Object -Unique | ForEach-Object {
  ($_ -replace ' World Championship$', '') -replace '/', ' '
})
$intlLabel = if ($intlNames.Count) { $intlNames -join " / " } else { "International" }

# ---------- 4. Write js/data/proMatches.js ----------
# Use the newest game date (not today) so the file only changes when the data changes
$today = ($raw | Where-Object { $_.date } | ForEach-Object { $_.date } | Sort-Object | Select-Object -Last 1)
$header = @"
/* =====================================================================
   PRO MATCH DATA  (js/data/proMatches.js) - GENERATED FILE, don't edit by hand.
   Re-create it with tools\fetch-pro-matches.ps1 then tools\build-pro-data.ps1

   Source: Liquipedia (https://liquipedia.net/mobilelegends), CC-BY-SA 3.0
   Newest game: $today   Games: $($lines.Count)

   One game = [date, region, team1 heroes, team2 heroes, team1 bans,
               team2 bans, winner (1 or 2), team1 side ("b"/"r"), length in seconds]
   ===================================================================== */
window.MLBB = window.MLBB || {};
MLBB.proData = {
  source: "Liquipedia (CC-BY-SA 3.0)",
  collected: "$today",
  regions: { ID: "MPL Indonesia", PH: "MPL Philippines", MY: "MPL Malaysia", SG: "MPL Singapore", KH: "MPL Cambodia", MENA: "MPL MENA", TR: "MTC T\u00fcrkiye", INTL: "$intlLabel" },
  games: [
"@
$body = ($lines | ForEach-Object { "    " + $_ }) -join ",`n"
($header + "`n" + $body + "`n  ]`n};`n") | Out-File -Encoding utf8 $OutFile

Write-Host "Wrote $($lines.Count) games to js\data\proMatches.js ($skipped skipped)"
# Saved next to this script (and uploaded) so the GitHub check can open an alert
$unknownFile = Join-Path $PSScriptRoot "unknown-codes.txt"
if ($unknown.Count) {
  Write-Host "Unknown hero codes (add them to `$Aliases):" -ForegroundColor Yellow
  $lines2 = $unknown.GetEnumerator() | Sort-Object Value -Descending | ForEach-Object { "$($_.Key) x$($_.Value)" }
  $lines2 | ForEach-Object { Write-Host "   $_" }
  $lines2 | Out-File -Encoding utf8 $unknownFile     # read by tools\check-data.ps1
} elseif (Test-Path $unknownFile) {
  Remove-Item $unknownFile
}
