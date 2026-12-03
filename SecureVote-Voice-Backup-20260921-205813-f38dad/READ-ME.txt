SECUREVOTE VOICE REPAIR — 21 September 2026
Based on SecureVote-Voice-Current.zip uploaded by Isra.

INSTALL
1. Stop only Expo (the terminal running port 8081) using Ctrl+C.
2. Open Install-SecureVote-Voice-Repair.txt, copy ALL its contents into PowerShell and press Enter.
   Alternatively save the PS1 and run it using PowerShell -ExecutionPolicy Bypass -File <path>.
3. Restart frontend:
   cd C:\dev\voting-app
   npx expo start --web --clear --port 8081
4. Refresh the browser. Choose the desired language, then open Accessibility.
5. Select a matching voice, choose Comfortable speed, and press Test this voice.
6. Enable Voice guidance. Dashboard and candidate pages now expose their existing read/stop buttons.
   Try Stop midway, then Repeat. Change pages and ensure the old speech stops.

WHAT WAS ACTUALLY WRONG
AccessibilitySettings defined voice state and functions but omitted them from its Context value.
The dashboard/candidate screens could not access voiceGuidance, speakText or stopVoice.
The "slower voice" rate applied to the enabled message but not page reading.
No explicit installed voice was selected; requesting a language does not create its voice.
Landing help used a separate English-only speech implementation.

WHAT THIS PATCH DOES
- Exposes the missing voice context functions and state.
- Centralizes landing, dashboard and candidate speech through one controller.
- Selects an installed voice matching the chosen language, with a selectable voice list and sample.
- Supplies short voice samples and landing help in English, Hindi, Kannada, Urdu, Malayalam, Tamil and Telugu.
- Uses a consistent selected rate (0.75, 0.9 or 1.0) and natural pitch.
- Breaks long speech into short sentences, including Indic sentence punctuation.
- Stops old callbacks from restarting cancelled speech; clears replay text when leaving supported pages.
- Shows missing-voice/playback errors and offers voice refresh.
- Saves preferred voice, speed and guidance switch locally; does not store spoken page content.
- Adds a small Stop/Repeat/Voice settings bar while guidance is enabled.
- No paid API, package installation, account or microphone is required by this patch.
- Device/browser speech services determine voice quality and availability. Some device voices may use an online service.

SCOPE AND LIMITS
This is a repair of the supplied voice functionality, not a completed accessibility certification.
It does not add a disability register, alter authentication or waive the face check.
It does not add voice commands, automatic casting, or a complete state-aware guide on every form.
Existing translations and candidate biographies are preserved. Mixed-language candidate content may still need language-aware segmentation.
Choosing a clearer voice requires listening on the actual device. A language without an installed voice cannot be spoken by this implementation.
Stop/Repeat are manual controls. Passwords and OTP fields are never automatically read by this repair.
Use headphones for private read-aloud content. Turn built-in guidance off when using a screen reader if the voices conflict.
A real accessibility evaluation must include blind users and people with different reading abilities, keyboard/screen-reader testing and mobile devices.

VALIDATION
Six changed/new JavaScript modules parse; identifier check passed.
10 speech-engine tests: matching, rates, sentence ordering, missing voices, cancellation races, latest-request-wins, errors and clearing replay.
4 React provider integration tests: actual context wiring, test sample while guidance off, saved speed, language selection/error, navigation clear.
Speech output is mocked in automated tests. Audio clarity, phone browser playback and PowerShell execution were not tested on Isra's device.

BACKUP / ROLLBACK
Installer checks current source hashes before replacing anything and uses the existing Expo Babel parser.
If source changed after the uploaded ZIP, it stops instead of overwriting the changes.
Originals and Restore-Voice.ps1 are placed in C:\dev\SecureVote-Voice-Backup-<timestamp>.
Stop Expo, run that rollback script, and restart Expo with --clear if restoration is needed.
No backend, .env, API address, database, candidates or ballots are changed.

CONTINUE IN NORMAL CHATGPT
I use SecureVote at C:\dev\voting-app with backend C:\dev\backend.
I installed (or am about to install) the 21 September SecureVote Voice Repair built from SecureVote-Voice-Current.zip.
Read the scope and validation above. Do not assume this completed all accessibility requirements.
Next goal: voluntary assistance preferences, a complete step-by-step guide based on actual page state, and an independently approved alternative verification path for people unable to perform camera challenges.
Do not label a person as blind without their input or turn a disability preference into an authentication bypass.
For faults, inspect the current files and browser console before proposing replacement code.
