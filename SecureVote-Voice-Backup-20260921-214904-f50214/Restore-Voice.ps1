$ErrorActionPreference = 'Stop'
$running = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq 8081 })
if ($running.Count -gt 0) { throw 'Stop Expo before restoring code.' }
$entries = Get-Content "$PSScriptRoot\restore-manifest.json" -Raw | ConvertFrom-Json
foreach ($entry in $entries) {
    if ($entry.existed) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot ([string]$entry.path)) -Destination $entry.target -Force }
    elseif (Test-Path $entry.target) { Remove-Item -LiteralPath $entry.target }
}
Write-Host 'Previous frontend files restored. Restart Expo with --clear.'
