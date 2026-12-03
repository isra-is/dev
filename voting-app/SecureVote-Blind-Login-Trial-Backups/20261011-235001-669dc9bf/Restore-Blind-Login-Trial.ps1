param([string]$Root='C:\dev\voting-app')
$ErrorActionPreference='Stop'
if(Get-NetTCPConnection -State Listen -LocalPort 8081 -ErrorAction SilentlyContinue){throw 'Stop Expo using Ctrl+C first.'}
$records=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'restore.json') -Raw | ConvertFrom-Json
foreach($item in $records){
  $target=Join-Path $Root $item.path
  if(!(Test-Path -LiteralPath $target) -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $item.new){throw "This file changed after installation: $($item.path). Review before restoring."}
  if($item.existed){$saved=Join-Path $PSScriptRoot ('files/'+$item.path);if(!(Test-Path -LiteralPath $saved) -or (Get-FileHash -LiteralPath $saved -Algorithm SHA256).Hash.ToLowerInvariant() -ne $item.before){throw "Backup is incomplete or changed: $($item.path)"}}
}
foreach($item in $records){
  $target=Join-Path $Root $item.path
  if($item.existed){Copy-Item -LiteralPath (Join-Path $PSScriptRoot ('files/'+$item.path)) -Destination $target -Force}
  else{Remove-Item -LiteralPath $target}
}
Write-Host 'Login trial removed; previous login restored. Restart Expo with --clear.' -ForegroundColor Green
