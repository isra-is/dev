SecureVote Face Flow V2 — September 20, 2026

This is an integrated update of your existing Human FaceRes flow, not a new trained
recognition model or a claim of production biometric security.

INSTALL
Stop npm start (backend) and Expo with Ctrl+C. Keep cloudflared windows open.
Run Install-SecureVote-FaceV2.ps1, or copy the complete contents of
Install-SecureVote-FaceV2.txt into a NEW PowerShell window.
The installer validates the source version and JavaScript syntax before writing,
backs up replaced files and your stopped voting.db, and rolls back file writes if
installation fails. It does not edit .env, API URLs, voters, ballots or thresholds.
No new npm dependencies or model downloads are required by this update.

Restart backend:
  cd C:\dev\backend
  npm start
Restart Expo in another terminal:
  cd C:\dev\voting-app
  npx expo start --web --clear --port 8081
Refresh the browser. Both frontend and backend must be updated together.

WHAT CHANGED
- Shared model configuration and image preparation for admin, enrolment and voting.
- Three consecutive acceptable camera captures, with retry guidance for position,
  very dark/overexposed/blurry frames, missing faces and multiple faces.
- Capture retries are bounded; switching/stopping cancels pending capture work.
- Backend validates exactly three 1024-value descriptors and their consistency.
  At least two must pass the configured cosine threshold. The median score is shown.
  The 0.72 default remains unchanged. This is NOT Human.match's percentage scale.
- Fresh enrolment requires all three views to match a reviewed reference. Three
  normalized descriptors are stored encrypted with existing AES-GCM authentication.
  Additional views use float32 encoding to fit existing database column limits.
- Old single-view encrypted templates remain readable; no automatic reset occurs.
- Admin may select 1–3 independently reviewed photos of the SAME person. Reference
  views can include normal appearance with hijab, glasses, etc. Every selected
  photo must contain one sufficiently clear face. Only the first preview is shown;
  administrators must review all selected photographs before confirming.
- Replacing references invalidates the linked enrolment and unused vote permissions
  in the same transaction as the audit entry. Fresh enrolment is then required.
- Admin registry cards have Review identity / reset face enrolment. It requires a
  recorded independent identity review, resets only the enrolment, revokes unused
  vote permissions and records an audit entry. It does not approve a mismatch or
  issue voting permission. The existing approved reference is still required.
- Existing login OTP, liveness sequence, eligibility checks, ballot logic and
  blockchain anchoring remain in place.

FOR ISRA'S EXISTING ACCOUNT
First try the updated flow with the existing template, wearing hijab normally.
If it still fails, use the admin review path instead of repeated attempts:
1. Independently check identity against the approved registration information.
2. In Eligible-voter registry, select 1–3 clear, current photos of that voter in
   their normal appearance. Include a hijab photo; removal of hijab is not required.
3. Review ALL chosen photos and confirm the reference replacement. This resets
   the linked old enrolment and revokes unused voting permissions.
4. Sign out and sign in as that voter. Complete liveness and fresh enrolment.
5. Test separate new captures; do not test only the enrolment frames.
If the approved current photos already exist and only enrolment is obsolete, use
Review identity / reset face enrolment after identity review instead.
If enrolment continues to fail against the approved references, stop testing and
investigate the model/capture issue. Recovery does not bypass this check.

PHONE USE
Use the frontend HTTPS address in a supported phone browser and grant camera
permission. The frontend API URL must point to the running HTTPS backend tunnel,
and backend CORS must allow the frontend origin. This update uses the same web
implementation on phone and laptop, not Expo native camera verification.
Plain http://192.168... phone URLs cannot supply the required secure camera context.
The earlier Chrome dangerous-site warning on the public tunnel remains a separate
unresolved hosting issue. This installer does not resolve or bypass that warning.

VALIDATION COMPLETED HERE
18 automated checks passed: 14 backend/policy/integration tests and 4 capture-loop
tests with simulated browser frames. Ten changed JavaScript files parse, with no
unbound identifiers found by the static check. Backend integration used real
in-memory SQLite via Node's built-in SQLite adapter, Express, JWT authentication,
Zod and rate-limit middleware. The user's Windows better-sqlite3 binary was not run.
Tests cover old-template compatibility, encryption integrity failures, storage
limits, reference galleries, mismatch and malformed-payload rejection, mixed-face
samples, one-time authorizations, admin-only recovery, audit failure rollback,
permission revocation, dark/multiple-face capture guidance and cancellation.
The actual webcam, Human models, Expo rendering and Windows PowerShell installer
could not be executed in this environment. Recognition accuracy is not established
by synthetic descriptors or simulated frames.

SHORT ACCEPTANCE TEST ON YOUR DEVICES
- Same voter: three separate checks with normal hijab, on laptop and phone.
- Different consenting test person: must not pass against this account.
- Two people/no face: capture must stop with guidance.
- Admin recovery: no voting permission until fresh successful enrolment/check.
- One-person-one-vote and existing ballot count should remain intact.
Do not cast a real project ballot merely to test camera matching; use a test
election if testing the complete voting flow.

LIMITS
This retains Human FaceRes and the existing browser-side liveness checks. It does
not add server-attested liveness, deepfake resistance, trusted-camera attestation
or independent biometric identity proof. A modified client can submit descriptors;
three submitted descriptors are not cryptographic proof of three fresh captures.
Multiple approved references and revised image preparation change score behaviour;
test same-person and different-person results before a class demo. The existing
cosine threshold is retained for compatibility, not independently calibrated here.
If repeated genuine failures continue, a different evaluated model or supervised
alternative identity-verification design is needed. No blanket accuracy promise.

Reference: https://github.com/vladmandic/human/wiki/Embedding
The library documents face alignment and multiple reference descriptors; its own
similarity function has a different metric from this project's retained cosine.
