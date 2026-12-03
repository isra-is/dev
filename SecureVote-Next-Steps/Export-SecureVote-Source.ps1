param(
  [string]$DevRoot = 'C:\dev',
  [string]$OutputRoot = ''
)
$ErrorActionPreference = 'Stop'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js was not found. Use the computer where SecureVote runs.' }
if ([string]::IsNullOrWhiteSpace($OutputRoot)) { $OutputRoot = [Environment]::GetFolderPath('Desktop') }
if ([string]::IsNullOrWhiteSpace($OutputRoot)) { throw 'Desktop could not be located. Run again with -OutputRoot followed by an existing folder path.' }
if (-not (Test-Path -LiteralPath $OutputRoot -PathType Container)) { throw 'The output folder does not exist.' }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$suffix = [Guid]::NewGuid().ToString('N').Substring(0,6)
$exportFolder = Join-Path $OutputRoot "SecureVote-Source-$stamp-$suffix"
$exportZip = "$exportFolder.zip"
& node (Join-Path $PSScriptRoot 'export-source.cjs') $DevRoot $exportFolder
if ($LASTEXITCODE -ne 0) { throw 'Source export stopped. No ZIP was created. See the message above.' }
Compress-Archive -LiteralPath $exportFolder -DestinationPath $exportZip -CompressionLevel Optimal
Write-Host ''
Write-Host 'Source ZIP created:' -ForegroundColor Green
Write-Host $exportZip
Write-Host 'Your app, database, accounts and settings were not changed.'
Write-Host 'Review EXPORT-NOTES.txt and manifest.json inside the exported folder before sharing.'
Write-Host 'Upload the source ZIP here. Do not upload your .env, database or MFA key.'
