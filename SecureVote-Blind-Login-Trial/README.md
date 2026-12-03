# SecureVote: optional blind-help login trial

This small trial adds **Help for blind users** to the existing voter login
page. It keeps the ordinary voice controls, selected voice, voice speed,
highlighting, language selector and other screens as they are.

Only three app files are installed: an additive change to LoginScreen.js and
two new help modules. No shared voice file, authentication function, admin
screen, face check, vote flow, backend or blockchain file is replaced.

## Install

Use this after restoring the interface you preferred. Do not reinstall the
rejected Simple Voter Help or full Blind Guided update for this trial.

1. Stop Expo with Ctrl+C.
2. Extract the whole ZIP into `C:\dev\SecureVote-Blind-Login-Trial`.
3. Run in PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\dev\SecureVote-Blind-Login-Trial\Install-Blind-Login-Trial.ps1"
```

4. After Installed appears, restart:

```powershell
cd C:\dev\voting-app
npx expo start --web --clear
```

The installer accepts the reviewed October 5 ordinary voice interface and
October 9 interface without replacing either one. It checks their known
source hashes. The rejected October 10/11 redesigns and unknown versions are
refused, rather than silently overwriting them. If a file differs, keep the
message and share that named file for review; do not force installation.

For a different app folder, pass `-Root "C:\your\app"` after the script path.
An automatic backup is saved under `SecureVote-Blind-Login-Trial-Backups`
inside the app. Stop Expo and run the restore script from that dated backup
folder to undo the trial. The installer prints its exact location.

## Try the login page

- Leave the new button alone: your ordinary login and voice controls work as
  before. No new speech starts automatically just because the page opened.
- Press **Help for blind users**. The app opens a full-screen login helper
  using the same controlled login values and existing login callback. It
  speaks a short orientation and focuses one field at a time.
- Enter mobile/email, then choose **Next**. Enter password, then choose
  **Next**. The app does not read either typed value aloud.
- Press the actual **Voter Login** button to request the OTP. Next and Repeat
  never make a login request. There is no new account, separate login API or
  security bypass.
- When the server sends the OTP challenge, the helper moves to the code field.
  Enter six digits, choose Next, then press **Verify and Continue** yourself.
- **Back** is at bottom left, **Repeat** in the middle, **Next** at bottom right.
  These positions remain the same in Urdu. **Close help** is at the top.
- The normal voice guide is paused only while the trial is open and is
  restored when it closes. Your saved voice, rate and language settings are
  not rewritten. Typing values remain in the same login form state.

This is real login, not a simulated vote or training account. Use an existing
test voter for the first trial. Password and OTP use masked inputs here. The
app never speaks their values, but device keyboard/screen-reader typing echo
has its own settings. Use a private place or headphones.

The app voice is the default. No VoiceOver/TalkBack setup screen is imposed.
If a native screen reader is detected, or the existing interface is already
in reader mode, the trial keeps normal labelled controls without adding a
competing app narrator. Web screen readers cannot be reliably auto-detected.
Existing screen-reader preferences are respected rather than overwritten.

## Scope and remaining checks

This trial covers login and OTP only. Registration, password recovery, camera
guidance and voting are not expanded by this package. A complete blind voting
experience is still pending. Someone unfamiliar with their device keyboard
will still need device orientation; three buttons alone do not establish
independent usability. Test with a blind participant before expanding.

Instructions are included in English, Hindi, Kannada, Urdu, Malayalam, Tamil
and Telugu. They use the same installed device voices as before. Translations,
pronunciation, touch layout and mobile keyboard behavior need phone testing.
The helper does not add dictation, vibration or custom swipe/tap gestures.

Component tests use simulated platform controls/speech; see test-results.txt.
The unchanged login code is verified by removing only the added import and
component tag and checking the original file hash. This verifies preservation
of existing code, not a security audit of that code. No live Windows install,
phone, camera, server login or TalkBack/VoiceOver end-to-end test was run here.

Optional developer tests (isolated dependencies, outside the app):

```powershell
cd C:\dev\SecureVote-Blind-Login-Trial\test-runtime
npm install
cd ..
node --test .\tests\login-trial.cjs
```
