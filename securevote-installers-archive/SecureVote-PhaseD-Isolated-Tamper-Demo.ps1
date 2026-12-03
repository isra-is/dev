[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$backend = 'C:\dev\backend'
$reportsRoot = 'C:\dev\securevote-reports'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$reportDir = Join-Path $reportsRoot "phase-d-tamper-demo-$stamp"
$runnerPath = Join-Path $backend 'phase_d_tamper_demo.js'

if (-not (Test-Path -LiteralPath (Join-Path $backend 'voting.db') -PathType Leaf)) {
  throw 'SecureVote active database was not found.'
}

if (-not (Test-Path -LiteralPath (Join-Path $backend 'ballot_integrity.js') -PathType Leaf)) {
  throw 'ballot_integrity.js was not found.'
}

New-Item -ItemType Directory -Path $reportDir -Force | Out-Null

$js = @'
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('better-sqlite3');

const {
  verifyBallotChain,
} = require('./ballot_integrity');

const backend = __dirname;
const activeDbPath = path.join(backend, 'voting.db');
const reportDir = process.argv[2];

if (!reportDir) {
  throw new Error('Report directory argument is required.');
}

const cleanCopyPath = path.join(
  reportDir,
  'TEMP-clean-snapshot.db'
);

const hashTamperPath = path.join(
  reportDir,
  'TEMP-tampered-hash.db'
);

const linkTamperPath = path.join(
  reportDir,
  'TEMP-tampered-link.db'
);

const reportPath = path.join(
  reportDir,
  'phase-d-tamper-demo-report.json'
);

function tableExists(db, tableName) {
  return Boolean(
    db.prepare(`
      SELECT 1
      FROM sqlite_master
      WHERE type = 'table' AND name = ?
    `).get(tableName)
  );
}

function countTable(db, tableName) {
  if (!tableExists(db, tableName)) {
    return null;
  }

  return Number(
    db.prepare(
      `SELECT COUNT(*) AS count FROM "${tableName}"`
    ).get().count
  );
}

function readBallotSnapshot(db) {
  return db.prepare(`
    SELECT
      id,
      election_id,
      candidate_id,
      ballot_nonce,
      previous_hash,
      ballot_hash,
      transaction_id,
      created_at
    FROM ballots
    ORDER BY id
  `).all();
}

function snapshotDigest(rows) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(rows), 'utf8')
    .digest('hex');
}

function foreignKeyErrors(db) {
  return db.prepare('PRAGMA foreign_key_check').all().length;
}

function sqliteIntegrity(db) {
  const rows = db.prepare('PRAGMA integrity_check').all();
  return (
    rows.length === 1 &&
    String(Object.values(rows[0])[0]).toLowerCase() === 'ok'
  );
}

function toggleHexCharacter(value) {
  const text = String(value || '');

  if (!/^[0-9a-fA-F]+$/.test(text) || text.length === 0) {
    throw new Error('Ballot nonce is not a valid hexadecimal string.');
  }

  const first = text[0].toLowerCase();
  const replacement = first === 'a' ? 'b' : 'a';

  return replacement + text.slice(1);
}

function safeDelete(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return !fs.existsSync(filePath);
  } catch {
    return false;
  }
}

