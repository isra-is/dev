$ErrorActionPreference = 'Stop'

# SecureVote Admin Election Management - Step 4 session repair
# Aligns the workspace with the adminToken key used by Admin Login.

$screenPath = (
  'C:\dev\voting-app\src\screens\' +
  'AdminElectionManagementScreen.js'
)
$backupRoot = 'C:\dev\securevote-backups'
$backupPath = Join-Path $backupRoot (
  'admin-election-step4-session-fix-' +
  (Get-Date -Format 'yyyyMMdd-HHmmss')
)

function Write-Utf8NoBom {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path,

    [Parameter(Mandatory = $true)]
    [string]$Content
  )

  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

if (-not (Test-Path -LiteralPath $screenPath -PathType Leaf)) {
  throw (
    'AdminElectionManagementScreen.js was not found. ' +
    'Install Step 4 before running this repair.'
  )
}

$source = [System.IO.File]::ReadAllText($screenPath)
$incorrectKey = 'adminAccessToken'
$correctKey = 'adminToken'
$incorrectCount = (
  [regex]::Matches(
    $source,
    [regex]::Escape($incorrectKey)
  )
).Count

if ($incorrectCount -eq 0) {
  if ($source.Contains($correctKey)) {
    Write-Host ''
    Write-Host (
      'The Step 4 administrator session repair is already installed.'
    ) -ForegroundColor Green
    exit 0
  }

  throw (
    'The expected Step 4 session marker was not found. ' +
    'No files were changed.'
  )
}

if ($incorrectCount -ne 2) {
  throw (
    'Unexpected session-marker count detected. ' +
    'The repair stopped without changing the project.'
  )
}

New-Item -ItemType Directory -Path $backupPath -Force | Out-Null
Copy-Item -LiteralPath $screenPath -Destination $backupPath

try {
  $repairedSource = $source.Replace(
    $incorrectKey,
    $correctKey
  )

  Write-Utf8NoBom `
    -Path $screenPath `
    -Content $repairedSource

  $savedSource = [System.IO.File]::ReadAllText($screenPath)

  $checks = [PSCustomObject]@{
    SessionTokenKeyCorrected =
      $savedSource.Contains("getItem('adminToken')")
    SignOutTokenKeyCorrected =
      $savedSource.Contains("'adminToken',")
    IncorrectTokenKeyRemoved =
      -not $savedSource.Contains($incorrectKey)
    ProtectedRequestsPreserved =
      $savedSource.Contains('/api/admin/elections') -and
      $savedSource.Contains("Authorization: 'Bearer ' + token")
  }

  $checks

  $failed = @(
    $checks.PSObject.Properties |
      Where-Object { $_.Value -ne $true }
  )

  if ($failed.Count -gt 0) {
    throw (
      'One or more session repair checks failed: ' +
      (($failed.Name) -join ', ')
    )
  }

  Write-Host ''
  Write-Host (
    'SecureVote Election Management Step 4 session repair ' +
    'installed successfully.'
  ) -ForegroundColor Green
  Write-Host "Backup created at: $backupPath"
  Write-Host 'Restart the Expo frontend to activate the repair.'
} catch {
  Write-Host ''
  Write-Host (
    'Session repair failed. Restoring the original screen...'
  ) -ForegroundColor Red

  Copy-Item `
    -LiteralPath (
      Join-Path $backupPath 'AdminElectionManagementScreen.js'
    ) `
    -Destination $screenPath `
    -Force

  throw
}
