# SecureVote voter assistance — 9 October 2026

Optional assistance for voters who are blind, have low vision, have difficulty reading, or prefer spoken guidance. Available to every voter without an administrator recording a disability. App voice and haptic assistance are blocked on every admin route; ordinary keyboard and device screen-reader access remain available. Admin password/TOTP MFA is unchanged. Fingerprint/passkey authentication is not added by this update.

## Install

1. Stop Expo with **Ctrl+C** in its terminal. Leave your backend and blockchain running.
2. Extract the entire ZIP to **C:\dev\SecureVote-Voter-Assistance**. The installer, manifest and release folder must be together.
3. Run this in PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\dev\SecureVote-Voter-Assistance\Install-Voter-Assistance.ps1"
```

4. After it reports Installed, restart Expo:

```powershell
cd C:\dev\voting-app
npx expo start --web --clear
```

Use your existing working phone address. This package requires the reviewed guided-voice and working session-lock updates. It accepts the reviewed October 8 face update whether or not that update has already been installed. It includes that face controller and its interface, so a separate face ZIP is unnecessary. Existing guarded blockchain-receipt variants are accepted and preserved.

If the installer says a file differs, stop and share that error message. Do not force replacement: your local file may contain newer work. It validates known versions and source files before installation, keeps backups, and rolls back if copying fails. No new application dependencies or database changes are required.

## Turn it on

Open **Voter assistance** near the top of a voter page (or the accessibility button on the face screen).

- **App voice guidance:** Previous/Next move to the actual field or button. The control is outlined, scrolled into view, and its label/instruction is spoken. Type in the field or activate the actual button to continue. Repeat and Stop remain available. Merely moving focus never selects a candidate or casts a vote.
- **Use my screen reader:** app speech is suppressed. Use normal TalkBack/VoiceOver gestures, or Tab, Shift+Tab and Enter with a keyboard. Previous/Next also move focus. Native screen-reader detection pauses app speech automatically; in a phone web browser choose this mode explicitly.
- **Assistance off:** automatic guidance stops. A deliberate Listen action can still read information; use Stop to end it.
- **Vibration feedback:** optional short pulses for movement or a changed face instruction, two pulses for an error. These are attention cues, not proof of identity or proof that a vote was recorded. A device may not support vibration, including some mobile browsers.

Mode and vibration preference are stored only on this device. No disability flag is submitted to the server.

## Voting and privacy

- Registration and login guide the user through the real fields. App guidance never speaks typed password or OTP values. A device screen reader has its own settings for typing echo and secure fields.
- Candidate buttons include the actual candidate name. Listen uses the current candidate record; it is not a recording of one fixed election. The app does not recommend a candidate.
- Reading **your selected candidate** requires a separate **Read my choice now** confirmation with a headphone/privacy warning. The device screen reader can still read visible content when the user navigates to it, so use headphones in shared spaces.
- The voter must still select, review, confirm, and deliberately cast the vote. This update cannot submit a vote through voice commands and does not change voting API authorization.
- Existing face checks, matching threshold, session locks and blockchain receipts remain in place. Assistance does not approve a failed face check. Someone who cannot complete the required movement checks still needs a separately designed, independently verified accommodation; this patch does not solve that authentication limitation.
- No microphone recording or cloud voice service is added. The app uses the existing device/browser speech engine. The operating system controls whether an installed voice itself needs a network connection.

## Languages and highlighting

New assistance controls/help are supplied in English, Hindi, Kannada, Urdu, Malayalam, Tamil and Telugu. Existing translated form guidance is reused. Names and supplied candidate information remain the actual data, not invented translations.

Speech quality and language availability still depend on the device's installed voices. The single prerecorded Kannada welcome is not a replacement for a Kannada voice capable of reading dynamic names and instructions. Have fluent speakers check translations and pronunciation before a demonstration.

Existing in-page word highlighting uses real speech boundary events. The face instruction now also uses the engine's actual start/end offsets. If a voice exposes sentence timing only, the sentence is highlighted. There is no simulated word timing or large duplicate transcript.

## Short acceptance check on your phone

Use a test account. You can stop before the final Cast vote action.

1. On the landing page choose a language and open Voter assistance. Try app voice, Repeat and Stop.
2. On Login and Registration use Previous/Next. Confirm focus moves to the named field, the phone keyboard opens where appropriate, and typed secrets are not spoken by the app.
3. Turn on TalkBack or VoiceOver, then choose Use my screen reader in the web app. Navigate labels and buttons using ordinary gestures. Confirm only one voice speaks. Test with a blind participant who already knows their screen reader; do not treat closing your eyes as an equivalent usability test.
4. On the face page check audible/reader directions, Stop, help and optional vibration. Test in even light and confirm an interrupted identity check needs a fresh check.
5. Browse multiple candidates and profiles, then compare. Confirm each Listen action reads the corresponding current candidate. Use headphones. Merely pressing Next must not select anyone.
6. Select a test candidate and review. Confirm the choice is read only after the explicit app Listen confirmation. Change your selection and check that the old name is not replayed. Do not cast unless you intend to record the test vote.
7. Navigate to Admin Login while assistance is enabled. Confirm app speech stops and no voter-assistance bar appears. Check the existing admin password and authenticator flow still works.
8. Refresh and revisit settings: mode and vibration preference should remain. Check all seven languages on the actual demo phone.

## Validation

31 automated checks pass for assistance and the included face flow. They cover admin/unknown-route speech blocking (including forced requests), immediate route cancellation, reader mode, native reader detection, preference loading races, focus movement without voting, hidden/modal controls, secret-value exclusion, private-choice confirmation, haptics, translation completeness, real speech offsets, interrupted face checks and synthetic matching policy. The existing 13 session-lock and 4 capture checks also pass. Those session/capture modules are preserved and checked by installer hashes.

JavaScript parsing, local imports, and a browser bundle with the reviewed speech/i18n modules pass. Expo platform adapters were stubbed for that bundle. Windows PowerShell execution, live camera behavior, actual phone haptics, screen-reader usability and language pronunciation have not been tested here. This is not a claim of WCAG certification or independently validated biometric accuracy.

The included optional tests use isolated dependencies, not your app's dependencies:

```powershell
cd "C:\dev\SecureVote-Voter-Assistance\test-runtime"
npm install
cd ..
node --test tests/assistance.cjs tests/face-check.cjs
```

## Restore

The installer prints the backup directory under `C:\dev\voting-app\SecureVote-Voter-Assistance-Backups`. Stop Expo and run **Restore-Voter-Assistance.ps1** from that exact backup. It refuses to overwrite a file that has changed since installation. Restart Expo with `--clear`.

## Main source files

- `App.js`: route tracking for voter/admin separation.
- `AccessibilitySettings.js`, `useVoterAssistance.js`, `VoterAssistanceOptions.js`: assistance mode, device preference, native reader detection, optional haptics and settings.
- `InPageReading.js`: actual control focus, original-page highlighting and private-choice confirmation.
- `VoterAssistanceCopy.js`, `VoterAssistancePolicy.js`: seven-language help and isolated rules.
- `EntryGuide.js`, `CameraGuidance.js`, `GuidedFaceCheck.js`: form errors, camera cues, shared feedback and speech timing.
- `CandidatesScreen.js`: named, translated candidate action labels.
- `FaceEnrollmentScreen.js`, `FaceCheckPolicy.js`, `FaceCheckCopy.js`, `GuideCopy.js`: included reviewed guided-face controller and shared copy.

Admin screen source, backend, database, MFA, vote submission, and blockchain contracts are not replaced.
