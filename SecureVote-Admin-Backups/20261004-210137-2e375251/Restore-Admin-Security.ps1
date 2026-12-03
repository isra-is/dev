param([string]$Root='C:\dev')
$ErrorActionPreference='Stop'
foreach($port in @(4000,8081)){if(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue){throw "Stop backend and Expo first (port $port)."}}
Write-Warning 'Restoring old code removes the new MFA enforcement. Keep the app offline until repaired. The database and MFA key will NOT be restored or deleted.'
if((Read-Host 'Type RESTORE to restore only the previous source files') -cne 'RESTORE'){throw 'Cancelled'}
$items=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'restore.json') -Raw|ConvertFrom-Json
foreach($item in $items){$target=Join-Path $Root $item.path;if(!(Test-Path -LiteralPath $target) -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLower() -ne $item.new){throw "File changed since installation: $target. Restore manually after review."}}
foreach($item in $items){$target=Join-Path $Root $item.path;if($item.existed){Copy-Item -LiteralPath (Join-Path $PSScriptRoot ('files/'+$item.path)) -Destination $target -Force}else{Remove-Item -LiteralPath $target}}
Write-Host 'Previous source restored. Keep the database and key backups private.'
