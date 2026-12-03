[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Set-Location -LiteralPath $PSScriptRoot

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