# SecureVote Blockchain Proof Layer

This Hardhat project adds a tamper-evident proof layer for SecureVote.

## Privacy rule

The smart contract stores only:

- election ID
- Merkle root calculated from anonymous ballot hashes
- anonymous ballot count represented by the root
- blockchain timestamp

It never stores voter identities, candidate choices, passwords, OTPs, phone
numbers, email addresses, or individual ballot records.

## Security rule

Only the contract authority can add a batch proof. Existing proofs cannot be
updated or deleted, and duplicate roots for the same election are rejected.

## Step 2A checks

```powershell
npm run build
npm test
```

## Step 2B local deployment

Open Terminal 1 and run:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\dev\securevote-blockchain\Start-SecureVote-Blockchain.ps1"
```

Keep Terminal 1 open. Open Terminal 2 and run:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\dev\securevote-blockchain\Deploy-SecureVote-Contract.ps1"
```

You can verify the current deployment again with:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\dev\securevote-blockchain\Verify-SecureVote-Contract.ps1"
```

The local Hardhat blockchain is free and intended for development. Its state
exists while the node is running. If you stop and restart the node, deploy the
contract again. A shared public testnet comes in a later step.