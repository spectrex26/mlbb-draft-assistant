# =====================================================================
#  ADD NEW HEROES AUTOMATICALLY  (tools/sync-heroes.ps1)
# ---------------------------------------------------------------------
#  Reads the official hero list (https://www.mobilelegends.com/hero) and
#  adds any hero that js/data/heroes.js doesn't have yet, so a new hero
#  appears in the app without anyone editing files.
#
#  Taken from the official data:  name, role, lane, speciality, damage type
#  (from the skill text), and the 4 official bars: durability, offense,
#  ability effects, difficulty.
#  ESTIMATED (marked "verify"): the 0-3 ratings, playstyle and power spike,
#  worked out from the official values with the simple rules below. Real
#  pick / ban / win data then corrects the hero's META score.
#
#  Runs every day in GitHub Actions. Run by hand:
#     powershell -ExecutionPolicy Bypass -File tools\sync-heroes.ps1
#  Keep this file plain ASCII (Windows PowerShell 5.1).
# =====================================================================

param([string]$HeroFile = "")   # optional: another heroes.js (used for testing)
$Root = Split-Path $PSScriptRoot -Parent
if (-not $HeroFile) { $HeroFile = Join-Path $Root "js\data\heroes.js" }

try {
  $body = '{"pageSize":300,"pageIndex":1,"filters":[],"sorts":[{"data":{"field":"hero_id","order":"desc"},"type":"sequence"}],"object":[]}'
  $list = Invoke-RestMethod -Method Post -ContentType "application/json" -Body $body "https://api.gms.moontontech.com/api/gms/source/2669606/2756564"
} catch {
  Write-Host "Official hero list not reachable today - nothing changed." -ForegroundColor Yellow
  exit 0
}

$js = [IO.File]::ReadAllText($HeroFile)
function Get-Key([string]$n) { return ($n.ToLower() -replace "[^a-z0-9]", "") }
$known = @{}
$maxId = 0
foreach ($m in [regex]::Matches($js, 'hero\((\d+),\s*"([^"]+)"')) {
  $known[(Get-Key $m.Groups[2].Value)] = $true
  $maxId = [Math]::Max($maxId, [int]$m.Groups[1].Value)
}

$laneMap = @{ "jungling" = "Jungle"; "exp lane" = "EXP"; "gold lane" = "Gold"; "mid lane" = "Mid"; "roaming" = "Roam" }
function Clamp3([double]$v) { return [int][Math]::Max(0, [Math]::Min(3, [Math]::Round($v))) }
function Q([string]$s) { return '"' + ($s -replace '"', "'") + '"' }
function QList($arr) { return "[" + (($arr | ForEach-Object { Q $_ }) -join ", ") + "]" }

$newLines = @()
foreach ($rec in $list.data.records) {
  $h = $rec.data.hero.data
  if (-not $h.name -or $known.ContainsKey((Get-Key $h.name))) { continue }

  $roles = @($h.sortlabel | Where-Object { $_ })
  if (-not $roles.Count) { $roles = @("Fighter") }
  $lanes = @($h.roadsortlabel | Where-Object { $_ } | ForEach-Object { $laneMap[$_.ToLower()] } | Where-Object { $_ })
  if (-not $lanes.Count) { $lanes = @("EXP") }
  $spec = @($h.speciality | Where-Object { $_ })
  if (-not $spec.Count) { $spec = @("Damage") }

  # Damage type from the official skill descriptions
  $skillText = ($h.heroskilllist | ConvertTo-Json -Depth 8 -Compress)
  $phys = ([regex]::Matches($skillText, "Physical Damage")).Count
  $mag = ([regex]::Matches($skillText, "Magic Damage")).Count
  $damage = "Physical"
  if ($mag -gt 0 -and $phys -gt 0) { $damage = "Mixed" } elseif ($mag -gt $phys) { $damage = "Magic" }

  # Official bars (0-100): durability, offense, ability effects, difficulty
  $bars = @($h.abilityshow | ForEach-Object { [double]$_ })
  while ($bars.Count -lt 4) { $bars += 50 }
  $has = { param($s) $spec -contains $s }
  $main = $roles[0]

  $cc       = Clamp3 ($bars[2] / 100 * 3)
  $tank     = Clamp3 ($bars[0] / 100 * 3)
  $burst    = Clamp3 ($bars[1] / 100 * 3)
  $mobility = if (& $has "Chase") { 3 } elseif (& $has "Charge") { 2 } elseif ($main -eq "Assassin") { 3 } else { 1 }
  $sustain  = if (& $has "Regen") { 2 } elseif ($main -eq "Support") { 1 } else { 0 }
  $engage   = if (& $has "Initiator") { 3 } elseif ((& $has "Charge") -or $main -eq "Tank") { 2 } else { 1 }
  $peel     = if ((& $has "Guard") -or $main -eq "Support") { 2 } else { 0 }
  $poke     = if (& $has "Poke") { 3 } elseif ($main -eq "Mage") { 1 } else { 0 }
  $push     = if (& $has "Push") { 3 } elseif ($main -eq "Marksman") { 2 } else { 1 }

  $styles = @("Teamfight")
  if ($main -eq "Assassin" -or (& $has "Chase") -or (& $has "Finisher")) { $styles = @("Pickoff", "Teamfight") }
  if (& $has "Push") { $styles = @("Splitpush") + $styles }
  $spike = if ($main -eq "Marksman") { "Late" } elseif ((& $has "Burst") -and $main -eq "Assassin") { "Mid" } else { "Mid" }

  $id = [int]$h.heroid
  if ($id -le $maxId -or $id -le 0) { $id = $maxId + 1 }
  $maxId = $id

  $line = "    hero($id, $(Q $h.name), $(QList $roles), $(QList $lanes), $(QList $styles), $(Q $damage), $(Q $spike), $(QList $spec), " +
          "[$cc, $tank, $sustain, $mobility, $burst, $engage, $peel, $poke, $push], [], true)"
  $newLines += $line
  $known[(Get-Key $h.name)] = $true
  Write-Host "New hero added: $($h.name) ($($roles -join '/'), $($lanes -join '/'), $damage) - ratings estimated"
}

if (-not $newLines.Count) { Write-Host "No new heroes."; exit 0 }

# Insert before the end of the HEROES list ("  ];" after the last hero line)
$idx = $js.LastIndexOf("hero(")
$end = $js.IndexOf("`n  ];", $idx)
if ($idx -lt 0 -or $end -lt 0) { Write-Host "Could not find the hero list - nothing changed." -ForegroundColor Red; exit 1 }
$lineEnd = $js.LastIndexOf(")", $end)
$insert = ",`n    // ---- Added automatically from the official hero list (ratings are estimates) ----`n" + ($newLines -join ",`n")
$js = $js.Substring(0, $lineEnd + 1) + $insert + $js.Substring($lineEnd + 1)
[IO.File]::WriteAllText($HeroFile, $js, (New-Object Text.UTF8Encoding $false))
Write-Host "Added $($newLines.Count) hero(es) to js\data\heroes.js"
