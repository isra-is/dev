'use strict';

function initBlockchainSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS blockchain_ballot_anchors (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      deployment_id      TEXT    NOT NULL
        CHECK (length(deployment_id) = 64),
      election_id        INTEGER NOT NULL,
      merkle_root         TEXT    NOT NULL
        CHECK (
          length(merkle_root) = 66 AND
          substr(merkle_root, 1, 2) = '0x'
        ),
      ballot_count        INTEGER NOT NULL
        CHECK (ballot_count > 0),
      chain_id            INTEGER NOT NULL
        CHECK (chain_id > 0),
      contract_address    TEXT    NOT NULL
        CHECK (length(contract_address) = 42),
      authority_address   TEXT    NOT NULL
        CHECK (length(authority_address) = 42),
      transaction_hash    TEXT    NOT NULL
        CHECK (length(transaction_hash) = 66),
      block_number        INTEGER NOT NULL
        CHECK (block_number >= 0),
      anchored_at         TEXT    NOT NULL,
      recorded_at         TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,

      UNIQUE (deployment_id, election_id, merkle_root),
      UNIQUE (deployment_id, transaction_hash),

      FOREIGN KEY (election_id)
        REFERENCES elections(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS
      idx_blockchain_anchors_election
      ON blockchain_ballot_anchors(
        election_id,
        id DESC
      );

    CREATE INDEX IF NOT EXISTS
      idx_blockchain_anchors_deployment
      ON blockchain_ballot_anchors(
        deployment_id,
        id DESC
      );

    CREATE TRIGGER IF NOT EXISTS
      prevent_blockchain_anchor_update
      BEFORE UPDATE ON blockchain_ballot_anchors
    BEGIN
      SELECT RAISE(
        ABORT,
        'Blockchain anchor records are append-only.'
      );
    END;

    CREATE TRIGGER IF NOT EXISTS
      prevent_blockchain_anchor_delete
      BEFORE DELETE ON blockchain_ballot_anchors
    BEGIN
      SELECT RAISE(
        ABORT,
        'Blockchain anchor records cannot be deleted.'
      );
    END;
  `);
}

module.exports = {
  initBlockchainSchema,
};
