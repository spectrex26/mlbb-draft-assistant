# =====================================================================
#  APP ICON MAKER  (tools/make-icons.ps1)
#  Draws the app icon (gold hexagon + crossed swords on dark blue) as PNG
#  files in images/icons/. Run again if you change the design.
#     powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
#  Keep this file plain ASCII (Windows PowerShell 5.1).
# =====================================================================
Add-Type -AssemblyName System.Drawing
$Root = Split-Path $PSScriptRoot -Parent
$OutDir = Join-Path $Root "images\icons"
New-Item -ItemType Directory -Force $OutDir | Out-Null

function New-Icon([int]$size, [string]$file, [double]$hexScale) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = "AntiAlias"
  $g.TextRenderingHint = "AntiAliasGridFit"

  # Dark blue background with a soft glow
  $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point 0, $size), ([System.Drawing.Color]::FromArgb(255, 12, 32, 72)), ([System.Drawing.Color]::FromArgb(255, 3, 8, 22))
  $g.FillRectangle($bg, 0, 0, $size, $size)

  # Gold hexagon
  $c = $size / 2.0; $r = $size * $hexScale
  $pts = 0..5 | ForEach-Object {
    $a = [Math]::PI / 180 * (60 * $_ - 90)
    New-Object System.Drawing.PointF ([single]($c + $r * [Math]::Cos($a))), ([single]($c + $r * [Math]::Sin($a)))
  }
  $gold = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Point 0, ([int]($c - $r))), (New-Object System.Drawing.Point 0, ([int]($c + $r))), ([System.Drawing.Color]::FromArgb(255, 255, 241, 184)), ([System.Drawing.Color]::FromArgb(255, 154, 106, 20))
  $g.FillPolygon($gold, $pts)
  $edge = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 255, 248, 210)), ([single]($size * 0.012))
  $g.DrawPolygon($edge, $pts)

  # Crossed swords symbol (U+2694) in dark brown
  $font = New-Object System.Drawing.Font "Segoe UI Symbol", ([single]($r * 0.95)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = "Center"; $fmt.LineAlignment = "Center"
  $ink = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 42, 26, 0))
  $g.DrawString([string][char]0x2694, $font, $ink, (New-Object System.Drawing.RectangleF 0, ([single]($size * 0.02)), $size, $size), $fmt)

  $bmp.Save((Join-Path $OutDir $file), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Host "Made images\icons\$file"
}

New-Icon 192 "icon-192.png" 0.40
New-Icon 512 "icon-512.png" 0.40
New-Icon 512 "icon-maskable-512.png" 0.30   # extra padding: phones may crop it into a circle
New-Icon 180 "apple-touch-icon.png" 0.40
