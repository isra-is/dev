# SecureVote spoken action guidance — 5 October 2026

This update adds opt-in help to the existing voter screens. Select **Guide me** on the page. It highlights the next actual control, speaks a short instruction in the selected language, and waits for your action. On forms, finish a field and move out of it to hear the next instruction. Repeat replays the instruction; Stop ends the assistance.

## Install on your Windows project

1. Stop Expo using Ctrl+C in its terminal. Your backend can remain running.
2. Extract this ZIP to `C:\dev\SecureVote-Guided-Voice`.
3. In PowerShell run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\dev\SecureVote-Guided-Voice\Install-Guided-Voice.ps1"
```

Wait for the green `Installed` message, then start the frontend:

```powershell
cd C:\dev\voting-app
npx expo start --web --clear
```

The installer checks every file against reviewed versions before writing, validates the new JavaScript, saves the previous files, and restores them if copying fails. If it prints `STOPPED`, copy that message to the chat. It deliberately stops for unreviewed local edits. It accepts the reviewed October 4 source, the review/results accessibility update, or the in-page reading update.

## Included

- Guidance on the landing page, login/OTP, registration, dashboard, candidate list/profile/comparison, vote review/receipt, results and face-check screen.
- English, Kannada, Hindi, Urdu, Malayalam, Tamil and Telugu instructions. Urdu controls use the appropriate reading direction. Speech uses a voice installed on the device; this package does not install voices or send speech to a new service.
- A short instruction and an outline on the actual control; no duplicate transcript underneath the page. The app does not automatically type, choose a candidate, accept a checkbox or submit a vote.
- Listen controls for the current candidate's displayed information. A separate Read my selection control on review. Reading never selects a candidate.
- Word highlighting in candidate information and the live camera instruction when the device provides word-boundary events. Otherwise the candidate text being spoken receives a broader highlight, without inventing word timing.
- Local camera positioning directions for missing/multiple faces, distance, horizontal/vertical position and the existing liveness phases. Repeat also repeats the latest spoken camera cue. Optional vibration is shown on supported devices.
- Existing keyboard/screen-reader roles and labels remain available. In native builds, detected screen readers suppress the page guide's app speech. Browsers do not reliably expose whether a screen reader is running: use Stop if two voices overlap, and continue using your screen reader.

## Quick phone check (use a demonstration election/account)

1. On login, select a language and press Guide me. The mobile/email field should be outlined. Enter a test identifier, move to the password field, and check that it explains the field without reading the entered password. Press Stop and verify that speech stops.
2. Repeat with Kannada or another installed language. Check that the language changes the instruction, not just the button label. If no voice exists on that device, use Voice settings or the phone where your languages already worked.
3. Open the candidates. Listen to two different candidates. Check the name and information match the current card, then open a profile and comparison. Listening must not select anyone.
4. Select a candidate manually and open review. Check that the candidate choice is not automatically spoken. Read my selection should read it only when pressed; use headphones or a private setting. Do not cast a real vote for this test.
5. Start camera guidance. Move closer/farther and move your head to each side. Confirm the direction helps you reach the centre. Try Repeat and Stop. Complete the existing blink/head-turn sequence. Camera position alone must never produce identity approval.

## Scope and verification

Six automated checks passed: input progression and privacy; actual-word highlighting without selection; all seven prompt sets and language switching; camera geometry/phase cues; parsing and preservation of critical authentication/vote/face-comparison routines; and shared camera Repeat/Stop behavior. The isolated UI test bundle builds with simulated speech, camera and backend adapters. The cloud browser could not reach the local test server, so a live browser UI run was not completed.

Real-device voice quality, pronunciation, camera orientation and screen-reader usability still require the short device check above. Translation text needs feedback from fluent speakers. Candidate names and source-provided biography text are read as supplied, not automatically translated or replaced. Native-language candidate biographies must be supplied as approved candidate data.

Camera positioning assistance does not repair face-match accuracy. This update does not change face thresholds, approve a failed match, remove an identity check, or claim production anti-spoofing. The reported makeup/tired-face recognition issue needs separate diagnosis with representative captures and an appropriate approved fallback.

The current local face/liveness implementation remains a web-prototype feature; the new help does not turn it into a complete native-camera implementation. No admin credentials, database, ballots or blockchain files are in this update.

## Restore

The installer prints a `SecureVote-Guided-Backups` path. Stop Expo, then run the `Restore-Guided-Voice.ps1` saved inside that specific backup folder. Restore refuses to overwrite files changed after installation. Restart Expo with `--clear` after restoration.
