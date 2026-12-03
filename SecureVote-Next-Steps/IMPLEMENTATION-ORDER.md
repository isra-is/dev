# SecureVote implementation and presentation order

Target: Wednesday, 14 October 2026. Work on the latest installed source, keep a
local backup, and verify each change before moving to the next. These are
planned tasks and acceptance checks, not claims that the features are finished.

## 1. Blind-user access in the real application

Keep the ordinary voice experience already approved. Use the phone screen
reader for discovering controls and the operating-system keyboard. Keep the
existing real form simple, with one field at a time where useful. Do not add
another custom keypad, separate practice website or a compulsory gesture menu.

- Correct names, roles, state and reading order on every voter screen.
- Accessible entry to help before registration, without requiring an admin to
  mark someone as blind. Accessibility is a user preference, not eligibility.
- Screen-reader mode suppresses competing app narration. Web screen readers
  cannot be reliably auto-detected; the mode switch must accurately explain
  what it does and not claim to enable TalkBack itself.
- Phone keyboard feedback and corrections; password-manager support and OTP
  autofill/paste where supported. Verify existing hints before adding duplicates.
- Private password/OTP entry; do not pass their values into app speech or logs.
- Predictable focus on new screens, modal opening/closing and form errors.
- Spoken camera positioning and identity-check status; useful vibration only
  when supported, never the sole feedback. Guidance does not override matching,
  liveness or multi-face/session-lock checks.
- Candidate names, parties and selection state accessible with equal treatment.
  Exploring never selects; selection never casts. Review then explicit submit.
- Do not make press-and-hold the only way to confirm. Keep a deliberate ordinary
  button route accessible to assistive technologies.
- If a user cannot perform a physical liveness action, define and validate an
  equally secure accommodation; never silently skip identity checks.
- Seven languages: English, Hindi, Kannada, Urdu, Malayalam, Tamil, Telugu.
  Test installed voices, native-language labels and Urdu reading direction.

Acceptance: on a phone with TalkBack, find login, enter/correct sample account
information, log in, complete OTP/face guidance, explore candidates, review,
cancel, then deliberately cast a demo vote. No two overlapping narrators, no
unlabelled controls, and no unintended submission. Also test ordinary voice.
An eyes-closed developer test is preliminary; seek feedback from a blind user.

## 2. Prepare the tutorial; record stable screens

Write simple instructions and a shot list now. Record the real final UI after
the fixes below, so the tutorial matches what the user sees. Use demo accounts.
Show login/registration, OTP, face guidance, candidates, review, receipt and
logout. Blur identifiers, codes and credentials. Add short spoken instructions,
accurate subtitles, arrows/zoom/tap marks and pauses. Produce a separate short
phone-reader walkthrough. Translate narration into all seven languages, and
review pronunciation with native speakers. No fabricated screen recording.

## 3. Admin security and permissions

Retain the working password + authenticator login, recovery protections and
session revocation. First verify backend role checks for all admin actions.
Require recent verification for sensitive changes. Test auditor restrictions,
expired/revoked sessions, failed-attempt limits and one-time recovery behavior.

Passkeys are a useful optional next layer, not a substitute for authorization.
If feasible before the freeze, enroll only after existing strong verification
and use server-verified WebAuthn challenges for sensitive-action confirmation.
Device fingerprint/face/PIN options depend on the authenticator; a normal web
passkey flow must not be advertised as guaranteed fingerprint-only. Biometrics
stay with the device. HTTPS and correct relying-party/origin configuration,
credential revocation and recovery tests are part of this feature. A local UI
success callback is not proof to the backend. If those gates cannot be tested,
defer passkeys and demonstrate the existing verified MFA flow honestly.

## 4. Class demo election and jurisdiction checks

Use a separate academic election and consenting participants. Collect only
necessary information. Use demo voter identifiers instead of government IDs.
Let participants enter their own credentials; never use a class-wide password.
Do not share real phone numbers, passwords, OTPs or face templates in the report.

Create example jurisdictions: State A/Constituency A1, A/A2 and B/B1. These are
demo assignments, not representations of classmates' legal voting eligibility.
Eligibility must come from the administrator-approved registry and election
scope, not a user's editable form, browser location, IP address or a client flag.

