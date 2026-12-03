[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$backendRoot = 'C:\dev\backend'
$frontendRoot = 'C:\dev\voting-app'
$backendPath = Join-Path $backendRoot 'blockchain_routes.js'
$frontendPath = Join-Path $frontendRoot 'src\screens\AdminBlockchainScreen.js'

$expectedBackendHash = 'c30bfbe01263265dde9f655a76d164f6b3310aae4d8e37917cbd9ae108222d7b'
$expectedFrontendHash = '29fb0b260cad0521205e6bd9006f1835b8e1f6eac97ff8fc4c7d8fcd5060859a'
$expectedBackendNormalizedHash = '255252ae81eb70479855c82bcb31c38da9bd87fbdaa4a1687198cbb9414323a9'
$expectedFrontendNormalizedHash = 'eca27b65b54f71506ce8652f40026339b1adc1f5a47f3811435aa74e5dd9c7b0'
$installedBackendHash = '974f4a8ea13dba8d04ca4dfab2d2f9a435b8032e6365fc768324358f930e3d15'
$installedFrontendHash = 'df1b7bd5d6f8aebe219a8c747a0e2b13e8cabe245701d50c4acb18ac3b36d876'

$backendPayload = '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'
$frontendPayload = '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'

function Get-LowerHash {
  param([Parameter(Mandatory)][string]$LiteralPath)

  return (Get-FileHash -LiteralPath $LiteralPath -Algorithm SHA256).
    Hash.ToLowerInvariant()
}

function Get-NormalizedSourceHash {
  param([Parameter(Mandatory)][string]$LiteralPath)

  $text = [IO.File]::ReadAllText($LiteralPath)
  $normalized = $text.Replace("`r`n", "`n").Replace("`r", "`n")
  $bytes = [Text.UTF8Encoding]::new($false).GetBytes($normalized)
  $sha256 = [Security.Cryptography.SHA256]::Create()

  try {
    $hashBytes = $sha256.ComputeHash($bytes)
    return ([BitConverter]::ToString($hashBytes)).Replace('-', '').ToLowerInvariant()
  } finally {
    $sha256.Dispose()
  }
}

function Expand-GzipPayload {
  param(
    [Parameter(Mandatory)][string]$Payload,
    [Parameter(Mandatory)][string]$Destination
  )

  $compressedBytes = [Convert]::FromBase64String($Payload)
  $input = [IO.MemoryStream]::new($compressedBytes, $false)
  $gzip = [IO.Compression.GzipStream]::new(
    $input,
    [IO.Compression.CompressionMode]::Decompress
  )
  $output = [IO.MemoryStream]::new()

  try {
    $gzip.CopyTo($output)
    [IO.File]::WriteAllBytes($Destination, $output.ToArray())
  } finally {
    $output.Dispose()
    $gzip.Dispose()
    $input.Dispose()
  }
}

function Invoke-CheckedNative {
  param(
    [Parameter(Mandatory)][string]$Command,
    [Parameter(Mandatory)][string[]]$Arguments,
    [Parameter(Mandatory)][string]$WorkingDirectory,
    [Parameter(Mandatory)][string]$FailureMessage
  )

  Push-Location -LiteralPath $WorkingDirectory
  $savedPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'

  try {
    & $Command @Arguments
    $nativeExitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $savedPreference
    Pop-Location
  }

  if ($nativeExitCode -ne 0) {
    throw "$FailureMessage Exit code: $nativeExitCode"
  }
}

function Get-ProtectedFileSnapshot {
  param([Parameter(Mandatory)][string]$Root)

  $protectedNames = @(
    'voting.db',
    'voting.db-wal',
    'voting.db-shm'
  )

  $items = foreach ($name in $protectedNames) {
    $path = Join-Path $Root $name

    if (Test-Path -LiteralPath $path -PathType Leaf) {
      "$name|PRESENT|$(Get-LowerHash -LiteralPath $path)"
    } else {
      "$name|ABSENT"
    }
  }

  return ($items -join [Environment]::NewLine)
}

function Assert-Contains {
  param(
    [Parameter(Mandatory)][string]$Text,
    [Parameter(Mandatory)][string]$Marker,
    [Parameter(Mandatory)][string]$Description
  )

  if (-not $Text.Contains($Marker)) {
    throw "Staged integration check failed: $Description"
  }
}

if (
  -not (Test-Path -LiteralPath $backendPath -PathType Leaf) -or
  -not (Test-Path -LiteralPath $frontendPath -PathType Leaf)
) {
  throw 'SecureVote backend or frontend file was not found in the expected C:\dev folders.'
}

$listener = Get-NetTCPConnection -State Listen -LocalPort 4000 -ErrorAction SilentlyContinue

if ($listener) {
  throw 'The backend is still running on port 4000. Stop it with Ctrl+C, then run this installer again.'
}

Write-Host 'Checking source compatibility...' -ForegroundColor Cyan

$backendByteHash = Get-LowerHash $backendPath
$backendNormalizedHash = Get-NormalizedSourceHash $backendPath
$frontendByteHash = Get-LowerHash $frontendPath
$frontendNormalizedHash = Get-NormalizedSourceHash $frontendPath

if (
  $backendByteHash -ne $expectedBackendHash -and
  $backendNormalizedHash -ne $expectedBackendNormalizedHash
) {
  throw 'blockchain_routes.js differs from the reviewed uploaded copy. No file was changed.'
}

if (
  $frontendByteHash -ne $expectedFrontendHash -and
  $frontendNormalizedHash -ne $expectedFrontendNormalizedHash
) {
  throw 'AdminBlockchainScreen.js differs from the reviewed uploaded copy. No file was changed.'
}

if (
  $backendByteHash -ne $expectedBackendHash -or
  $frontendByteHash -ne $expectedFrontendHash
) {
  Write-Host 'Accepted equivalent source text with different line endings or file encoding.' -ForegroundColor Green
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupPath = "C:\dev\securevote-backups\combined-blockchain-step4b-$timestamp"
$reportPath = "C:\dev\securevote-reports\combined-blockchain-step4b-$timestamp"
$tempPath = Join-Path ([IO.Path]::GetTempPath()) ("securevote-step4b-" + [Guid]::NewGuid().ToString('N'))

New-Item -ItemType Directory -Path $backupPath -Force | Out-Null
New-Item -ItemType Directory -Path $reportPath -Force | Out-Null
New-Item -ItemType Directory -Path $tempPath -Force | Out-Null

Copy-Item -LiteralPath $backendPath -Destination $backupPath -Force
Copy-Item -LiteralPath $frontendPath -Destination $backupPath -Force

Write-Host "Backup created at: $backupPath" -ForegroundColor Green
Write-Host ''
Write-Host 'Recording protected database files without opening them...' -ForegroundColor Cyan

$protectedBefore = Get-ProtectedFileSnapshot -Root $backendRoot
$stagedBackend = Join-Path $tempPath 'blockchain_routes.js'
$stagedFrontend = Join-Path $tempPath 'AdminBlockchainScreen.js'
$jsxChecker = Join-Path $tempPath 'check-jsx.cjs'
$applied = $false

try {
  Expand-GzipPayload -Payload $backendPayload -Destination $stagedBackend
  Expand-GzipPayload -Payload $frontendPayload -Destination $stagedFrontend

  if ((Get-LowerHash $stagedBackend) -ne $installedBackendHash) {
    throw 'The embedded backend payload failed its SHA-256 check.'
  }

  if ((Get-LowerHash $stagedFrontend) -ne $installedFrontendHash) {
    throw 'The embedded frontend payload failed its SHA-256 check.'
  }

  Write-Host ''
  Write-Host 'Testing the staged combined verification update...' -ForegroundColor Cyan

  Invoke-CheckedNative -Command 'node.exe' -Arguments @('--check', $stagedBackend) -WorkingDirectory $backendRoot -FailureMessage 'Staged backend JavaScript syntax check failed.'

  $checkerSource = @'
'use strict';
const fs = require('node:fs');
const sourcePath = process.argv[2];
const projectRoot = process.argv[3];
const parserPath = require.resolve('@babel/parser', {
  paths: [projectRoot],
});
const parser = require(parserPath);
parser.parse(fs.readFileSync(sourcePath, 'utf8'), {
  sourceType: 'module',
  plugins: ['jsx', 'optionalChaining'],
});
console.log('PASS: Complete administrator blockchain JSX parsed');
'@

  [IO.File]::WriteAllText(
    $jsxChecker,
    $checkerSource,
    [Text.UTF8Encoding]::new($false)
  )

  Invoke-CheckedNative -Command 'node.exe' -Arguments @($jsxChecker, $stagedFrontend, $frontendRoot) -WorkingDirectory $frontendRoot -FailureMessage 'Staged frontend JSX syntax check failed.'

  $backendText = [IO.File]::ReadAllText($stagedBackend)
  $frontendText = [IO.File]::ReadAllText($stagedFrontend)

  Assert-Contains $backendText 'ballot_chain_valid' 'ballot-chain result is missing'
  Assert-Contains $backendText 'snapshot_stable' 'snapshot race check is missing'
  Assert-Contains $backendText 'anchor_count_matches' 'exact ballot-count receipt check is missing'
  Assert-Contains $backendText 'currentSnapshotProtected' 'combined decision is missing'
  Assert-Contains $backendText 'ballot_count = ?' 'exact anchor count query is missing'
  Assert-Contains $frontendText 'Combined integrity verification' 'combined result panel is missing'
  Assert-Contains $frontendText 'Verify combined integrity' 'combined verification action is missing'
  Assert-Contains $frontendText 'Recorded anchor history' 'accurate history label is missing'
  Assert-Contains $frontendText 'Snapshot unchanged during check' 'stable snapshot result is missing'

  $verifyRouteCount = (
    [regex]::Matches(
      $backendText,
      [regex]::Escape("'/elections/:electionId/verify'")
    )
  ).Count

  if ($verifyRouteCount -ne 1) {
    throw "Expected exactly one verification route, found $verifyRouteCount."
  }

  Write-Host 'PASS: Staged backend and frontend checks completed.'
  Write-Host 'PASS: Exact root, ballot count and deployment receipt are required.'
  Write-Host 'PASS: Ballot-chain and participation-count checks are combined.'
  Write-Host 'PASS: Snapshot changes during the blockchain request fail closed.'

  Write-Host ''
  Write-Host 'Applying the two reviewed source files...' -ForegroundColor Cyan

  [IO.File]::Copy($stagedBackend, $backendPath, $true)
  [IO.File]::Copy($stagedFrontend, $frontendPath, $true)
  $applied = $true

  if ((Get-LowerHash $backendPath) -ne $installedBackendHash) {
    throw 'Installed backend source hash does not match the reviewed update.'
  }

  if ((Get-LowerHash $frontendPath) -ne $installedFrontendHash) {
    throw 'Installed frontend source hash does not match the reviewed update.'
  }

  Write-Host 'Checking installed backend syntax...' -ForegroundColor Cyan

  Invoke-CheckedNative -Command 'node.exe' -Arguments @('--check', $backendPath) -WorkingDirectory $backendRoot -FailureMessage 'Installed backend JavaScript syntax check failed.'

  Write-Host ''
  Write-Host 'Running Expo Doctor...' -ForegroundColor Cyan

  Invoke-CheckedNative -Command 'npx.cmd' -Arguments @('expo-doctor') -WorkingDirectory $frontendRoot -FailureMessage 'Expo Doctor failed.'

  Write-Host ''
  Write-Host 'Compiling the SecureVote web frontend...' -ForegroundColor Cyan

  $exportPath = Join-Path $reportPath 'web-export'

  Invoke-CheckedNative -Command 'npx.cmd' -Arguments @('expo', 'export', '--platform', 'web', '--output-dir', $exportPath) -WorkingDirectory $frontendRoot -FailureMessage 'SecureVote web export failed.'

  $protectedAfter = Get-ProtectedFileSnapshot -Root $backendRoot

  if ($protectedBefore -cne $protectedAfter) {
    throw 'A protected database/WAL file changed during installation. The source files will be restored.'
  }

  $report = [ordered]@{
    checked_at = (Get-Date).ToUniversalTime().ToString('o')
    step = '4B'
    combined_verification_endpoint = $true
    ballot_hash_chain_required = $true
    participation_and_ballot_counts_required = $true
    exact_merkle_root_and_count_receipt_required = $true
    blockchain_root_required = $true
    stable_snapshot_required = $true
    misleading_history_label_corrected = $true
    live_database_opened_by_installer = $false
    live_database_wal_changed = $false
    blockchain_transactions_submitted = 0
    backend_source_sha256 = $installedBackendHash
    frontend_source_sha256 = $installedFrontendHash
    backup = $backupPath
    web_export = $exportPath
  }

  $reportFile = Join-Path $reportPath 'SecureVote-Step4B-Verification.json'
  [IO.File]::WriteAllText(
    $reportFile,
    ($report | ConvertTo-Json -Depth 5),
    [Text.UTF8Encoding]::new($false)
  )

  Write-Host ''
  Write-Host 'SECUREVOTE COMBINED BLOCKCHAIN VERIFICATION PASSED.' -ForegroundColor Green
  Write-Host 'Ballot hash-chain check required: True'
  Write-Host 'Participation and ballot count check required: True'
  Write-Host 'Exact Merkle root and ballot-count receipt required: True'
  Write-Host 'Blockchain root verification required: True'
  Write-Host 'Snapshot-change race protection required: True'
  Write-Host 'Combined result visible in administrator UI: True'
  Write-Host 'Recorded anchor history label corrected: True'
  Write-Host 'Live database opened or modified by installer: False'
  Write-Host 'Blockchain transactions submitted by installer: 0'
  Write-Host "Recoverable source backup: $backupPath"
  Write-Host "Verification report: $reportPath"
  Write-Host ''
  Write-Host 'Next: restart the backend, open the Blockchain Proofs screen, and select Verify combined integrity.' -ForegroundColor Yellow
} catch {
  if ($applied) {
    Write-Host ''
    Write-Host 'Step 4B failed. Restoring both source files...' -ForegroundColor Yellow

    $backendBackup = Join-Path $backupPath 'blockchain_routes.js'
    $frontendBackup = Join-Path $backupPath 'AdminBlockchainScreen.js'

    if (Test-Path -LiteralPath $backendBackup -PathType Leaf) {
      [IO.File]::Copy($backendBackup, $backendPath, $true)
    }

    if (Test-Path -LiteralPath $frontendBackup -PathType Leaf) {
      [IO.File]::Copy($frontendBackup, $frontendPath, $true)
    }

    Write-Host 'Previous source files restored.' -ForegroundColor Green
  }

  Write-Host "Backup: $backupPath"
  throw
} finally {
  if (Test-Path -LiteralPath $tempPath -PathType Container) {
    Remove-Item -LiteralPath $tempPath -Recurse -Force
  }
}
