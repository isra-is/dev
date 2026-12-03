# SecureVote Blockchain Proof Layer

This Hardhat project stores tamper-evident proofs of anonymous ballot batches.

## Privacy rule

The blockchain stores only:

- election ID
- Merkle root of anonymous ballot hashes
- number of ballots in the batch
- blockchain timestamp

It never stores voter identities, candidate choices, passwords, OTPs, phone
numbers, email addresses, or individual ballot records.

## Security rule

Only the deployed contract authority can add a batch proof. Existing proofs
cannot be updated or deleted, and duplicate roots for the same election are
rejected.

## Commands

```powershell
npm run build
npm test
```

This is Roadmap Step 2A. Backend connection, local-node deployment, Merkle-root
generation, and the administrator blockchain verification UI follow in later
Step 2 substeps.