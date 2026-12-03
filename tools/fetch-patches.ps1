# =====================================================================
#  PATCH COLLECTOR  (tools/fetch-patches.ps1)
# ---------------------------------------------------------------------
#  Downloads MLBB patch pages from Liquipedia: release date and which
#  heroes were buffed / nerfed / adjusted / revamped.
#  Writes js/data/patches.js
#
#  Run:  powershell -ExecutionPolicy Bypass -File tools\fetch-patches.ps1
#  Source: Liquipedia (CC-BY-SA 3.0). 2 seconds between requests.
# =====================================================================

$SinceDate = "2025-09-01"     # ignore patches older than this
$Root      = Split-Path $PSScriptRoot -Parent
$OutFile   = Join-Path $Root "js\data\patches.js"
$Api       = "https://liquipedia.net/mobilelegends/api.php"
$Headers   = @{ "User-Agent" = "MLBBDraftAssistant/0.2 (personal fan project; non-commercial)"; "Accept-Encoding" = "gzip" }

function Invoke-Api([string]$query) {
  Start-Sleep -Seconds 2
  return Invoke-RestMethod -Headers $Headers -Uri ($Api + "?" + $query + "&format=json")
}

# Hero name -> id (from js/data/heroes.js)
$heroJs = Get-Content (Join-Path $Root "js\data\heroes.js") -Raw
$nameToId = @{}
foreach ($m in [regex]::Matches($heroJs, 'hero\((\d+),\s*"([^"]+)"')) {
  $nameToId[($m.Groups[2].Value.ToLower() -replace "[^a-z0-9]", "")] = [int]$m.Groups[1].Value
}

# 1. All "Patch x.y.z" pages
$list = Invoke-Api "action=query&list=allpages&aplimit=500&apprefix=Patch%20"
$titles = @($list.query.allpages.title | Where-Object { $_ -match '^Patch \d' })

# 2. Download content, 50 pages per request
$patches = @()
for ($i = 0; $i -lt $titles.Count; $i += 50) {
  $batch = $titles[$i..([Math]::Min($i + 49, $titles.Count - 1))]
  $r = Invoke-Api ("action=query&prop=revisions&rvprop=content&rvslots=main&titles=" + [uri]::EscapeDataString(($batch -join "|")))
  foreach ($p in $r.query.pages.PSObject.Properties.Value) {
    if (-not $p.revisions) { continue }
    $text = $p.revisions[0].slots.main.'*'
    if ($text -notmatch '\|\s*release\s*=\s*(\d{4}-\d{2}-\d{2})') { continue }
    $release = $matches[1]
    if ($release -lt $SinceDate) { continue }

    # 3. One {{Herobc...}} block per changed hero: read hero + type
    $changes = [ordered]@{}
    foreach ($chunk in ([regex]::Split($text, '\{\{Herobc') | Select-Object -Skip 1)) {
      if ($chunk -notmatch '\|\s*hero\s*=\s*([^\r\n|]+)') { continue }
      $id = $nameToId[($matches[1].Trim().ToLower() -replace "[^a-z0-9]", "")]
      if (-not $id) { continue }
      $type = "adjust"
      if ($chunk -match '\|\s*type\s*=\s*([A-Za-z]+)') { $type = $matches[1].ToLower() }
      if ($type -like "adjust*") { $type = "adjust" }
      if ($type -notin @("buff", "nerf", "adjust", "revamp")) { $type = "adjust" }
      $changes["$id"] = $type
    }
    $patches += [pscustomobject]@{ name = ($p.title -replace '^Patch ', ''); release = $release; changes = $changes }
  }
}
$patches = @($patches | Sort-Object release)
# Safety: never replace good data with an empty result (e.g. Liquipedia refused us)
if ($patches.Count -lt 1) { Write-Host "No patches downloaded - keeping the existing js/data/patches.js" -ForegroundColor Red; exit 1 }

# 4. Write js/data/patches.js
# Use the newest patch date (not today) so the file only changes when the data changes
$today = ($patches | Select-Object -Last 1).release
$rows = $patches | ForEach-Object {
  $c = ($_.changes.GetEnumerator() | ForEach-Object { '"' + $_.Key + '":"' + $_.Value + '"' }) -join ","
  '    { name: "' + $_.name + '", release: "' + $_.release + '", changes: {' + $c + '} }'
}
@"
/* =====================================================================
   PATCH HISTORY  (js/data/patches.js) - GENERATED FILE.
   Re-create with tools\fetch-patches.ps1
   Source: Liquipedia (CC-BY-SA 3.0). Newest patch: $today
   changes: { heroId: "buff" | "nerf" | "adjust" | "revamp" }

   You can also add a patch by hand (copy a line, newest at the bottom).
   ===================================================================== */
window.MLBB = window.MLBB || {};
MLBB.patches = [
$($rows -join ",`n")
];
"@ | Out-File -Encoding utf8 $OutFile

Write-Host "Wrote $($patches.Count) patches to js\data\patches.js"
$patches | ForEach-Object { Write-Host ("   {0,-8} {1}  {2} hero changes" -f $_.name, $_.release, $_.changes.Count) }
