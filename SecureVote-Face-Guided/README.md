# SecureVote guided face check — 8 October 2026

This update changes the login/enrolment face screen. It gives the camera a circular guide, one current instruction, a progress ring based on accepted checks, spoken guidance on the visible instruction, and specific retry/help messages. It preserves the existing continuous voting-session lock, voting pages and blockchain code.

## Install

1. Stop Expo using Ctrl+C in its terminal. Keep your backend and blockchain running.
2. Extract this entire ZIP to `C:\dev\SecureVote-Face-Guided` (the installer and `release` folder must be together).
3. Open PowerShell and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\dev\SecureVote-Face-Guided\Install-Guided-Face.ps1"
```

4. When it reports Installed, start the app again:

```powershell
cd C:\dev\voting-app
npx expo start --web --clear
```

Use your existing working phone address. Camera access on a phone requires a secure browser connection; localhost on your PC is a separate exception.

The installer checks reviewed file versions before writing anything. It expects the guided voice update and the working October 5 session-lock fix. It does not reset enrolments, change matching thresholds, replace models, or change the database. If a prerequisite differs, it stops before modifying the app. Share only its error message; never share passwords, keys or the database.

## How it behaves

- Press **Start face check** and follow the instruction next to the circle.
- The existing five movement checks remain: centre and hold, blink, turn, centre, opposite turn. Matching is the sixth check. A completed movement sequence alone never shows 6/6 or identity success.
- After the movement check, existing post-login accounts are compared automatically. First enrolment still requires an explicit Enrol action and an administrator-approved reference.
- **Listen to directions** enables spoken instructions. **Repeat**, **Stop** and **Voice settings** remain available in the same camera card. There is no duplicate transcript box.
- English, Hindi, Kannada, Urdu, Malayalam, Tamil and Telugu use the selected language. Voice availability and pronunciation still depend on installed device voices. This update does not install speech voices or send recordings to a cloud speech service.
- Real speech timing highlights the current word in the actual visible instruction. If the engine does not supply reliable word timing, the instruction is highlighted as a whole. Timing is never invented.
- Dim/overexposed frames get early lighting guidance. Three final captures still pass the existing quality and matching policy.
- A second face, lost face, frozen/muted/stopped camera, backgrounding, cancellation or navigation away invalidates the current attempt. A late response cannot restore its success. Camera access stops when you leave this screen.
- A mismatch offers a fresh retry and **Need help?**. The previous post-login “verified-login fallback” button is removed from this screen; a failed face check is not displayed as approval. This is a UI change, not a new backend authentication boundary.
- Identity-review help covers repeated failure and difficulty performing the movements. It does not create a disability label, lower thresholds or automatically approve a failed check. An administrator still needs an independent identity-review process.

## Short phone check

Use a test account and do not cast a real vote for these checks.

1. Check your own face in even front lighting. Confirm the ring reaches 6/6 only after matching.
2. Try the seven languages and Listen / Repeat / Stop. Confirm that the spoken instruction is the one on screen. Have fluent speakers review the translated guidance and name pronunciation before demonstrations.
3. While comparison is running, invite a second person into view. Confirm it requires a fresh check even after they leave. Repeat with the other person alone; they must not match your account.
4. Switch away from the tab, cover the camera or disconnect it. Confirm an old success cannot be continued.
5. Try a genuinely dim room: the app should explain the lighting issue. If your face still fails in good conditions, request a review of the approved reference photos; do not reduce the threshold.

Real-person false-accept and false-reject rates have not been measured by this update. Styling and clearer capture guidance do not establish recognition accuracy. Keep a test record of conditions and pass/fail outcomes without storing raw face images or biometric measurements in logs.

## Validation and limits

18 new automated checks pass (controller transitions, stale responses, cancellation, quality cues, translations, actual speech offsets, UI controls and synthetic matching policy). The existing 13 session-lock tests and 4 capture tests also pass. Browser bundling with the reviewed translation and accessibility modules passes; Expo platform adapters were stubbed for that build. No live device-camera test or Windows PowerShell execution was possible in the build environment.

This remains the existing academic browser liveness and FaceRes system. It is not Pixel/Apple hardware face authentication, a validated presentation-attack detector, or server-attested camera capture. Browser-side gates can be modified by a hostile client. Encrypted templates and server matching remain separate from the local movement check. No external biometric vendor was enabled.

The progress ring and guidance do not alter the matching threshold. A real evaluation with consenting test participants is needed before describing accuracy or claiming resistance to photos, videos or masks.

## Restore

The installer prints a backup directory inside `C:\dev\voting-app\SecureVote-Face-Guided-Backups`. Stop Expo and run the `Restore-Guided-Face.ps1` inside that exact backup. It restores the previous files only if they have not changed since this update. Restart Expo with `--clear`.

## Included source

- `src/screens/FaceEnrollmentScreen.js`: connects the existing liveness/matching flow to the new screen and rejects interrupted results.
- `src/accessibility/GuidedFaceCheck.js`: camera layout, accessible actions and in-place speech highlighting.
- `src/accessibility/FaceCheckCopy.js`: seven-language camera guidance and recovery copy.
- `src/security/FaceCheckPolicy.js`: attempt lifetime, progress count and lighting guidance.
- `src/accessibility/GuideCopy.js`: unchanged shared translations, included for dependency verification and reproducible tests.

The installer applies these frontend files only. Test fixtures are reviewed snapshots and are not installed into your app. Optional isolated tests: install the dependencies in `test-runtime`, then run `node --test tests/face-check.cjs` from the extracted folder.
