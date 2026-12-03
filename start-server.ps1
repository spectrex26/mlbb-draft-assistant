# =====================================================================
#  Tiny local web server for testing (no installs needed)
#  Run in PowerShell from this folder:
#      powershell -ExecutionPolicy Bypass -File start-server.ps1
#  Then open:  http://localhost:5500
#  Stop it with Ctrl + C
# =====================================================================
param([int]$Port = 5500)

$root = $PSScriptRoot
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "MLBB Draft Assistant running at http://localhost:$Port  (Ctrl+C to stop)"

$types = @{
  ".html" = "text/html; charset=utf-8"; ".js" = "text/javascript; charset=utf-8"
  ".css"  = "text/css; charset=utf-8";  ".json" = "application/json"
  ".png"  = "image/png"; ".jpg" = "image/jpeg"; ".webp" = "image/webp"; ".svg" = "image/svg+xml"
  ".ico"  = "image/x-icon"
}

while ($listener.IsListening) {
  $context = $listener.GetContext()
  $path = [System.Uri]::UnescapeDataString($context.Request.Url.AbsolutePath)
  if ($path -eq "/") { $path = "/index.html" }
  $file = Join-Path $root ($path.TrimStart("/") -replace "/", "\")
  $full = [System.IO.Path]::GetFullPath($file)

  if ($full.StartsWith($root) -and (Test-Path $full -PathType Leaf)) {
    $bytes = [System.IO.File]::ReadAllBytes($full)
    $ext = [System.IO.Path]::GetExtension($full).ToLower()
    $context.Response.ContentType = $(if ($types[$ext]) { $types[$ext] } else { "application/octet-stream" })
    $context.Response.Headers.Add("Cache-Control", "no-store")
    $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
  } else {
    $context.Response.StatusCode = 404
  }
  $context.Response.Close()
}
