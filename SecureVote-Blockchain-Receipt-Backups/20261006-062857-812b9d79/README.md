# SecureVote blockchain receipt proofs — 6 October 2026

This update adds voter-facing Merkle inclusion proofs to your existing local Hardhat blockchain. A voter can check whether their receipt belongs to a ballot batch already anchored by the administrator, download the proof, and check it with a separate command-line verifier.

## 1. Install

Your projects should be at `C:\dev\backend`, `C:\dev\voting-app` and `C:\dev\securevote-blockchain`.

1. Stop **backend and Expo** with Ctrl+C in their terminals. Keep the existing Hardhat terminal running if it is already running.
2. Extract this ZIP into `C:\dev\SecureVote-Blockchain-Receipts`.
3. Open PowerShell and run this single command:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\dev\SecureVote-Blockchain-Receipts\Install-Blockchain-Receipts.ps1"
```

The installer checks your source before writing, preserves the matching screen version, and makes a source backup under `C:\dev\SecureVote-Blockchain-Receipt-Backups`. It supports the reviewed October 4 source, the accessibility/voice updates, and October 5 face-session-fix variants. It preserves the face guard already installed in your review screen. It does not itself install a missing face fix.

If it prints **STOPPED**, leave the project as it is and share the error text. Do not force-copy `release` over your project: the installer chooses the correct screen variant. A custom project parent can be passed with `-Root "D:\your-project-parent"`.

4. After the green Installed message, restart the backend:

```powershell
cd C:\dev\backend
npm start
```

5. In a second PowerShell terminal, restart the web app:

```powershell
cd C:\dev\voting-app
npx expo start --web --clear
```

No npm dependency installation, Solidity change, database migration or contract redeployment is required for this update. Do not reset a working Hardhat node just to install it.

## 2. Demonstrate it

Use a demo election and an eligible demo voter. A demo vote is still recorded by your app; use test data.

1. Keep the Hardhat blockchain terminal running. If it is not running, use your existing `Start-SecureVote-Blockchain.ps1` in `C:\dev\securevote-blockchain`. If that node was restarted and its state was lost, use your existing `Deploy-SecureVote-Contract.ps1` to deploy to the new local node, then restart the backend. Old anchors from the lost chain cannot be verified there.
2. Log in as a voter and complete the existing voting flow normally.
3. On the receipt screen, keep a private copy of the original receipt ID, ballot hash and election ID. Keep this screen open.
4. Press **Check blockchain proof**. Before the administrator anchors the latest batch, it should say **Waiting for an anchor**. This does not mean the recorded vote failed.
5. Open the admin app in a separate browser/profile, log in with password and authenticator, and open **Blockchain proofs**.
6. Select the same election. Press **Anchor current snapshot**, check the confirmation, and complete it. Use **Verify combined integrity** to verify the election's current records.
7. Return to the voter receipt screen and press **Check blockchain proof** again. It should say **Included in an anchored batch**.
8. Open **Proof details** to show the root, blockchain transaction and block. Press **Download proof**.

The new screen distinguishes pending, verified, mismatch and unavailable states. It does not claim a proof is verified while the chain is unavailable. Its labels support English, Hindi, Kannada, Urdu, Malayalam, Tamil and Telugu, with Urdu text direction and your existing text-size preferences.

The receipt screen currently belongs to the completed-vote flow. Keep it open during this demo; this update does not add a dashboard receipt-history screen. Save the original receipt and downloaded proof for later verification.

## 3. Check the downloaded proof separately

This command reads the local blockchain directly. It does not call the app's receipt API, send a blockchain transaction, or need an admin password.

Keep the original receipt values separately from the downloaded proof. In PowerShell:

```powershell
cd C:\dev\backend
$proofPath = Read-Host "Full path of downloaded proof JSON, without surrounding quotes"
$receiptId = Read-Host "Receipt ID from the original voting receipt"
$ballotHash = Read-Host "Ballot hash from the original voting receipt"
$electionId = Read-Host "Election ID from the original voting receipt"
node .\Verify-Receipt-Proof.cjs "$proofPath" "$receiptId" "$ballotHash" "$electionId" "C:\dev\backend"
```

Expected output includes two PASS lines: original-receipt inclusion and direct blockchain evidence. Missing chain state or changed evidence produces **NOT VERIFIED** and a nonzero exit code.

For a safe tamper demonstration, copy the downloaded JSON, change one hexadecimal character in `proof.ballot_hash`, and run the same command against that copy while keeping the original receipt values. It must fail. Do not edit your live database or real ballot records to demonstrate tampering.

## What is being verified?

- Existing ballots have a SHA-256 hash, with a random ballot nonce, and are linked by previous hashes in the database.
- For one election, the existing service orders ballot hashes by database ballot ID and builds a Merkle tree. Leaves bind the election, index and ballot hash; internal nodes hash ordered pairs. An odd final node is duplicated, matching the current algorithm.
- The existing contract records the election's batch root, count and block timestamp. The new proof gives a voter the small path connecting their receipt's hash to that root.
- The backend verifies local ballot integrity and participation counts, checks the anchor transaction, event, contract state and block, and checks that the anchored prefix did not change during the request.
- The browser independently recomputes the Merkle path against the original receipt before showing success. The browser relies on the backend for the on-chain check. The separate verifier performs that chain check directly using the locally configured deployment.
- The proof contains receipt identifiers, hashes, Merkle siblings and anchor metadata. It contains no candidate choice, ballot nonce, voter identity, password, OTP, face image or token.

This establishes **inclusion of this receipt in this anchored batch**. It is not proof that the candidate selected on screen was recorded correctly, that every voter was eligible, that the whole election tally is correct, or that identity cannot be inferred by an operator with other records. Candidate choices remain off-chain, and the existing backend remains part of the trust model.

## Explanation for sir

“We use blockchain to anchor ballot-batch commitments. The voting backend creates hashes of the ballot records, and combines the hashes for an election into a Merkle root. The administrator records that root in our smart contract. With this update, a voter gets an inclusion proof linking their receipt to an anchored root. The browser checks the mathematical proof, and a separate tool can check the transaction and contract state directly. Our current chain is a local Hardhat demonstration. It is not yet a network operated by independent election authorities.”

The next useful milestone is an election-finalization rule: publish results only after the final ballot snapshot has passed the existing combined integrity check and is anchored. That is future work, not part of this update.

## Scope, tests and recovery

The patch changes two existing backend files, adds three backend files, adds the browser verifier/translations/component, and inserts the component into the existing receipt screen. The database, deployed contract, authentication/MFA files, camera provider and voice settings are unchanged. No secrets or node_modules directories are bundled. The small browser verifier includes its dependency license notices.

16 automated tests passed here. They cover matching roots against the existing algorithm, odd/even batches, receipt binding, altered paths, pending anchors, authentication, record corruption/deletion, concurrent changes, browser proof checks, seven-language rendering, stale UI responses, direct JSON-RPC evidence and the standalone CLI. Chain tests use a controlled JSON-RPC fixture; UI tests use a React renderer. The Windows installer, physical browser/phone and your actual running Hardhat deployment have not been executed here. Non-English wording should be reviewed by fluent speakers.

The installer additionally parses all staged source and runs a local cryptographic preflight with your installed ethers version before changing files. It refuses unrecognized source changes and attempts rollback if a file copy fails. It only backs up source files; it does not copy or alter your voting database.

To restore, stop backend and Expo, then run `Restore-Blockchain-Receipts.ps1` from the timestamped backup folder printed by the installer. It refuses to overwrite files changed since installation. Restore removes this receipt feature and leaves the database and blockchain untouched.

Tests are included under `tests`. For developer reruns, use Node 22.13 or newer (the SQLite fixture uses `node:sqlite`) and set `SECUREVOTE_TEST_BACKEND` to the installed backend and `SECUREVOTE_TEST_FRONTEND` to a test runtime with React 19, react-test-renderer and Babel. Run `node --test tests/*.test.cjs` from the extracted folder. Running these developer tests is not required to install.

Local Hardhat is resettable and controlled by the machine operator. A malicious operator who controls both app and local chain is outside the protection this demo provides. No claim of public-network decentralization or production election certification is made.
