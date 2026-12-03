param([string]$Root = 'C:\dev')
$ErrorActionPreference = 'Stop'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js was not found. Use the same laptop where SecureVote runs.' }
& node (Join-Path $PSScriptRoot 'install.cjs') install $Root
if ($LASTEXITCODE -ne 0) { throw 'Update stopped. Send the message above. Do not replace files manually.' }
