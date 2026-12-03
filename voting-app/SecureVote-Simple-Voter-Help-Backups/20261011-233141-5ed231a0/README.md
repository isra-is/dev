# SecureVote: simpler voter help

Prepared 11 October 2026. This is a source update for the existing Expo 54
SecureVote voter webapp. It is not a replacement application or a backend update.

## What you will see

- A single **Listen to instructions** button, changing to **Stop** while speaking,
  beside **Help**. Stop also disables automatic app narration until you choose
  Listen again.
- **Help** contains **Watch a demo**, **Help for blind users**, and **Voice and
  display**. Voice speed, available voices, text size and contrast are inside
  settings, rather than competing with the main voting actions.
- On the welcome page, the outline moves from Login to Registration when the
  spoken instruction changes. Face instructions use the actual current word
  reported by the speech engine. Word highlighting depends on the device voice
  providing word boundaries; it is not simulated with a timer.
- Seven languages for the new controls and instructions: English, Hindi,
  Kannada, Urdu, Malayalam, Tamil and Telugu. Spoken audio uses the installed
  device voices. This update does not install missing voices or add a cloud
  speech service. Translation and pronunciation still need native-speaker review.
- **Help for blind users** offers a screen-reader setting, optional vibration
  on supported devices, and a practice vote. The practice uses fictional A/B
  choices and requires selection, review and confirmation. It never calls the
  voting API. No disability registration or administrator approval is required.

## Install on Windows

1. In the terminal running Expo, press **Ctrl+C**.
2. Extract the entire ZIP into `C:\dev\SecureVote-Simple-Voter-Help`.
   Check that the installer and the `release` folder are both directly inside
   this folder; avoid an extra nested folder.
3. In PowerShell run:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File "C:\dev\SecureVote-Simple-Voter-Help\Install-Simple-Voter-Help.ps1"
   ```

4. After the installer says **Installed**, restart the app:

   ```powershell
   cd C:\dev\voting-app
   npx expo start --web --clear
   ```

If your app is in a different folder, pass `-Root "C:\your\app-folder"` after
the installer filename. The installer requires the reviewed guided-voice,
face and session-lock source versions, and existing npm dependencies.

If it says **Your file differs** or **Prerequisite differs**, stop and keep the
message. The preflight refuses to replace unknown versions. Do not delete files
or remove the checks to force installation; the current source must be reviewed.

## Restore the previous interface

The installer prints a backup folder under
`C:\dev\voting-app\SecureVote-Simple-Voter-Help-Backups`.
Stop Expo and run **Restore-Simple-Voter-Help.ps1 from that printed backup
folder**, then restart Expo with `--clear`. The copy beside this README in the
download is a template; it has no backup data. Restore checks that files have
not changed since installation before replacing them.

## Try it in this order

1. On the welcome page, choose Listen. Check that the outline follows Login
   and then Registration. Stop should stop speech without opening a page.
2. Open Help, then Watch a demo. Try Play, Stop, Next and Back. Try the phone
   language you normally use. If a voice is unavailable, open Voice and display.
3. For a blind user, first enable the phone's TalkBack or VoiceOver. On the web,
   also select **I use TalkBack or VoiceOver** in Help for blind users. The app
   cannot reliably detect a web screen reader; this switch prevents two voices
   speaking together. Native screen-reader detection is also supported by the
   shared code. Use the screen reader's normal gestures; the webapp does not
   override them with custom tap counts.
4. Try a practice vote, including changing the choice before confirmation.
   Confirm that focus reaches the review and completion message.
5. Using a test election, check registration, login, OTP, face positioning,
   candidate navigation, review and receipt with keyboard and screen reader.
   Listen controls must never select or submit a vote. Use headphones when
   listening to a private selection. Do not speak passwords or OTPs aloud.

Blind users who do not already know their phone's screen reader will need an
initial device orientation. This patch does not make an unfamiliar phone
independently usable without learning any controls. Test with actual blind
users and first-time phone users before presenting it as accessible end to end.

## Tutorial scope

The seven included MP4 clips are **illustrated examples with sample data**,
not recordings of the real application. They show registration, login, OTP,
face positioning, candidate selection, review and a receipt, with a moving
pointer and tap indication. They contain no embedded voice track: the app
plays the selected device voice alongside each clip. Next is manual.

Visual labels inside the clips are English; the surrounding captions and
spoken instructions use the chosen language. These short introductions do
not cover every field, failure state or full registration action. A complete
real-screen-recorded tutorial with reviewed narration, synchronized highlights
and subtitles in all seven languages remains to be made from the final app.
The included source script can regenerate these illustrations.

## Security and privacy boundary

This changes shared voter help and presentation. It does not modify the face
recognition controller, session lock, OTP/authentication, eligibility checks,
vote submission API, backend database, blockchain contract or admin security.
Existing candidate photos and information are kept as supplied; none are
invented. Accessibility does not bypass verification. Admin routes suppress
the shared app narration and voter Help panel.

## Verification and remaining checks

See `test-results.txt` and `package-validation.txt` for the checks actually run.
The component tests check speech isolation, private-selection confirmation,
highlight offsets, practice confirmation and tutorial playback. The source
bundle uses test adapters for camera, speech and server services.

This environment could not open the browser preview. Actual Windows installer
execution, phone layouts, device speech quality, TalkBack/VoiceOver operation,
live face verification and full real-voting flow have **not** been tested here.
An illustrated preview and passing unit tests are not a substitute for those
checks. No files on your Windows machine have been changed by this download.

Optional developer test run (separate from the app dependencies):

```powershell
cd C:\dev\SecureVote-Simple-Voter-Help\test-runtime
npm install
cd ..
node --test .\tests\assistance.cjs
```