async function main() {
  const activeBefore = new Database(activeDbPath, {
    readonly: true,
    fileMustExist: true,
  });

  const beforeIntegrity = verifyBallotChain(activeBefore);
  const beforeRows = readBallotSnapshot(activeBefore);
  const beforeDigest = snapshotDigest(beforeRows);
  const beforeForeignKeyErrors = foreignKeyErrors(activeBefore);
  const beforeSqliteIntegrity = sqliteIntegrity(activeBefore);
  const beforeBlockchainAnchors =
    countTable(activeBefore, 'blockchain_ballot_anchors');
  const beforeFaceRows =
    countTable(activeBefore, 'voter_face_enrollments');

  if (!beforeIntegrity.valid) {
    activeBefore.close();
    throw new Error(
      'Active voting.db is already invalid. Tamper demo was aborted.'
    );
  }

  if (beforeRows.length < 2) {
    activeBefore.close();
    throw new Error(
      'At least two ballots are required for both tamper demonstrations.'
    );
  }

  await activeBefore.backup(cleanCopyPath);
  activeBefore.close();

  const cleanDb = new Database(cleanCopyPath, {
    readonly: true,
    fileMustExist: true,
  });

  const cleanIntegrity = verifyBallotChain(cleanDb);
  cleanDb.close();

  if (!cleanIntegrity.valid) {
    throw new Error(
      'The isolated snapshot failed baseline verification.'
    );
  }

  fs.copyFileSync(cleanCopyPath, hashTamperPath);
  fs.copyFileSync(cleanCopyPath, linkTamperPath);

  // Demo 1: alter one protected ballot field without recomputing
  // its SHA-256 commitment. Expect BALLOT_HASH_MISMATCH.
  const hashDb = new Database(hashTamperPath);

  const firstBallot = hashDb.prepare(`
    SELECT id, ballot_nonce
    FROM ballots
    ORDER BY id
    LIMIT 1
  `).get();

  const changedNonce =
    toggleHexCharacter(firstBallot.ballot_nonce);

  hashDb.prepare(`
    UPDATE ballots
    SET ballot_nonce = ?
    WHERE id = ?
  `).run(changedNonce, firstBallot.id);

  const hashTamperResult =
    verifyBallotChain(hashDb);

  hashDb.close();

  // Demo 2: alter the second ballot's link to its predecessor.
  // Expect BROKEN_CHAIN_LINK.
  const linkDb = new Database(linkTamperPath);

  const secondBallot = linkDb.prepare(`
    SELECT id, previous_hash
    FROM ballots
    ORDER BY id
    LIMIT 1 OFFSET 1
  `).get();

  let fakePreviousHash = '0'.repeat(64);

  if (
    String(secondBallot.previous_hash || '').toLowerCase() ===
    fakePreviousHash
  ) {
    fakePreviousHash = 'f'.repeat(64);
  }

  linkDb.prepare(`
    UPDATE ballots
    SET previous_hash = ?
    WHERE id = ?
  `).run(fakePreviousHash, secondBallot.id);

  const linkTamperResult =
    verifyBallotChain(linkDb);

  linkDb.close();

  // Re-open the REAL database read-only and prove it was unchanged.
  const activeAfter = new Database(activeDbPath, {
    readonly: true,
    fileMustExist: true,
  });

  const afterIntegrity = verifyBallotChain(activeAfter);
  const afterRows = readBallotSnapshot(activeAfter);
  const afterDigest = snapshotDigest(afterRows);
  const afterForeignKeyErrors = foreignKeyErrors(activeAfter);
  const afterSqliteIntegrity = sqliteIntegrity(activeAfter);
  const afterBlockchainAnchors =
    countTable(activeAfter, 'blockchain_ballot_anchors');
  const afterFaceRows =
    countTable(activeAfter, 'voter_face_enrollments');

  activeAfter.close();

  const tempFilesDeleted = [
    safeDelete(cleanCopyPath),
    safeDelete(hashTamperPath),
    safeDelete(linkTamperPath),
  ].every(Boolean);

  const result = {
    DemoMode: 'ISOLATED_COPY_ONLY',
    ActiveDatabaseWrittenByDemo: false,

    ActiveDbBeforeValid: beforeIntegrity.valid,
    ActiveDbAfterValid: afterIntegrity.valid,
    ActiveBallotsBefore: beforeRows.length,
    ActiveBallotsAfter: afterRows.length,
    ActiveBallotSnapshotUnchanged:
      beforeDigest === afterDigest,

    BaselineSnapshotValid: cleanIntegrity.valid,

    HashTamperDetected:
      hashTamperResult.valid === false,
    HashTamperReason:
      hashTamperResult.reason,
    HashTamperFailureAtBallotId:
      hashTamperResult.failureAtBallotId,

    BrokenLinkTamperDetected:
      linkTamperResult.valid === false,
    BrokenLinkReason:
      linkTamperResult.reason,
    BrokenLinkFailureAtBallotId:
      linkTamperResult.failureAtBallotId,

    ActiveForeignKeyErrorsBefore:
      beforeForeignKeyErrors,
    ActiveForeignKeyErrorsAfter:
      afterForeignKeyErrors,
    ActiveSqliteIntegrityBefore:
      beforeSqliteIntegrity,
    ActiveSqliteIntegrityAfter:
      afterSqliteIntegrity,

    BlockchainAnchorRowsBefore:
      beforeBlockchainAnchors,
    BlockchainAnchorRowsAfter:
      afterBlockchainAnchors,
    BlockchainAnchorRowsUnchanged:
      beforeBlockchainAnchors === afterBlockchainAnchors,

    FaceEnrollmentRowsBefore:
      beforeFaceRows,
    FaceEnrollmentRowsAfter:
      afterFaceRows,
    FaceEnrollmentRowsUnchanged:
      beforeFaceRows === afterFaceRows,

    TemporaryTamperedDatabasesDeleted:
      tempFilesDeleted,
  };

  const passed =
    result.ActiveDbBeforeValid === true &&
    result.ActiveDbAfterValid === true &&
    result.ActiveBallotsBefore === result.ActiveBallotsAfter &&
    result.ActiveBallotSnapshotUnchanged === true &&
    result.BaselineSnapshotValid === true &&
    result.HashTamperDetected === true &&
    result.HashTamperReason === 'BALLOT_HASH_MISMATCH' &&
    result.BrokenLinkTamperDetected === true &&
    result.BrokenLinkReason === 'BROKEN_CHAIN_LINK' &&
    result.ActiveForeignKeyErrorsBefore === 0 &&
    result.ActiveForeignKeyErrorsAfter === 0 &&
    result.ActiveSqliteIntegrityBefore === true &&
    result.ActiveSqliteIntegrityAfter === true &&
    result.BlockchainAnchorRowsUnchanged === true &&
    result.FaceEnrollmentRowsUnchanged === true &&
    result.TemporaryTamperedDatabasesDeleted === true;

  fs.writeFileSync(
    reportPath,
    JSON.stringify(
      {
        generated_at: new Date().toISOString(),
        passed,
        ...result,
      },
      null,
      2
    ),
    'utf8'
  );

  console.log('');
  console.log(
    'SecureVote Phase D isolated tamper-detection demonstration'
  );
  console.log('');

  console.table(result);

  console.log('');
  console.log(`Report: ${reportPath}`);
  console.log(
    'The real voting.db was opened read-only by this demo.'
  );
  console.log(
    'All deliberately corrupted database copies were deleted.'
  );

  if (!passed) {
    throw new Error(
      'SecureVote Phase D tamper demonstration did not pass every safety check.'
    );
  }

  console.log('');
  console.log(
    'PHASE D TAMPER-DETECTION DEMO PASSED.'
  );
}

