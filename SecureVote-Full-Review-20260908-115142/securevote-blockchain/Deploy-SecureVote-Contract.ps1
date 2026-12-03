[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Set-Location -LiteralPath $PSScriptRoot

$rpcBody = '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}'

try {
  $chain = Invoke-RestMethod `
    -Uri 'http://127.0.0.1:8545' `
    -Method Post `
    -ContentType 'application/json' `
    -Body $rpcBody `
    -TimeoutSec 3
} catch {
  throw 'The local blockchain is not running. Start it in Terminal 1 first.'
}

if (-not $chain.result) {
  throw 'The service on port 8545 did not return an Ethereum chain ID.'
}

$chainId = [Convert]::ToInt64(([string]$chain.result).Substring(2), 16)

if ($chainId -ne 31337) {
  throw "Expected local chain ID 31337, but received $chainId."
}

Write-Host ''
Write-Host 'Deploying the SecureVote proof contract...' -ForegroundColor Cyan

$savedErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'

try {
  $deployOutput = & npx.cmd hardhat run scripts/deploy-local.ts --network localhost 2>&1
  $deployExitCode = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $savedErrorActionPreference
}

$deployOutput

if ($deployExitCode -ne 0) {
  throw "SecureVote contract deployment failed with exit code $deployExitCode."
}

Write-Host ''
Write-Host 'Verifying the saved deployment...' -ForegroundColor Cyan

$savedErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'

try {
  $verifyOutput = & npx.cmd hardhat run scripts/verify-local-deployment.ts --network localhost 2>&1
  $verifyExitCode = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $savedErrorActionPreference
}

$verifyOutput

if ($verifyExitCode -ne 0) {
  throw "Deployment verification failed with exit code $verifyExitCode."
}

Write-Host ''
Write-Host 'Step 2B local deployment completed successfully.' -ForegroundColor Green
Write-Host 'Keep Terminal 1 open while using this local blockchain.'
Write-Host 'If the local blockchain is restarted, run this deployment helper again.'