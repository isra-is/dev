# SecureVote — Review, receipt and results accessibility connection

## Install
Stop Expo with Ctrl+C. Open Install-SecureVote-Review-Accessibility.txt, select all, copy and paste into PowerShell. The default project is C:\dev\voting-app. The installer refuses files that differ from the reviewed October 4 upload, parses all three replacement files using the installed Babel parser, backs up existing source, and writes the patch. It does not need a backend restart or authenticator reset. It does not edit admin files or the database.

Then run:

```powershell
cd C:\dev\voting-app
npx expo start --web --clear
```

Backend should remain running. If the installer prints STOPPED, share just the error text. Do not bypass its source guards.

## Changes
- Review, receipt and results headers use the existing language selector and accessibility panel instead of placeholder alerts.
- These screens subscribe to text sizing and high-contrast preferences. Header controls wrap, and common buttons have minimum 44-unit hit areas.
- Seven-language copy for main review/confirmation/receipt/results labels, outcomes and vote counts. Urdu text uses right-to-left writing direction. Candidate names, parties and official election data are retained from the actual records.
- Explicit read-aloud controls use the existing voice engine and transcript/highlighting behavior. No speech starts automatically. Changing language/content or leaving the page clears speech.
- Selected-candidate speech has its own explicit button, separate from general instructions. It does not choose or cast a vote. Consider headphones when reading a choice aloud.
- Checkbox has a translated accessible label; final button exposes busy/disabled state; headings and error notices have accessibility roles.

## Test on your computer
Use a test election and an eligible test voter. Do not cast a real or important ballot merely to test the UI.
1. Go to candidate selection, choose a candidate, then open review.
2. Switch among English, Kannada, Hindi, Urdu, Malayalam, Tamil and Telugu. Confirm that the title, confirmation and final button change, while the selected candidate remains the same.
3. Open accessibility from this page. Try larger text and high contrast. Check at narrow browser width and with browser zoom for clipping.
4. Use only Tab/Shift+Tab and Enter/Space to reach language, accessibility, speech, confirmation and final action. Inspect focus visibility. Run NVDA on Windows or TalkBack/VoiceOver on supported devices to check names, state announcements and navigation.
5. Read the instructions, then separately read the selected candidate. Stop speech and change language. Confirm no old speech continues and no choice is changed.
6. The final action must stay disabled until confirmed and the existing identity session is ready. For a test ballot only, submit once, check the receipt and receipt verification, then inspect published results in a closed test election.
7. Verify results with a winner, tie and zero votes when those test fixtures are available.

## Scope and limits
This is the first accessibility connection patch, not completion of the whole accessibility roadmap. Core copy is translated; server errors, some camera/security explanations and candidate-provided descriptions can still be English. Translation wording needs review by fluent speakers before demonstration as fully supported. Speech pronunciation and word-boundary events depend on the installed voice/device. This patch does not install language voices, generate seven-language recordings or guarantee individual-word highlighting in every language. It reuses the existing speech engine and its unavailable-voice messages.

Five automated tests passed: seven-language key/placeholder checks; rendered review/control checks; manual confirmation/session gating and receipt transition; dynamic results and speech in all languages; structural equality of the critical vote submission/authorization functions against baseline. UI tests use mocked React Native, navigation, API and preferences. No real votes were cast. Windows installer, physical-device screen readers, browser visual layout and native-speaker review were not run here. Simulated tests do not establish WCAG conformance.

The existing face/identity requirement is preserved. An equivalent accessible identity-verification path still needs a separate design and security review for people who cannot complete camera gestures. Do not describe this patch as fully accessible voting for blind users yet.

## Recovery
The source backup is created inside C:\dev\voting-app\SecureVote-Accessibility-Backups. It contains Restore-Review-Accessibility.ps1 and a restore manifest. Stop Expo before running that script. It restores only these three files and refuses if they have subsequently changed. If your project root differs, pass -Root with its path. No admin MFA configuration, ballots or database contents are restored or deleted.
