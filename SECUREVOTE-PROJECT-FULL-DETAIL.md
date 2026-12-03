# SecureVote — Complete Project Reference (every folder & file explained)

This is your "know every part of the project" document. Folders are at `C:\dev\`.

---

## 1. Top-level layout of `C:\dev`

| Folder / File | What it is |
|---|---|
| `securevote-blockchain\` | The blockchain proof layer (Hardhat + Solidity smart contract) |
| `backend\` | Node.js/Express server + SQLite database (the API) |
| `voting-app\` | The voter/admin application (Expo/React Native, runs on web) |
| `SECUREVOTE-BLOCKCHAIN-GUIDE.md` | Simple run guide + blockchain tutorial |
| `SECUREVOTE-BLOCKCHAIN-FROM-ZERO.md` | Learn blockchain from zero + "what happens if..." answers |
| `SECUREVOTE-PPT-CONTENT.md` | Ready-to-paste PPT slides (intro, objectives, methodology, architecture, results) |
| `SECUREVOTE-PPT-CONTENT-2.md` | Extra PPT content (future scope, speaker one-liners) |
| `ffmpeg-portable\` | Tool used to edit the in-app tutorial demo video (not part of the app) |
| `SecureVote-*-Backups\`, `SecureVote-Voice-Stage-*\`, zips, .ps1 scripts | Historical backups/staging copies made during development. **You demo from the 3 main folders only.** |

---

## 2. `securevote-blockchain\` — the proof layer

| File / Folder | Purpose |
|---|---|
| `contracts\SecureVoteBallotAnchor.sol` | **The smart contract.** Stores, per election: Merkle root + ballot count + timestamp. Rules: only the deploying authority can write; proofs are immutable; duplicate roots rejected; nothing personal or vote-specific is ever stored. |
| `contracts\SecureVoteBallotAnchor.t.sol` | Automated tests for the contract (unauthorized writes fail, duplicates fail, etc.) |
| `hardhat.config.ts` | Hardhat (local Ethereum toolkit) configuration — network port 8545, Solidity 0.8.34 |
| `Start-SecureVote-Blockchain.ps1` | Starts the local Ethereum node (Terminal 1) |
| `Deploy-SecureVote-Contract.ps1` | Compiles & deploys the contract, saves address to `deployments\localhost.json` (Terminal 2) |
| `Verify-SecureVote-Contract.ps1` | Re-checks the current deployment any time |
| `scripts\deploy-local.ts`, `smoke-deploy.ts`, `verify-local-deployment.ts` | The deploy/verify logic the .ps1 scripts call |
| `deployments\localhost.json` | Where the deployed contract address is recorded (backend reads this) |
| `artifacts\`, `cache\` | Compiled contract output (auto-generated, don't edit) |

---

## 3. `backend\` — the server (170+ files incl. backups, ~14 active modules + `server.js`)

### Core files
| File | Purpose |
|---|---|
| `server.js` (~2,700 lines) | **Main Express app.** Voter register/password-reset/login/OTP, ballot creation with hash chaining, receipts, election feeds, health check. Mounts the admin + blockchain + face routes below. Runs the startup integrity check (`verifyBallotChain`) on boot. |
| `db.js` | SQLite (better-sqlite3) setup: tables for users, eligible-voter references, ballots, receipts, elections, admin/auth records. |
| `auth.js` | Password hashing (bcrypt), JWT tokens, OTP generation & verification. |
| `ballot_integrity.js` | **Tamper-detection layer 1.** Builds each ballot's SHA-256 hash (includes the previous ballot's hash → a hash chain). `verifyBallotChain()` re-checks every ballot; reports `BALLOT_HASH_MISMATCH` or `BROKEN_CHAIN_LINK` with the exact failing ballot id. |
| `receipt_merkle.js` | **Merkle tree engine.** Builds inclusion proofs (path of neighbour hashes from one ballot up to the root) and verifies them; `verifyReceiptDocument()` validates a full receipt (receipt + proof + blockchain anchor). |
| `blockchain_service.js` | **Talks to the smart contract.** Loads `deployments\localhost.json`, connects to the Hardhat node at 127.0.0.1:8545 (chain id 31337), anchors batch proofs via `anchorBallotBatch`, reads back anchor events for receipts. |
| `blockchain_schema.js` / `blockchain_routes.js` | Database fields for stored anchor info + the receipt/blockchain API endpoints. |
| `receipt_blockchain_routes.js` | Routes that issue and re-verify "Check blockchain proof" documents. |
| `vote_authorization_service.js` | Decides when a voter is allowed to vote once: face session, election window, eligibility gates. |
| ` election_readiness.js` | Election open/close state used by every screen. |

### Identity & face verification
| File | Purpose |
|---|---|
| `eligible_voter_registry.js`, `eligible_voter_registration.js` | The official register of eligible voters (imported DC/MRO records) voters are checked against at registration and login. |
| `identity_reference_service.js`, `identity_reference_schema.js`, `identity_reference_match_service.js` | Stores & matches identity reference data (name/DOB/etc.) from the register. |
| `face_enrollment_routes.js`, `face_enrollment_service.js`, `face_enrollment_schema.js` | Registers/updates the voter's face sample at enrolment (measurements uploaded from the browser, images never leave the device). |
| `face_sample_policy.js`, `verify_face_storage.js` | Quality rules and storage checks for face samples. |

### Admin & utility
| File | Purpose |
|---|---|
| `admin_routes.js` | All admin APIs below (`/api/admin/...`): elections, eligible-voters, voter verification, blockchain overview, audit. |
| `admin_security_service.js` / `admin_security_setup.js` | Admin login hardening (attempt limits, lockouts). |
| `seed_election.js` | Seeds demo election + candidates + demo voters. |
| `create_admin.js` | CLI to create an admin account. |
| `check_tables.js`, `check_voters.js` | Dev-time database inspection helpers. |
| `Verify-Receipt-Proof.cjs` | Standalone CLI: paste a receipt JSON here to re-verify its Merkle proof against the anchored root. |
| `voting.db` (+ `-shm`, `-wal`) | The SQLite database file itself. **This is the thing whose tampering we demonstrate in the demo.** |

### API endpoints (what the frontend calls)
- Voter: `/api/register`, `/api/login`, `/api/login/verify-otp`, `/api/me`, `/api/me/contact`, `/api/me/elections`, `/api/me/face-enrollment`, `/api/me/mobile-change/request|verify`, `/api/password-reset/*`
- Voting: ballot & receipt endpoints under `/api/receipts`, `/api/elections`, `/api/audit/ballot-chain`
- Admin: `/api/admin/login`, `/api/admin/me`, `/api/admin/voters`, `/api/admin/voters/verification`, `/api/admin/elections`, `/api/admin/eligible-voters`, `/api/admin/blockchain`, `/api/admin/blockchain/overview`, `/api/admin/audit`
- Health: `/api/health`

---

## 4. `voting-app\` — the voter & admin app (Expo / React Native, runs in browser)

### Top level
| File | Purpose |
|---|---|
| `App.js` | Navigation stack + landing screen + all screen wiring (login, register, tutorial, dashboard, candidates, review, results, admin stack). |
| `index.js` | App entry point (registers App + fonts). |
| `app.json` | Expo config (name, icons, web output). |
| `package.json` | Dependencies: expo 54, expo-video (tutorial), expo-speech (voice guidance), expo-camera, @vladmandic/human + @mediapipe/tasks-vision (face models), react-navigation, i18n copies. |
| `public\` | Web-only served assets: `audio\` (voice prompts), `human\` + `human-models\` + `mediapipe\` + `models\` (face-detection models used offline in browser), `securevote-proof\`, `tutorial\`. |
| `assets\` | App icons/splash + `candidates\` profile photos + `tutorial\demo.mp4` (the in-app "Watch how to vote" video, visible in all 7 languages). |

### `src\screens\` — one file per page
| Screen | What the voter sees |
|---|---|
| `TutorialScreen.js` | Language chooser + embedded tutorial video (the demo video) + Replay; links onward to login/register. |
| `LoginScreen.js` | Mobile + password, then 6-digit OTP. |
| `RegisterScreen.js` | multi-step registration: details → OTP → eligibility check against register. |
| `DashboardScreen.js` | Personal home: election info, "Start secure voting", accessibility shortcuts. |
| `FaceEnrollmentScreen.js` | Enrol/refresh the voter's face sample (guided). |
| `CandidatesScreen.js` | Candidate list with photos & profile summaries. |
| `ReviewVoteScreen.js` | Review & confirm the vote; final trust/auth checks; receipt after casting. |
| `ResultsScreen.js` | Live election results (blocked if ballot-chain integrity fails). |
| `ElectionStateSetup.js` | Dev/demo election state controller. |
| `CandidateProfileEditor.js` | Add/edit candidate bio, photos. |
| Admin screens | `AdminLoginScreen` (separate admin login + security), `AdminDashboardScreen`, `AdminElectionManagementScreen`, `AdminEligibleVotersScreen`, `AdminVoterVerificationScreen`, `AdminBlockchainScreen` (shows anchored proofs), `AdminAuditReportsScreen` (audit & integrity reports). |

### `src\accessibility\` — the voice/guided engine
- `VoiceEngine.js` + `SpeechTranscript.js` + `VoiceCopy.js` — text-to-speech for every screen in every language.
- `AccessibilitySettings.js` — global accessibility panel: voice on/off, speed, high contrast, large text.
- `GuidedFaceCheck.js`, `FaceCheckCopy.js`, `CameraGuidance.js` — the spoken step-by-step face-check flow ("position", "left", "right", "blink…").
- `EntryGuide.js` + `EntryGuideCopy.js` — the guided walkthrough shown to new/benefitted users.
- `BallotAccessibility.js`, `InPageReading.js` — per-page reading and ballot tools for blind/low-literacy voters.

### `src\blockchain\`
- `ReceiptBlockchainProof.js` — the "Check blockchain proof" UI + logic on the voter's receipt (calls the backend re-verification API).
- `ProofCopy.js` — translated copy for that screen.

### `src\security\`
- `FaceCaptureV2.js` — the browser camera capture & measurement extraction for face checks.
- `FaceCheckPolicy.js` — client-side rules: how many checks, what quality, when a check is acceptable.
- `SecureVotingSession.js`, `VotingCameraGuard.js` — keep the voting session secure (single session, camera on only during verification).

### `src\i18n\`
- `SecureVoteI18n.js` — the language engine: 7 languages (English, Kannada, Urdu, Hindi, Malayalam, Tamil, Telugu) including right-to-left Urdu handling.
- `SecureVoteLanguageSelector.js` — the language-picker control.
- `SecureVoteLoginCopy.js` — translated strings for the login flow.

### `src\data\`
- `candidateProfiles.js` — candidate list/manifesto/demo data used by the screens.

### `src\config\`
- `api.js` — single place where the base backend URL is configured for the whole app.

### `.backup` files everywhere
Files with `.backup` / `.before-...` suffixes are development snapshots (each feature was developed against an undo point). Not needed for the demo.

---

## 5. The full data flow (use this to narrate any demo)

```
Voter browser                    Backend (Express + SQLite)                Blockchain (Hardhat)
--------------                   ----------------------------               ---------------------
landing → language
register/login + OTP ────────►  auth.js (bcrypt/JWT/OTP)
face verification ───────────►  face_enrollment_*  (matches stored sample)
                                             │
pick candidate → confirm ───►  server.js writes ballot row
                               ballot_integrity.js:
                                 hash = SHA256(... + previous hash)  ← chain
                               receipt_merkle.js:
                                 build Merkle tree → root
                                             │
                                             └──────────anchor batch───────►  SmartVoteBallotAnchor:
                                                                               store root + count + time
                                                                              (write-only, immutable)
receipt + Check proof ──────►  receipt_blockchain_routes.js ◄─────────────reads root/event
                               recompute path → equals root?
```

Tampering detection chain (three layered checks):
1. `verifyBallotChain()` — database hash-chain re-check (`BALLOT_HASH_MISMATCH` / `BROKEN_CHAIN_LINK`).
2. Merkle-root comparison against the anchored root in the contract — catches full re-hash attempts.
3. Voter receipt self-verification — any voter confirms their own vote any time.
