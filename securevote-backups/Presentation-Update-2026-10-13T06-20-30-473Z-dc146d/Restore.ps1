$ErrorActionPreference = 'Stop'
& node (Join-Path $PSScriptRoot 'install.cjs') restore $PSScriptRoot
if ($LASTEXITCODE -ne 0) { throw 'Restore stopped. Send the message above.' }