Test through the API as well as the interface:
- A/A1 voter -> A/A1 election: allowed once while open.
- A/A2 voter -> A/A1 election: rejected when constituency-restricted.
- B/B1 voter -> A/A1 election: rejected.
- Tampered election_id, state, constituency or candidate_id: rejected.
- Candidate from another election, pending/unregistered voter, closed poll:
  rejected.
- Two concurrent submissions by the same voter: exactly one accepted.

For a broader election, explicitly define the applicable eligible scope.
Test state and constituency IDs, not fragile differences in typed names.

## 5. Candidate profiles and evidence

Earlier snapshots contain some candidate-photo/profile code. Confirm installation
and complete it rather than duplicating it. Add photo preview/crop/compression,
clear error handling, and a real upload/save/read round trip.

Use the same structured fields for every candidate: name, party/independent,
election/constituency, education, occupation and relevant experience, previous
party/public roles, community work, manifesto/priorities and evidence sources.
Avoid collecting unrelated sensitive biography details.

Workflow: draft -> submitted -> under review -> published or rejected.
For each important claim, record submitted evidence, reviewer, review date and
what was checked. Show unverified/not supplied honestly. Candidate declarations
alone are not proof. Lock or version approved content and preserve an audit trail;
material edits require re-review. Reviewers need access controls. Publish only
appropriate public evidence; redact personal details in documents.

Fictional demo content must be labelled fictional, with no claim of real-world
verification. For real profiles, use candidate consent and inspect independent
sources where possible. A database flag, AI check or blockchain hash cannot prove
that a degree or community-work claim is true. Hashes can establish that reviewed
content has not changed after a checkpoint, if independently verified.

Upload checks include authentication/authorization, size and pixel limits,
actual decoding and safe re-encoding, permitted formats, generated filenames,
safe storage/delivery and metadata removal. Do not trust a filename, MIME header
or short magic-byte check alone. Do not fetch arbitrary candidate photo URLs.

## 6. Security evidence and regression testing

Start checks while making changes, then run the end-to-end regression. Track
each item as NOT TESTED, PASS, FAIL or NOT APPLICABLE with reason and evidence.
The 36 screenshot checks are transcribed in SECURITY-CHECKLIST.md. They are
prompts, not evidence that SecureVote is secure or vulnerable.

Additional election-specific checks: jurisdiction, duplicate-vote races, OTP
expiry/replay/rate limiting, admin TOTP replay, recovery and role limits,
continuous camera identity switch, multi-face locking, face spoof attempts,
ballot/identity separation, no candidate choice in accessibility logs, tamper
detection, Merkle proof rejection for modified data, anchoring permissions,
poll lifecycle, backup restore and restart behavior. Test with disposable data.

Do not call checks PASS from reading a feature name. Keep concrete requests,
responses, test names and safe screenshots. Remediate and retest real findings.

## 7. Academic integrity and demonstration claims

Cite frameworks, models, libraries, diagrams, papers and borrowed assets/code;
retain required licenses and disclose AI assistance according to college policy.
Write explanations from the actual implementation and understand each part.
Use the institution's approved similarity checker. No tool can guarantee zero
plagiarism or validate every claim. Do not alter text merely to evade detection.

Keep a feature/status/evidence table. Explain the local Hardhat chain honestly:
it demonstrates blockchain anchoring but is not an independently operated public
election network. Show actual proofs/receipts and distinguish proposals from code.

## 8. Tutorial, presentation and report

After core screens/data settle, capture the tutorial and safe screenshots.
Aim to freeze feature changes on Tuesday evening, 13 October; unresolved
critical failures take priority over optional additions. Prepare a recorded
backup demo and documented startup order. Wednesday is for rehearsal and checks.

Suggested presentation ownership:
- Shirin: problem, objectives, accessibility needs and user journey.
- Madeeha: registration/login, voter interface, candidates and real demo.
- Isra: cybersecurity, MFA, face-session protection and blockchain proofs.
- Ishaq: backend/database, jurisdiction tests, results, limitations and conclusion.

Balance speaking time after the slide count is fixed. Each member should explain
their own code path and one verification example. This split is proposed.

Write the report from confirmed behavior using the supplied VTU guidelines:
architecture, requirements, implementation, testing evidence, results, limits,
references and individual contributions. Do not mark pending work completed.

References for implementation/review:
- https://support.google.com/accessibility/android/answer/6006598
- https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html
- https://learn.microsoft.com/en-us/windows/security/identity-protection/passkeys/
- https://owasp.org/projects/asvs
- https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
