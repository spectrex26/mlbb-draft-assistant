# =====================================================================
#  HERO PORTRAIT DOWNLOADER  (tools/fetch-hero-images.ps1)
# ---------------------------------------------------------------------
#  Downloads the official square hero portraits listed on
#  https://www.mobilelegends.com/hero into images/heroes/
#  File names match the app: "Yi Sun-shin" -> yi-sun-shin.png
#
#  Run:  powershell -ExecutionPolicy Bypass -File tools\fetch-hero-images.ps1
#  Existing images are skipped. Use -Force to download all again.
#
#  Images are (c) Moonton. Used in this fan-made, non-commercial tool.
#  Keep this file plain ASCII (Windows PowerShell 5.1).
# =====================================================================
param([switch]$Force)

$Root   = Split-Path $PSScriptRoot -Parent
$OutDir = Join-Path $Root "images\heroes"
New-Item -ItemType Directory -Force $OutDir | Out-Null

# Same rule as slug() in js/ui/dom.js
function Get-Slug([string]$name) {
  return (($name.ToLower() -replace '[^a-z0-9]+', '-') -replace '(^-|-$)', '')
}

# 1. Official hero list (the same request the official hero page makes)
$body = '{"pageSize":200,"pageIndex":1,"filters":[],"sorts":[{"data":{"field":"hero_id","order":"desc"},"type":"sequence"}],"object":[]}'
try {
  $list = Invoke-RestMethod -Method Post -ContentType "application/json" -Body $body "https://api.gms.moontontech.com/api/gms/source/2669606/2756564"
} catch {
  # Not fatal: existing portraits stay, we just try again next time
  Write-Host "Official hero list not reachable today: $($_.Exception.Message)" -ForegroundColor Yellow
  exit 0
}
$heroes = $list.data.records | ForEach-Object { $_.data.hero.data }
Write-Host "Official list: $($heroes.Count) heroes"

# 2. Our hero names (from js/data/heroes.js) to check nothing is missing
$heroJs = Get-Content (Join-Path $Root "js\data\heroes.js") -Raw
$ourNames = [regex]::Matches($heroJs, 'hero\(\d+,\s*"([^"]+)"') | ForEach-Object { $_.Groups[1].Value }

# 3. Download
$done = 0; $skipped = 0; $failed = @()
foreach ($h in $heroes) {
  $file = Join-Path $OutDir ((Get-Slug $h.name) + ".png")
  if ((Test-Path $file) -and -not $Force) { $skipped++; continue }
  try {
    Invoke-WebRequest -UseBasicParsing -Uri $h.head -OutFile $file
    $done++
    Start-Sleep -Milliseconds 200   # be gentle with the server
  } catch {
    $failed += $h.name
  }
}
Write-Host "Downloaded $done, skipped $skipped (already there), failed $($failed.Count) $($failed -join ', ')"

# 4. Which of OUR heroes still have no image?
$missing = $ourNames | Where-Object { -not (Test-Path (Join-Path $OutDir ((Get-Slug $_) + ".png"))) }
if ($missing) { Write-Host ("No image for: " + ($missing -join ", ")) -ForegroundColor Yellow }
else { Write-Host "Every hero in heroes.js has an image." -ForegroundColor Green }
