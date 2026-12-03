# SecureVote — PPT Slide Content (copy-paste ready)

## Slide 1 — Introduction
- Voting is a basic right — but low-literacy voters, elderly and blind users are often left behind
- Traditional EVMs and manual registers are trust-based: no permanent proof that votes were not altered
- SecureVote = a digital voting system anyone can understand, in their own language
- Works on a phone or laptop browser — 7 languages: English, Kannada, Urdu, Hindi, Malayalam, Tamil, Telugu
- Speaks to the voter: voice guidance for every screen (helps illiterate and blind voters)
- Every vote becomes tamper-evident using a blockchain "seal" — no names on the chain, full public verifiability
- Voter gets a personal receipt and can re-check their own vote any time

## Slide 2 — Objectives
- Make voting understandable for everyone — 7 Indian languages with on-screen text
- Guide illiterate and visually-impaired voters with spoken step-by-step instructions on every screen
- Verify the voter strongly: mobile OTP + guided liveness face-check against the eligible-voter register
- Keep ballots anonymous — identity and vote are never stored together on the blockchain
- Make tampering impossible to hide — hash-chain + Merkle tree + smart contract proof
- Give each voter a verifiable receipt with a "Check blockchain proof" option
- Give the election authority an admin panel: election management, eligible voters, audit reports, integrity status

## Slide 3 — Methodology (step-by-step voting flow)
1. Landing page → 7-language choice, audio-guided navigation
2. Voter Login: mobile number + password → OTP verification (6-digit code)
3. Identity reference: voter details checked against the eligible-voter register (DC / MRO data)
4. Face verification: guided liveness checks — position, left, right, blink — compared with registered face
5. Dashboard → "Start secure voting" → secure identity check confirmations
6. Candidate list with profiles → select one
7. Review your vote page → final confirmation → vote recorded
8. Receipt: voter receives transaction id + "Check blockchain proof"

Behind the scenes (system methodology):
- Every ballot is written as SHA-256 hash that includes the previous ballot's hash → tamper-evident chain
- All ballots are collapsed into one Merkle root (a single "seal" for the whole batch)
- The Merkle root is anchored into the SecureVoteBallotAnchor smart contract (Ethereum/Hardhat)
- Receipt = ballot hash + Merkle proof + block/transaction reference of the anchor

## Slide 4 — Architecture (layered diagram)
1. Presentation layer — Expo / React Native (web + phone browsers)
   - Multi-language i18n engine (7 languages, RTL support for Urdu)
   - Accessibility: text-to-speech voice guidance, large buttons, high contrast, guided-check checkboxes
   - Face verification runs in-browser using AI models (HUMAN / MediaPipe) — uploads only measurements to server
2. API layer — Node.js + Express backend
   - Auth (JWT + OTP), rate-limiting, helmet, zod input validation
   - Ballot creation, hash chain management, receipt generation
3. Data layer — SQLite (better-sqlite3)
   - Users, eligible-voter registry, ballots (hash-chained), receipts, audit logs
4. Blockchain layer — Hardhat local Ethereum network
   - Smart contract Solidity ^0.8.34: SecureVoteBallotAnchor
   - Stores ONLY: election id, Merkle root, ballot count, timestamp
   - write-only from backend: onlyAuthority can write, nothing can be updated or deleted
5. Admin layer — separate admin console: election management, eligible voters upload/verify, blockchain view, audit reports

## Slide 5 — Results
- Complete end-to-end flow demonstrated live: language choice → login/OTP → guided face verify (all checks pass) → candidate select → review → vote recorded → blockchain receipt
- Tamper detection verified: any edit in the database raises BALLOT_HASH_MISMATCH (shows exact ballot id) — deletion/reordering raises BROKEN_CHAIN_LINK; server refuses results when integrity fails
- Blockchain anchoring verified: contract rejects unauthorized writers, duplicate roots and any change to existing proofs
- Voter receipt verification works: Merkle proof re-checked against the anchored root at any time
- Accessibility verified: full voice guidance, 7 languages including RTL Urdu, high-contrast and large-text modes, guided-check checkboxes for blind voters
- Lightweight: whole demo video of the working system is only ~2.4 MB, tutorial video embedded in the app in all 7 languages

## Slide 6 — Future Scope (optional)
- Move the anchor contract to a public Ethereum testnet/mainnet for public verifiability
- Multi-election, multi-ward support with real eligible-voter registries
- Aadhaar-based offline identity reconciliation
- Post-election statistical verification and public audit portal

## Speaker notes (fast one-liners)
- "Every vote's fingerprint includes the previous fingerprint — so touching one vote breaks the chain exactly there."
- "The blockchain only ever sees one number: the Merkle root. No names, no choices — secret but provable."
- "We don't need to trust the server: the server's own re-checks fail loudly the moment data is edited."
