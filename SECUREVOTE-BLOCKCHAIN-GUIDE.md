# SecureVote — How to Run It & How the Blockchain Works (Simple Guide)

## PART 1 — Running the project in VS Code (4 steps, 4 terminals)

Open VS Code → Terminal → New Terminal for each step. Keep every terminal open after starting it.

### Terminal 1 — Start the local blockchain (the vault)
```
cd C:\dev\securevote-blockchain
powershell -ExecutionPolicy Bypass -File ".\Start-SecureVote-Blockchain.ps1"
```
- This starts a small local Ethereum network (Hardhat) on your own PC.
- Think of it as opening a **bank vault that no one can secretly edit**.
- Wait until you see it listening on `http://127.0.0.1:8545`. **Never close this terminal while demoing.**

### Terminal 2 — Deploy the smart contract (build the rules into the vault)
```
cd C:\dev\securevote-blockchain
powershell -ExecutionPolicy Bypass -File ".\Deploy-SecureVote-Contract.ps1"
```
- This uploads our contract `SecureVoteBallotAnchor` onto the local blockchain.
- The contract is like a **rulebook carved in stone**:
  1. Only the election authority (the account that deployed it) can write.
  2. Once a proof is written, it can **never be changed or deleted**.
  3. The same proof cannot be written twice.
- It saves the contract address into `deployments\`. The backend reads that file later.
- Optional check any time:
```
powershell -ExecutionPolicy Bypass -File ".\Verify-SecureVote-Contract.ps1"
```

### Terminal 3 — Start the backend (the clerk/manager)
```
cd C:\dev\backend
npm start
```
- Express server (port from console output, e.g. 4000). It does:
  - login + OTP, face-verification checks
  - stores ballots in SQLite and builds hash chains
  - talks to the blockchain vault to anchor proofs and verify receipts

### Terminal 4 — Start the frontend (what the voter sees)
```
cd C:\dev\voting-app
npx expo start --web
```
- Opens the app at `http://localhost:8081` in the browser.
- Press `w` in this terminal (or open the Local link) if the web page doesn't open by itself.

### Order matters!
Vault open → rules installed → clerk running → app open. If you ever restart Terminal 1, the vault is wiped (local network = memory only), so **re-run Terminal 2** (deploy) and restart the backend.

---

## PART 2 — The blockchain, explained simply

### 2.1 What is a hash? (the fingerprint idea)
A **hash** is a fingerprint made from data. Put any text into a hash function (SHA-256) and you get a code like:
`a93f...e21`
- Same text → always the same fingerprint.
- Change **one letter** → the whole fingerprint changes completely.
- You cannot work backwards: from the fingerprint you cannot get the original text.

So a hash proves "this data was not changed" without showing the data. That's how we keep privacy: **we store fingerprints of votes, never the votes themselves, on the blockchain.**

### 2.2 What is a blockchain? (the locked notebook)
Imagine a notebook where **every page also contains the fingerprint of the previous page**.
- To change an old page, you'd have to re-copy and re-fingerprint every page after it — and every copy in the world still holds the originals. Instantly obvious.
- That's why blockchains are called **tamper-evident**: not impossible to attack, but impossible to attack **quietly**.

### 2.3 Step 1 — Each vote becomes a hash chain (inside the backend, `ballot_integrity.js`)
When someone votes, the backend creates a ballot with:
- election id, candidate id, a secret random `ballot_nonce` (so identical votes still look different),
- the **hash of the previous ballot** (`previous_hash`),
- its own fingerprint `ballot_hash` = SHA-256 of all of the above together.

So ballot #377 contains the fingerprint of #376, which contains #375's... **a chain**.
Any database edit breaks the chain, just like a broken page-link in the notebook.

### 2.4 Step 2 — Many votes become ONE number (Merkle tree, `receipt_merkle.js`)
Nobody wants to put thousands of fingerprints on the blockchain one by one.
So we build a **family tree of fingerprints**:

```
            ROOT
         /        \
      H(12)       H(34)
     /    \      /    \
  H(1)  H(2)  H(3)  H(4)
```
- Pairs of hashes are hashed together, again and again, until **one final number remains: the Merkle root**.
- Magic property: if even one single ballot changes, the root changes completely.
- One root can certify any number of ballots — that's our "seal".

