# SecureVote — Audio-Haptic Guided Voting Mode

Prepared 10 October 2026. A separate, optional voter mode for the reviewed SecureVote project. This update does not require an administrator to label anyone as blind. Anyone can choose it.

## Install on your Windows computer

1. Download the ZIP and extract all its contents into `C:\dev\SecureVote-Blind-Guided`. The installer should be directly inside that folder, beside `manifest.json` and the `release` folder.
2. In the terminal running Expo, press **Ctrl+C**. Keep your existing backend and blockchain configuration.
3. Open PowerShell and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\dev\SecureVote-Blind-Guided\Install-Blind-Guided.ps1"
```

4. After it says Installed, restart the app:

```powershell
cd C:\dev\voting-app
npx expo start --web --clear
```

5. Reopen or refresh SecureVote on your phone using your existing working connection. Use a demo election/account for the first trial.

The installer accepts the reviewed original guided-voice files, the October 8 face update, and the October 9 assistance update. You do not have to guess whether you restored the October 9 update first. It restores the original ordinary voice interface and adds the new mode separately. Older unused assistance modules may remain on disk, but the new app does not import them.

The reviewed continuous identity/session-lock update is required. Your review/receipt page is matched to its known version, preserving its blockchain receipt features. Unknown local changes cause the installer to stop before changing app files. If it reports a mismatch, share the error and the named source file; do not force-copy over your current project.

No new app packages, paid speech service, admin changes, database migration, or blockchain redeployment are needed. Existing app dependencies must already be installed.

## Try the new mode

1. Choose your language using the existing language selector.
2. Tap **Guided voting mode** near the top of a voter page.
3. Listen to the privacy instructions. Candidate information and explicitly reviewed personal details may be spoken. Use headphones or a private place. The app's guide does not read passwords or OTP values.
4. Choose **Use app gestures and voice** for SecureVote's spoken guidance, or **I use TalkBack or VoiceOver** if you are using TalkBack/VoiceOver.
5. Enable vibration if wanted and offered by your device.
6. Choose **Practise gestures**. Follow the three spoken exercises. Practice does not select candidates, register an account or cast a vote.
7. Choose **Start guided mode**.

Use the large labelled gesture area in the guidance panel, not anywhere on the phone:

| Action | Result |
|---|---|
| Swipe right | Speak the next available step |
| Swipe left | Speak the previous step |
| Double tap | Activate the current step or focus its input |
| Previous / Next / Activate buttons | The same actions without gestures |
| Repeat | Speak the current instruction again |
| Stop | Stop the app's speech; Repeat or a deliberate navigation action resumes it |
| Settings | Reopen this mode's setup |
| Exit guided mode | Return to the ordinary voter interface and voice controls |

The current field/control is outlined on the actual page. Enter information with the device keyboard. The guide does not capture dictation itself. A device keyboard's dictation can be used for appropriate nonsecret fields; do not dictate passwords, OTPs or private ballot choices. The app cannot control the device keyboard's own speech/privacy settings.

With a screen reader, use its normal gestures and the labelled controls. SecureVote's custom gesture pad and narrator are paused to avoid competing gesture handling and two voices. Native reader detection is included; in the phone's web browser, choose the screen-reader option explicitly.

## What happens at each stage

- **Registration/login/OTP:** field names and instructions are spoken. Navigation focuses the real input. Input values are excluded from automatic field narration. The registration review can read the displayed personal details, excluding the password.
- **Camera:** spoken directions help with position, lighting and the existing liveness sequence. Opt-in vibration distinguishes movement, position and warnings on supported devices. A position cue is not identity approval. Existing matching, liveness, multi-face handling and session locks remain authoritative.
- **Candidates:** the guide uses the candidate names, parties and supplied information currently in the election. Navigating does not select a candidate. Activation selects; it does not cast a vote. Existing profile and comparison actions remain available. Missing candidate biographies/photos are not invented by this patch.
- **Review:** the current selection is read in the confirmation. The existing review acknowledgement still applies.
- **Final vote:** activating Cast opens a separate guided confirmation. Hold its labelled area for two seconds, then release inside it. The timer alone never submits. Moving out, releasing early, cancelling, changing the choice, locking the session or leaving the mode invalidates that confirmation. A separate **Prepare final confirmation → Submit my vote now** button alternative is provided, including for screen readers.
- **After submission:** success is announced only when the existing app has received its vote receipt. A network/backend failure does not become a success message through the guide.

The existing voting callback still requests and checks a fresh voting authorization. This patch does not remove OTP, voter eligibility checks, duplicate-vote protection, anonymous ballot handling, receipt verification or blockchain code. It does not create a disability record. The new persisted preferences contain only reader-mode and vibration preferences; the mode itself and candidate selection are not saved in those preferences. Existing app/server storage is unchanged.

## Languages and practical limits

Instructions are supplied in English, Hindi, Kannada, Urdu, Malayalam, Tamil and Telugu. Candidate names and data remain the election's saved data; the patch does not generate translated biographies or alter names. Native-speaker review of translations and testing with blind participants are still needed.

Speech uses your existing voice engine and the voices available on the device. Translated text alone cannot install a missing voice. Your phone, where you already heard all seven languages, is the best first trial. Choose a clear voice and speed in the ordinary voice settings before starting the new mode. Vibration is optional and depends on device/browser support; audio and buttons work without it. A browser may expose vibration but decline a vibration request.

This is a prototype accessibility implementation, not a claim of universal accessibility or certified election security. The current face flow still requires its existing physical liveness actions; users unable to complete them need a separately designed, equally verified authentication alternative. This update does not invent an authentication bypass.

The separate multilingual screen-recorded tutorial discussed earlier is future work and is not included here. It needs a recording of the actual final app. This package includes an interactive gesture practice, not a video tutorial.

## First phone trial

Use a demo election. A submitted vote cannot be changed through this mode.

1. Start practice and complete right, left and double-tap exercises.
2. Navigate login fields. Check that field names are spoken, and password/OTP values are not spoken by the app guide.
3. Check camera-position cues. Bring a second face into view: the existing security flow must interrupt rather than approve either person.
4. Move between candidates without activating. Confirm the selection has not changed; then deliberately select one and review it.
5. Open final confirmation and cancel or release early: no vote should be submitted.
6. If you intend to submit a demo ballot, complete the hold-and-release or two-button confirmation and check the actual receipt.
7. Exit guided mode and check your ordinary voice controls. Test the labelled-button route separately with TalkBack/VoiceOver.

## Backup and restore

The installer prints its backup folder inside:

```text
C:\dev\voting-app\SecureVote-Blind-Guided-Backups\
```

To restore, stop Expo with Ctrl+C, open the exact dated backup folder printed by the installer, and run its included `Restore-Blind-Guided.ps1` from PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ".\Restore-Blind-Guided.ps1"
```

