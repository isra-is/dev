# SecureVote source review and update

Reviewed the uploaded 12 October source snapshot. This is a focused update, not a claim that the entire project is complete or that all security checks passed.

| Area | Finding and outcome |
|---|---|
| Normal login, TalkBack and voice | The restored normal login is in this snapshot. This update does not replace it or add another blind mode. The user's earlier phone test was reported as working; that is distinct from full accessibility validation. |
| Admin authentication | Password + TOTP challenges, server-backed sessions, recovery codes and roles exist in the source. Integration tests exercised real password/TOTP login and logout. Fingerprint/passkeys are not added. |
| Jurisdiction | Before this update, elections had no state column. Eligibility checks compared constituency alone. The update requires an explicit election state and checks both account and linked approved-registry jurisdiction before accepting a ballot. |
| Candidate information | The admin could add name/party only; voter biographies/photos were selected from a hardcoded frontend name map. The update adds database-backed candidate profiles, bounded JPEG photos, explicit demo labels and manual evidence review. |
| Profile integrity | Profile saves and reviews enter the existing admin audit chain. Revisions reject stale reviews. Editing clears approval; activation freezes profiles. This is not automatic truth verification or candidate-profile blockchain anchoring. |
| Existing elections | No state is inferred and no ballot is deleted. One-time legacy state setup checks all existing participants. Existing active profiles remain locked; use a new upcoming class election for new profiles. |
| Classmates | No real roster or database was in the ZIP. No class records or accounts were added. |
| Blockchain | Existing smart-contract and anchoring files are untouched. Local ballot-chain validity was tested; live chain anchoring must be demonstrated on the laptop. |
| Voter OTP | The supplied backend explicitly supports console-delivered OTP and refuses that mode in production. This is still a local academic demonstration setup; SMS delivery was not added. |
| Remaining work | Phone/browser verification, class roster setup, actual camera and blockchain demonstration, the broader security checklist, tutorial recording, PPT, originality/reference review and VTU report remain separate work. |

## Verification performed

- 26 integration checks using synthetic voters, candidates and administrator accounts; details are in `test-results.json`.
- Tests run the patched Express server, real JWT authentication, TOTP verification, SQLite transactions, role checks, profile APIs, candidate APIs and final vote submission.
- Same constituency in another state is denied at listing, candidate access, authorization issuance and ballot submission.
- Wrong constituency, suspended registry and changed registry after authorization are denied.
- Two simultaneous submissions return one accepted vote and one conflict. The ballot hash chain remains valid.
- SVG/non-photo data and attempts to self-assign reviewed status are rejected.
- A missing/unreviewed/rejected declared profile blocks activation. Demo profiles are explicitly labelled. Editing clears prior review; profiles lock after activation.
- Legacy-state setup checks existing participants and preserves ballots.
- Installer tested in a disposable project: all 10 changed/new files, hash checks, SQLite backup including committed WAL data, guarded source rollback, database preservation, changed-source rejection and running-server rejection.
- Changed JavaScript parsed successfully. Admin-screen web bundle built successfully using React Native Web and test stubs for icons, safe-area context and storage.

## Limits of these checks

- The tests use genuine `better-sqlite3` 12.11.1 in this Linux environment; the uploaded project declares 13.0.3. Other key versions include Node 24.19.0, Express 5.2.1 and Zod 4.4.3. The project's dependency files are unchanged. Re-run the workflow on the laptop's installed dependencies.
- Face enrollment was a synthetic database fixture; permission issuance was exercised directly as a backend service. These tests do not establish camera, face matching, liveness, replay-resistance or accessibility performance.
- No running blockchain node was used. Only the local ballot hash chain was exercised.
- The browser runtime was unavailable here. The bundle check does not verify real photo picking, focus behavior, mobile layout or speech. No browser test is counted as passed.
- The installer engine was exercised on Linux; its small PowerShell wrapper and Windows file operations still require the user's local run.
- No actual voter data, photos, private keys or `.env` settings were provided. Deployment configuration, all 36 screenshot checks, dependency vulnerabilities, originality and full-project security are not certified by this patch.

## Source files changed

- Backend: `db.js`, `server.js`, `admin_routes.js`, `vote_authorization_service.js`; added `election_readiness.js`.
- Frontend: `AdminElectionManagementScreen.js`, `DashboardScreen.js`, `candidateProfiles.js`; added `CandidateProfileEditor.js` and `ElectionStateSetup.js`.

No dependency upgrades are required. New schema changes are additive. The source restore preserves the database instead of discarding newer ballots.