### 2.5 Step 3 — The root is anchored to the blockchain (`SecureVoteBallotAnchor.sol`)
The backend calls the smart contract: `anchorBallotBatch(electionId, merkleRoot, ballotCount)`.
Only three things are written:
1. election id
2. the Merkle root (the seal)
3. how many ballots it covers + a timestamp

**Nothing else.** No names, no phone numbers, no OTPs, no candidate choices, no voter IDs. The blockchain knows "N anonymous votes happened", not who voted for whom. This is what keeps the election secret while still being provable.

The contract's rules (your talking points):
- `onlyAuthority` — only the admin account can write.
- Existing anchors can never be updated or deleted.
- The same root can't be anchored twice (no double counting).

### 2.6 Step 4 — The voter's receipt (why the demo says "Check blockchain proof")
After voting, the voter gets a receipt document with three parts:
1. **receipt** — the anonymous ballot hash (no identity attached),
2. **proof** — a Merkle proof: the *path* of sibling fingerprints from that one ballot up to the root. It's like showing "here is my leaf, here is my neighbour, here is my uncle..." — enough to prove the leaf belongs to the tree **without opening the tree**,
3. **anchor** — which contract & block the root was written to (block number, transaction hash).

Verification = recompute the path → does it land on the root? → is that root really anchored in the contract? If yes to both: **this vote is provably included in the sealed batch**, and it's all anonymous.

---

## PART 3 — THE STAR ANSWER: "How do we know someone tampered?"

You will be asked this. Here are the 3Detection layers, simplest words first:

### Layer A — Anyone who quietly edits the database gets caught (hash chain check)
`verifyBallotChain(db)` in the backend does this **automatically at server startup, before every result read, and after every vote**:
1. Read every ballot from the database.
2. Recalculate every fingerprint from the *actual data*.
3. Compare with the fingerprint stored next to the ballot.

Outcomes:
- Data matches → chain still valid. Nothing happened.
- Someone **changed a candidate_id or count** → hash mismatch → `BALLOT_HASH_MISMATCH`, and we say exactly **which ballot id** broke first.
- Someone **deleted or reordered a ballot** → the `previous_hash` links no longer match → `BROKEN_CHAIN_LINK`.

Because every hash also includes the **previous** hash, you cannot re-fix one ballot in the middle — the fix would change its fingerprint, which breaks the next ballot's stored `previous_hash`. **Vandalism always leaves a scar at the exact spot.**

### Layer B — Even a clever attacker who re-fixes the WHOLE chain still loses (Merkle + blockchain)
A really smart attacker might say: "I'll recalculate all the hashes so the chain looks perfect."
Fine — but the **Merkle root anchored in the smart contract was created from the original ballots**. Their new, edited tree produces a **different root**. When the backend verifies a receipt against the contract, the roots won't match → caught.
To also fake the blockchain seal they would have to beat the blockchain itself (change history inside the vault that everyone can inspect) — that's the whole point of using a blockchain.

### Layer C — Each individual voter can check their own vote any time
The receipt contains the Merkle proof. Open the app → "Check blockchain proof" → it re-verifies the path against the contract **right now, on demand**.
If a hacker deleted their vote from our database later, the proof or anchor no longer verifies — the voter personally can detect it, even days later. The admin can also re-verify the full chain in the Admin screens (`/api/results` refuses to serve results if integrity fails).

### One-line summary you can say out loud
> "Every vote's fingerprint includes the fingerprint of the vote before it, all fingerprints collapse into one seal, and the seal is written to a blockchain that can only be written to, never edited. If anyone touches even one vote — in the database, the receipt, or the tree — any of those three checks fails instantly and shows exactly where."

### If they ask "why blockchain at all then, if we hash everything anyway?"
Because hashing lives **on our own server** — if WE were dishonest, we could re-hash everything quietly. The blockchain is the outside judge: the seal leaves our server and lands somewhere **nobody, including us, can quietly rewrite**. Hash chain = catches accidents and normal hackers. Blockchain = catches even the operator of the system.