main().catch((error) => {
  console.error('');
  console.error(error.message);
  process.exitCode = 1;
});
'@

Set-Content `
  -LiteralPath $runnerPath `
  -Value $js `
  -Encoding UTF8

Write-Host ''
Write-Host 'Checking Phase D demo script syntax...' -ForegroundColor Cyan

Push-Location $backend
try {
  node --check .\phase_d_tamper_demo.js

  if ($LASTEXITCODE -ne 0) {
    throw 'Phase D demo script syntax check failed.'
  }

  Write-Host ''
  Write-Host 'Running isolated tamper demonstration...' -ForegroundColor Cyan
  Write-Host 'IMPORTANT: the real voting.db is opened read-only.' -ForegroundColor Yellow
  Write-Host ''

  node .\phase_d_tamper_demo.js $reportDir

  if ($LASTEXITCODE -ne 0) {
    throw 'Phase D tamper demonstration failed.'
  }
}
finally {
  Pop-Location

  if (Test-Path -LiteralPath $runnerPath) {
    Remove-Item -LiteralPath $runnerPath -Force
  }
}

Write-Host ''
Write-Host 'SecureVote Phase D demonstration completed safely.' -ForegroundColor Green
Write-Host "Evidence report saved under: $reportDir"
Write-Host 'Active voting.db modified by this demo: False'
Write-Host 'Temporary corrupted databases retained: False'
Write-Host ''
Write-Host 'Next: restart the backend and confirm the normal ballot-chain startup check still passes.'
