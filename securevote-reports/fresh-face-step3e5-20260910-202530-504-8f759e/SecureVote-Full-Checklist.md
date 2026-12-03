# SecureVote full completion checklist

## Step 3E5 update and next test

- Disables cached face results on the administrator-photo and voter-camera screens while keeping model-download caching enabled.
- Cleans only app-owned descriptor copies; never zeros arrays held by the model.
- Adds guidance that hair coverings may remain on when the face is visible. This is respectful usage guidance, not an accuracy guarantee.
- Preserves the current FaceRes model, backend thresholds, records, references and Step 3E4 centred-capture guard.
- Existing enrolled templates are not repaired or replaced by this frontend update. If an old enrolment is poor, a separate reviewed recovery process is needed.
- Tests execute the actual screen functions with mocked model/API results. This verifies cache configuration, buffer ownership and request contents, not biometric accuracy or anti-spoofing.
- No new model, multi-reference enrolment or automatic biometric-review workflow is installed in this step.

After installation, restart both services and refresh the browser. Use the same enrolled account and unchanged reference. Complete liveness, return to centre, then Verify current face. Record the displayed similarity, threshold and result. Repeat at most three times with ordinary lighting or usual appearance variations. Keeping a hijab on is fine; uncovering hair is never required for this test. Do not replace the reference between attempts. Share result text, not personal ID photographs. Rate limits remain enabled.

If matching still fails, provide those numbers before any threshold or model change. A newly taken reference matching once does not establish reliable recognition across time or appearance changes.

This keeps the full agreed scope. A passing installer is not completion of the entire project.
Status baseline: user reports through 10 September 2026; verify newer changes before updating.

## 1. Cleanup and configuration
- Completed: recoverable frontend/backend cleanup; historical blockchain reports archived; UTF-8 repairs; central frontend API configuration.
- Preserve active source, models, deployment metadata, databases, WAL and secrets.

## 2. Eligible-voter registry
- Implemented and manually demonstrated: admin list/add, eligibility fields, registry-linked accounts.
- Implemented: encrypted reference templates created from locally processed admin-approved photos.
- No government identity verification or document authenticity check is provided. Synthetic information and consented test photos are for the demonstration.
- Improve status wording: storing a reference does not independently verify an identity document.

## 3. Secure registration
- Implemented: registry detail matching; unlisted IDs rejected; account claim and creation transaction.
- Target still pending: contact verification and face enrolment as explicit registration stages before final approval.
- Current demonstrated sequence: register, admin verifies voter, voter enrols face against reference.
- Preserve recovery/review paths; do not silently change the sequence or existing accounts.

## 4. Duplicate protection
- Demonstrated: duplicate registry ID rejected and repeated reference photo rejected across two identities.
- Account ID/phone/email uniqueness rules need full regression coverage, including optional-email behaviour.
- Pending: suspicious biometric-match review workflow and measured false-positive/false-negative behaviour.
- A facial similarity threshold is not proof that two records belong to the same person.

## 5. Voting-time face/liveness and single-use permission
- Camera liveness foundation and encrypted enrolment exist; user reported successful first enrolment.
- Step 3E4: centred snapshot checks, accurate conflict handling, eligibility checks before new enrolment.
- Pending: short-lived, voter/session/election-bound permission consumed atomically with vote submission.
- Browser liveness is an academic signal, not trusted backend evidence of a live camera. Direct descriptor submissions need explicit threat modelling and bypass tests.
- Existing templates are retained; Step 3E4 does not retroactively compare/re-enrol them or enforce new voting permission.
- Measure natural repeat attempts and different-person rejection before changing thresholds.

## 6. Real contact verification
- Login OTP foundation exists; console delivery is not real SMS.
- Pending: email verification or service-backed SMS, delivery configuration, resend/expiry/reuse limits and masked contact displays.
- External provider accounts, costs and credentials must be configured by the owner; never embed secrets in installers.

## 7. Administrator security
- Roles, protected endpoints and hash-linked audit features exist.
- Pending or requiring verification: MFA/passkeys, session expiry, rate limits/lockout policy, account suspension, sensitive-action confirmations, masking, recovery and encrypted backups.

## 8. Seven-language completion
- English default and fallback; Kannada, Urdu, Hindi, Malayalam, Tamil and Telugu.
- Verify complete coverage of landing (if retained), registration, login, OTP, dashboard, face guidance, candidates, review, confirmation, receipt, results, help and accessibility.
- Urdu right-to-left layout and fallback behaviour need real browser testing.

## 9. Voice assistance
- Pending: optional spoken instructions with Play, Pause, Repeat and Stop.
- Keep translated text working when a matching voice is unavailable.
- Candidate choices must not be spoken automatically; any sensitive readout must be an explicit private-use action.
- No voice-controlled voting or background-sound detection in agreed scope.

## 10. Dashboard pages
- Implement/verify My Profile, Election Details, Voting Status, Receipt Verification, Security Activity, Notifications, Accessibility, Help/Report Problem and Privacy Information.
- Avoid placeholder buttons that claim an action occurred without backend support.

## 11. Blockchain and election journey
- Retain Hardhat local Ethereum development chain and existing ballot-anchor contract.
- Previously reported: eight Solidity tests passed and proofs anchored/verified.
- Pending fresh demonstration: eligible test voter, constituency-matched demo election, vote, receipt, batch anchoring, inclusion verification, closed-election results.
- Build isolated tamper demonstration against an already anchored baseline; never tamper with the live database.
- Hash/chain consistency alone is not independent protection if the attacker can rewrite the whole baseline.
- Blockchain commitments cover anchored records, not their original legitimacy or identity verification. Local Hardhat is not independently hosted production security.

## 12. Deployment
- API configuration exists. Pending: hosted frontend/backend, HTTPS, secrets, durable database, encrypted backups, CORS/camera permissions and phone-browser checks through a normal link.
- Do not publish real personal data or a development console-OTP system as production-ready.

## 13. Isolated security testing and final evidence
- Use temporary databases for fake/duplicate registration, double voting, wrong/expired/reused OTP, password limits, token manipulation, unauthorized admin access, invalid IDs, input attacks, ballot tampering, proof verification, face API bypass, duplicate faces, session expiry, interrupted voting and backup/restore.
- Keep screenshots and exact expected/actual results; hide passwords, tokens and personal ID photographs.
- Capture a complete repeatable demo and explain each security limitation honestly.

## Immediate manual test after Step 3E4
1. Restart backend and frontend. Use the existing enrolled demo account; do not replace its reference between trials.
2. Run liveness, return to centre, look straight ahead, press Verify current face.
3. Record result in normal lighting. Repeat up to three times with a small natural change; record each result without changing thresholds.
4. Try the capture button while clearly turned sideways: expect guidance to return to centre, not a template submission.
5. The first automatic post-OTP comparison may request that you return to centre; use Verify current face after doing so.
6. Rate limits remain enabled. If limited, stop and wait for the shown retry period.

Step 3E4 tests use synthetic vectors and mocked camera landmarks. They verify control flow, not real biometric accuracy or anti-spoofing.
Developer references: https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker/web_js
