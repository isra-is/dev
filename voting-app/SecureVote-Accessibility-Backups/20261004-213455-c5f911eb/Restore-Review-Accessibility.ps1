param([string]$Root='C:\dev\voting-app')
$ErrorActionPreference='Stop'
if(Get-NetTCPConnection -State Listen -LocalPort 8081 -ErrorAction SilentlyContinue){throw 'Stop Expo with Ctrl+C first.'}
$items=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'restore.json') -Raw|ConvertFrom-Json
foreach($item in $items){$target=Join-Path $Root $item.path;if(!(Test-Path -LiteralPath $target) -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLower() -ne $item.new){throw "Changed file: $target. Review before restoring."}}
foreach($item in $items){$target=Join-Path $Root $item.path;if($item.existed){Copy-Item -LiteralPath (Join-Path $PSScriptRoot ('files/'+$item.path)) -Destination $target -Force}else{Remove-Item -LiteralPath $target}}
Write-Host 'Previous review/results source restored. Restart Expo with --clear.'
