[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$backend = 'C:\dev\backend'
$reportsRoot = 'C:\dev\securevote-reports'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$reportDir = Join-Path $reportsRoot "phase-d-tamper-demo-fixed-$stamp"
$runnerPath = Join-Path $backend 'phase_d_tamper_demo_fixed.js'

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

const activeDbPath = path.join(__dirname, 'voting.db');
const reportDir = process.argv[2];

if (!reportDir) {
  throw new Error('Report directory argument is required.');
}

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

function readBallots(db) {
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
    throw new Error('Ballot nonce is not hexadecimal.');
  }

  const first = text[0].toLowerCase();
  const replacement = first === 'a' ? 'b' : 'a';

  return replacement + text.slice(1);
}

function createIsolatedBallotDb(ballots) {
  const db = new Database(':memory:');

  db.exec(`
    CREATE TABLE ballots (
      id             INTEGER PRIMARY KEY,
      election_id    INTEGER NOT NULL,
      candidate_id   INTEGER NOT NULL,
      ballot_nonce   TEXT    NOT NULL,
      previous_hash  TEXT,
      ballot_hash    TEXT    NOT NULL,
      transaction_id TEXT    NOT NULL,
      created_at     TEXT    NOT NULL
    );
  `);

  const insert = db.prepare(`
    INSERT INTO ballots (
      id,
      election_id,
      candidate_id,
      ballot_nonce,
      previous_hash,
      ballot_hash,
      transaction_id,
      created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const load = db.transaction((rows) => {
    for (const ballot of rows) {
      insert.run(
        ballot.id,
        ballot.election_id,
        ballot.candidate_id,
        ballot.ballot_nonce,
        ballot.previous_hash,
        ballot.ballot_hash,
        ballot.transaction_id,
        ballot.created_at
      );
    }
  });

  load(ballots);

  return db;
}

function main() {
  // The REAL SecureVote database is opened READ-ONLY.
  const activeBefore = new Database(activeDbPath, {
    readonly: true,
    fileMustExist: true,
  });

  const beforeIntegrity =
    verifyBallotChain(activeBefore);

  const beforeRows =
    readBallots(activeBefore);

  const beforeDigest =
    snapshotDigest(beforeRows);

  const beforeForeignKeyErrors =
    foreignKeyErrors(activeBefore);

  const beforeSqliteIntegrity =
    sqliteIntegrity(activeBefore);

  const beforeBlockchainAnchors =
    countTable(
      activeBefore,
      'blockchain_ballot_anchors'
    );

  const beforeFaceRows =
    countTable(
      activeBefore,
      'voter_face_enrollments'
    );

  activeBefore.close();

  if (!beforeIntegrity.valid) {
    throw new Error(
      'Active voting.db is already invalid. Demo aborted.'
    );
  }

  if (beforeRows.length < 2) {
    throw new Error(
      'At least two ballots are required for both tamper demonstrations.'
    );
  }

  // -------------------------------------------------------------
  // Baseline: exact ballot rows copied into memory only.
  // No full database copy and no foreign-key dependencies.
  // -------------------------------------------------------------
  const baselineDb =
    createIsolatedBallotDb(beforeRows);

  const baselineIntegrity =
    verifyBallotChain(baselineDb);

  baselineDb.close();

  if (!baselineIntegrity.valid) {
    throw new Error(
      'The isolated in-memory ballot snapshot failed baseline verification.'
    );
  }

  // -------------------------------------------------------------
  // Demo 1: change a protected ballot field in memory.
  // Expected result: BALLOT_HASH_MISMATCH.
  // -------------------------------------------------------------
  const hashTamperDb =
    createIsolatedBallotDb(beforeRows);

  const firstBallot =
    hashTamperDb.prepare(`
      SELECT id, ballot_nonce
      FROM ballots
      ORDER BY id
      LIMIT 1
    `).get();

  hashTamperDb.prepare(`
    UPDATE ballots
    SET ballot_nonce = ?
    WHERE id = ?
  `).run(
    toggleHexCharacter(
      firstBallot.ballot_nonce
    ),
    firstBallot.id
  );

  const hashTamperResult =
    verifyBallotChain(hashTamperDb);

  hashTamperDb.close();

  // -------------------------------------------------------------
  // Demo 2: break ballot 2 -> ballot 1 link in memory.
  // Expected result: BROKEN_CHAIN_LINK.
  // -------------------------------------------------------------
  const linkTamperDb =
    createIsolatedBallotDb(beforeRows);

  const secondBallot =
    linkTamperDb.prepare(`
      SELECT id, previous_hash
      FROM ballots
      ORDER BY id
      LIMIT 1 OFFSET 1
    `).get();

  let fakePreviousHash =
    '0'.repeat(64);

  if (
    String(
      secondBallot.previous_hash || ''
    ).toLowerCase() === fakePreviousHash
  ) {
    fakePreviousHash =
      'f'.repeat(64);
  }

  linkTamperDb.prepare(`
    UPDATE ballots
    SET previous_hash = ?
    WHERE id = ?
  `).run(
    fakePreviousHash,
    secondBallot.id
  );

  const linkTamperResult =
    verifyBallotChain(linkTamperDb);

  linkTamperDb.close();

  // -------------------------------------------------------------
  // Re-open REAL voting.db read-only and prove nothing changed.
  // -------------------------------------------------------------
  const activeAfter = new Database(activeDbPath, {
    readonly: true,
    fileMustExist: true,
  });

  const afterIntegrity =
    verifyBallotChain(activeAfter);

  const afterRows =
    readBallots(activeAfter);

  const afterDigest =
    snapshotDigest(afterRows);

  const afterForeignKeyErrors =
    foreignKeyErrors(activeAfter);

  const afterSqliteIntegrity =
    sqliteIntegrity(activeAfter);

  const afterBlockchainAnchors =
    countTable(
      activeAfter,
      'blockchain_ballot_anchors'
    );

  const afterFaceRows =
    countTable(
      activeAfter,
      'voter_face_enrollments'
    );

  activeAfter.close();

  const result = {
    DemoMode: 'IN_MEMORY_BALLOT_COPY_ONLY',
    ActiveDatabaseOpenedReadOnly: true,
    ActiveDatabaseWrittenByDemo: false,

    ActiveDbBeforeValid:
      beforeIntegrity.valid,
    ActiveDbAfterValid:
      afterIntegrity.valid,

    ActiveBallotsBefore:
      beforeRows.length,
    ActiveBallotsAfter:
      afterRows.length,

    ActiveBallotSnapshotUnchanged:
      beforeDigest === afterDigest,

    BaselineInMemorySnapshotValid:
      baselineIntegrity.valid,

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
      beforeBlockchainAnchors ===
      afterBlockchainAnchors,

    FaceEnrollmentRowsBefore:
      beforeFaceRows,
    FaceEnrollmentRowsAfter:
      afterFaceRows,
    FaceEnrollmentRowsUnchanged:
      beforeFaceRows ===
      afterFaceRows,

    TemporaryDatabaseFilesCreated:
      false,
  };

  const passed =
    result.ActiveDatabaseOpenedReadOnly === true &&
    result.ActiveDatabaseWrittenByDemo === false &&
    result.ActiveDbBeforeValid === true &&
    result.ActiveDbAfterValid === true &&
    result.ActiveBallotsBefore ===
      result.ActiveBallotsAfter &&
    result.ActiveBallotSnapshotUnchanged === true &&
    result.BaselineInMemorySnapshotValid === true &&
    result.HashTamperDetected === true &&
    result.HashTamperReason ===
      'BALLOT_HASH_MISMATCH' &&
    result.BrokenLinkTamperDetected === true &&
    result.BrokenLinkReason ===
      'BROKEN_CHAIN_LINK' &&
    result.ActiveForeignKeyErrorsBefore === 0 &&
    result.ActiveForeignKeyErrorsAfter === 0 &&
    result.ActiveSqliteIntegrityBefore === true &&
    result.ActiveSqliteIntegrityAfter === true &&
    result.BlockchainAnchorRowsUnchanged === true &&
    result.FaceEnrollmentRowsUnchanged === true &&
    result.TemporaryDatabaseFilesCreated === false;

  fs.writeFileSync(
    reportPath,
    JSON.stringify(
      {
        generated_at:
          new Date().toISOString(),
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
    'The real voting.db was opened read-only.'
  );
  console.log(
    'Tampering occurred only inside temporary in-memory SQLite databases.'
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

try {
  main();
} catch (error) {
  console.error('');
  console.error(error.message);
  process.exitCode = 1;
}
'@

Set-Content `
  -LiteralPath $runnerPath `
  -Value $js `
  -Encoding UTF8

Write-Host ''
Write-Host 'Checking fixed Phase D demo syntax...' -ForegroundColor Cyan

Push-Location $backend

try {
  node --check .\phase_d_tamper_demo_fixed.js

  if ($LASTEXITCODE -ne 0) {
    throw 'Fixed Phase D demo syntax check failed.'
  }

  Write-Host ''
  Write-Host 'Running fixed isolated tamper demonstration...' -ForegroundColor Cyan
  Write-Host 'The real voting.db will be opened READ-ONLY.' -ForegroundColor Yellow
  Write-Host 'All tampering will occur in memory only.' -ForegroundColor Yellow
  Write-Host ''

  node .\phase_d_tamper_demo_fixed.js $reportDir

  if ($LASTEXITCODE -ne 0) {
    throw 'Fixed Phase D tamper demonstration failed.'
  }
}
finally {
  Pop-Location

  if (Test-Path -LiteralPath $runnerPath) {
    Remove-Item -LiteralPath $runnerPath -Force
  }
}

Write-Host ''
Write-Host 'SecureVote Phase D fixed demonstration completed safely.' -ForegroundColor Green
Write-Host "Evidence report saved under: $reportDir"
Write-Host 'Active voting.db modified by this demo: False'
Write-Host 'Tampered database files created: False'
Write-Host ''
Write-Host 'Next: restart the backend and confirm the 2-ballot startup integrity check still passes.'
