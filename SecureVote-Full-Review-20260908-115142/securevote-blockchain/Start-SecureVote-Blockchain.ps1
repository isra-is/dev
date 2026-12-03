[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Set-Location -LiteralPath $PSScriptRoot

if (-not (Test-Path -LiteralPath '.\hardhat.config.ts' -PathType Leaf)) {
  throw 'Run this helper from the SecureVote blockchain project.'
}

$rpcBody = '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}'
$existingChain = $null

try {
  $existingChain = Invoke-RestMethod `
    -Uri 'http://127.0.0.1:8545' `
    -Method Post `
    -ContentType 'application/json' `
    -Body $rpcBody `
    -TimeoutSec 2
} catch {
  $existingChain = $null
}

if ($null -ne $existingChain -and $existingChain.result) {
  $chainId = [Convert]::ToInt64(
    ([string]$existingChain.result).Substring(2),
    16
  )

  if ($chainId -ne 31337) {
    throw "Port 8545 is already serving unexpected chain ID $chainId."
  }

  Write-Host 'SecureVote local blockchain is already running.' -ForegroundColor Green
  Write-Host 'Keep its original terminal open and use the deployment command.'
  return
}

Write-Host ''
Write-Host 'Starting the SecureVote local development blockchain...' -ForegroundColor Cyan
Write-Host 'RPC address: http://127.0.0.1:8545'
Write-Host 'Chain ID: 31337'
Write-Host ''
Write-Host 'Keep this terminal open. Press Ctrl+C only when you finish testing.' -ForegroundColor Yellow
Write-Host 'The displayed accounts and keys are development-only. Never send real funds to them.' -ForegroundColor Yellow
Write-Host ''

$savedErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'

try {
  & npx.cmd hardhat node
  $exitCode = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $savedErrorActionPreference
}

if ($exitCode -ne 0) {
  throw "The local blockchain stopped with exit code $exitCode."
}