Then restart Expo with `--clear`. The restore script verifies the installed files and saved originals before writing. It refuses to overwrite subsequent edits. Restoring returns to the precise previous files, including the October 9 interface if that was installed before this update.

## Validation and package layout

- 36 automated checks passed for guided-mode interactions, hold/release, cancellation, secret-field narration, reader isolation, seven-language copy, camera controller behaviour and face UI adapters.
- 17 existing continuous-session and capture regression checks passed.
- All 20 frontend modules and three review-page variants were syntax checked; selected local imports were resolved.
- The face-screen browser bundle compiled with reviewed local voice/i18n modules and stubbed Expo platform adapters.
- Nine known source/receipt combinations passed simulated installation, idempotence and exact restoration. Unknown edits are rejected. Original vote authorization and blockchain code are byte-preserved in all three receipt variants.
- React rendering tests mock platform speech/camera interfaces. This environment did not run Windows PowerShell, live phone speech, vibration, real face recognition, or a full TalkBack/VoiceOver session. Automated success does not replace the phone trial above.

`release/` contains the frontend overlay. `variants/` contains version-matched review pages. `manifest.json` contains compatibility hashes. The installer chooses the matching payload; do not manually copy the default review page. `tests/` contains reproducible component/policy tests and nonsecret fixtures. `test-runtime/` is optional and isolated from your app. Validation summaries are included as text files.

Optional developer test commands, from the extracted package folder (not needed for normal installation):

```powershell
npm --prefix .\test-runtime install
node --test .\tests\blind-mode.cjs .\tests\face-check.cjs
```

Implementation references: [Expo 54](https://docs.expo.dev/versions/v54.0.0/), [React Native 0.81 accessibility](https://reactnative.dev/docs/0.81/accessibilityinfo), [gesture responders](https://reactnative.dev/docs/0.81/gesture-responder-system), [W3C pointer cancellation](https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html), [W3C gesture alternatives](https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html), [Vibration API](https://developer.mozilla.org/en-US/docs/Web/API/Vibration_API).
