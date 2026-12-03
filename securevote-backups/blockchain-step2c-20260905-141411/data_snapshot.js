'use strict';

const crypto = require('node:crypto');
const path = require('node:path');

const backendPath = path.resolve(process.argv[2]);
const Database = require(
  path.join(
    backendPath,
    'node_modules',
    'better-sqlite3'
  )
);

const databasePath = path.join(backendPath, 'voting.db');
const db = new Database(databasePath, {
  readonly: true,
  fileMustExist: true,
});

function count(tableName) {
  return Number(
    db.prepare(
      `SELECT COUNT(*) AS count FROM ${tableName}`
    ).get().count
  );
}

function digestRows(sql) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(db.prepare(sql).all()), 'utf8')
    .digest('hex');
}

async function main() {
  const backupPath = process.argv[3]
    ? path.resolve(process.argv[3])
    : null;

  if (backupPath) {
    await db.backup(backupPath);
  }

  const snapshot = {
    voters: count('voters'),
    administrators: count('administrators'),
    elections: count('elections'),
    candidates: count('candidates'),
    participation: count('voter_election_participation'),
    ballots: count('ballots'),
    voterDigest: digestRows(`
      SELECT
        id, full_name, email, phone_e164, voter_id,
        date_of_birth, state, password_hash,
        constituency, created_at
      FROM voters
      ORDER BY id
    `),
    ballotDigest: digestRows(`
      SELECT
        id, election_id, candidate_id, ballot_nonce,
        previous_hash, ballot_hash, transaction_id,
        created_at
      FROM ballots
      ORDER BY id
    `),
    requiredSchema: db
      .prepare(`
        SELECT name
        FROM sqlite_master
        WHERE type = 'table' AND name IN (
          'administrator_audit_log',
          'voter_verifications'
        )
        ORDER BY name
      `)
      .all()
      .map((row) => row.name),
  };

  console.log(JSON.stringify(snapshot));
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());
