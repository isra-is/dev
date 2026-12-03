# SecureVote Blockchain — Learn From Zero (Final Presentation Study Guide)

Read this top to bottom once. Then re-read Part 4 ("What happens if...") twice — that is where sir will test you.

---

## PART 1 — Three ideas, zero knowledge needed

### Idea 1 — A hash = a fingerprint for data
Take any text, a file, a vote — feed it into a maths function (SHA-256, in our project) and out comes a fixed code like:

```
a93f77c0b2...e211
```

- Same input → same code, every time. Like the same finger always makes the same print.
- Change even ONE letter → the code becomes completely different.
- You can NEVER go backwards: from the code you cannot rebuild the original text.

So a code (hash) can *prove* data is unchanged — without ever showing the data. That is the heart of our whole system.

### Idea 2 — A blockchain = an unbreakable chain of sealed blocks
A blockchain is just a list of records where every record contains the fingerprint of the record before it.

Simplify it like this for sir: **imagine an old government register (bahikhata). Every page also contains the fingerprint of the previous page.** To secretly change page 50, you must silently rewrite every page after 50 — on every copy held by every machine. Impossible to do quietly. That is why we say blockchain is **tamper-evident** — not "nobody can attack it," but "nobody can attack it without everyone seeing."

Two special properties of OUR chain (the Hardhat local Ethereum network):
- It runs on our own PC — zero cost, instant, private.
- Blocks are **write-only**: once written, no updating, no deleting — by anyone. Including us.

### Idea 3 — A smart contract = rules carved into the blockchain
A smart contract is a small program stored ON the blockchain. Once it is deployed, its rules cannot be changed without everyone noticing, and it executes exactly as written — no human can quietly cheat.

Our contract is named **SecureVoteBallotAnchor**. Its rules (read them out to sir — they are in the Solidity file):
1. `onlyAuthority` — only ONE special account (the election authority that deployed it) may ever write into it. Everyone else gets rejected.
2. Once an election's proof is stored, it can never be edited or deleted.
3. The same proof (same Merkle root) cannot be stored twice for the same election — no double counting.
4. It stores **only four things**: election id, the Merkle root (one fingerprint), how many ballots it covers, and the timestamp. Nothing else. No names, no phone numbers, no votes, no choices.

---

## PART 2 — What OUR project actually does, step by step

Follow this chain while pointing at the diagram (draw it live: candidate desk → ballot box → fingerprint ledger → one seal → vault):

**Step 1 — Voting happens in the app.**
Voter logs in with mobile + password + OTP, then a guided face-verification. Then picks a candidate, reviews, confirms. The backend writes the ballot row.

**Step 2 — Each ballot gets a fingerprint that includes the previous ballot's fingerprint.**
`ballot_hash = SHA256(election_id, candidate_id, secret_nonce, PREVIOUS ballot's hash, transaction_id, time)`

Because the previous hash is INSIDE this hash, the ballots form a chain — like pages of that register. This lives in our SQLite database, in `ballot_integrity.js`.

**Step 3 — Many ballots collapse into ONE number (Merkle tree).**
In `receipt_merkle.js`: take the fingerprints in pairs, fingerprint each pair together, repeat — a family tree of fingerprints — until ONE final number remains. That is the **Merkle root**. One root proves thousands of ballots.

Key property: a single leaf can be proven to belong to the tree by showing only its NEIGHBOUR fingerprints on the path (this is the "Merkle proof" inside every voter receipt). We never need to open the whole tree.

**Step 4 — The root is "anchored" into the smart contract.**
The backend (`blockchain_service.js`) calls `anchorBallotBatch(electionId, merkleRoot, ballotCount)`. The contract stores it permanently and emits an event. This happens after votes are cast, as a batch — not for every single vote (too slow, too expensive on a real chain, and batches keep voter timing anonymous).

**Step 5 — Every voter receives a receipt.**
The receipt PDF/screen contains: the anonymous ballot hash + the Merkle proof (the path of neighbour fingerprints) + the anchor info (which block/transaction stores the root). The "Check blockchain proof" button recomputes the path and compares it against the root stored in the contract — any time, even months later.

---

## PART 3 — The privacy & trust story (why sir will ask)

**"You said secret ballot — but the app knows who voted for whom?"**
Inside the app, yes — identity verification is needed to authorise the vote. But on the blockchain there is only ONE anonymous number (the root). The leaf fingerprints are of anonymous ballot bundles, gated by random secret nonces so ballots cannot be linked back to voters. Identity is verified, then forgotten about, before anything cryptographic happens. Identity = at the door; proof = after sealing.

