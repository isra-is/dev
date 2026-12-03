param([string]$Root='C:\dev')
$ErrorActionPreference='Stop'
foreach($port in @(4000,8081)){
 if(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue){throw "Stop backend and Expo first (port $port)."}
}
$records=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'restore.json') -Raw|ConvertFrom-Json
foreach($item in $records){
 $target=Join-Path $Root $item.path
 if(!(Test-Path -LiteralPath $target) -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLower() -ne $item.new){throw "File changed since installation: $target. Review before restoring."}
 if($item.existed -and !(Test-Path -LiteralPath (Join-Path $PSScriptRoot ('files/'+$item.path)))){throw "Missing backup for $target. No files restored."}
}
foreach($item in $records){
 $target=Join-Path $Root $item.path
 if($item.existed){Copy-Item -LiteralPath (Join-Path $PSScriptRoot ('files/'+$item.path)) -Destination $target -Force}
 else{Remove-Item -LiteralPath $target}
}
Write-Host 'Previous source restored. Restart backend and Expo. Database and blockchain were not changed.' -ForegroundColor Green