**"If everything is hashed on OUR server, can we not just fake it all?"**
Good — this is THE answer to give. Alone, hashing on our own server only catches accidents and normal hackers: if WE were dishonest we could re-hash everything quietly. The blockchain is the outside judge — the root leaves our server and lands somewhere nobody, including us, can rewrite. Hash chain catches local tampering; the blockchain catches even the operator.

---

## PART 4 — "What happens if..." (your exam script)

**Q: What happens if someone opens the database and edits a vote — changes the candidate on one ballot?**
The stored fingerprint no longer matches a freshly recalculated fingerprint of that row → `BALLOT_HASH_MISMATCH`. The check `verifyBallotChain()` runs automatically at server start, after every vote, and before results are shown — it names the exact ballot id where the chain broke. The server demands a fix and refuses to present election results until integrity is restored.

**Q: What if instead they delete or reorder a ballot row?**
The next ballot's `previous_hash` no longer matches (its predecessor's hash is gone) → `BROKEN_CHAIN_LINK`. Because each hash contains the previous hash, they cannot repair one page silently — fixing a razor its own fingerprint, which then breaks the next page's stored link.

**Q: What if a very clever attacker recalculates ALL the hashes so the chain looks perfect?**
Their new tree produces a NEW Merkle root. But the original root is sealed inside the blockchain contract. The two roots do not match when we verify → caught. Winning here would require them to rewrite blockchain history itself — which is the entire point of the blockchain.

**Q: What if someone edits the passage in the vote itself — the blockchain already stores it?**
Nothing blockchainy needs to happen: only the authority can write, existing proofs are immutable, and duplicate roots are rejected (`MerkleRootAlreadyAnchored`). The receipts that verify against the old root would stop verifying the instant anything else is claimed.

**Q: What if the same person votes twice?**
Login + OTP + face verification gate each vote per voter account; and if a duplicate batch of ballots were somehow pushed for anchoring, the contract's duplicate-root rule rejects it. (At the app layer the voter account is locked after casting — mention that flow.)

**Q: What if the blockchain node is shut down (crashes / PC restarts)?**
The backend marks blockchain service unavailable (503-style errors like `BLOCKCHAIN_UNAVAILABLE`) rather than pretending; the local Hardhat chain keeps in memory only, so a restart means re-running the deploy script and restarting the backend. In production this layer would live on a public testnet — that is in our Future Scope slide.

**Q: Can anyone see on the blockchain WHO voted for WHOM?**
No. The chain holds one anonymous root per batch: election id, count, timestamp. Not even the anchor-writer (backend) writes voter identity to the chain.

**Q: Can the contract be used to change the election result directly?**
No. It is write-only from the backend's authority address, and it only accepts fingerprint roots — it has no knowledge of candidates or counts per candidate. Results reporting comes from our verified database, gated by the integrity check against the anchored roots.

**Q: Why not put every single vote on the blockchain?**
Three reasons: cost and speed (thousands of transactions), privacy (individual timing/amounts can leak patterns), and irrelevance — one root proves the whole batch. Batching is standard practice (this is how real election pilots and government timestamping work).

**Q: What if the blockchain "anchor" transaction fails midway (network hiccup)?**
The backend treats anchoring as all-or-nothing (`ANCHOR_TRANSACTION_FAILED`) — the batch is simply retried once the service is healthy; because duplicate roots are rejected, the same batch cannot be dangerous — an existing root resurfaces harmlessly.

**Q: What if our backend is compromised at runtime?**
It still cannot rewrite history: the chain's previous-hash links and the contract's stored root both live outside the active process. Any in-memory tampering is caught on the next startup integrity run.

**Q: What proof do we actually give the VOTER?**
Receipt = (1) their anonymous ballot hash, (2) the Merkle proof path, (3) the block number + transaction hash of the anchor. All three together = "this one vote is provably inside the sealed batch that is provably inside the blockchain." And it is anonymous — the receipt has no name on it.

---

## PART 5 — One-minute opening script (memorise)

> "Sir, normally we trust a database because a human says it's fine. We remove that trust using three layers. One — every vote's fingerprint contains the previous vote's fingerprint, so editing any vote visibly breaks the chain at exactly that spot. Two — all fingerprints collapse into one number, a Merkle root. Three — that root is written into a smart contract on a blockchain that can only be written to, never edited, and only by the election authority. So even if our own server lies, the sealed roots disagree and we catch it. The voter's receipt lets them re-verify their own vote on demand. And because the chain stores only anonymous roots, the election stays secret while staying provable."

If you can say that cleanly, you have already done 80% of the job. The rest is answering their "what happens if..." with Part 4.
