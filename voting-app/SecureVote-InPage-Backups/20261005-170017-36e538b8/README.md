# SecureVote — Read where you are

This update replaces the separate reading transcript with highlighting on the original page labels and text. It covers login, registration, dashboard, candidate list/profile/comparison, vote review/receipt, results and face-enrollment screens. The landing/help and admin screens are not included in the step controls. The global duplicate transcript is removed. Admin authentication, voter authorization and face-matching decisions are unchanged.

## Install
1. Stop Expo with Ctrl+C. Leave backend running.
2. Open Install-SecureVote-InPage-Voice.txt in Notepad, select all, copy, and paste into PowerShell. Default frontend root: C:\dev\voting-app.
3. The installer accepts the reviewed October 4 files and, for review/results, the previous accessibility patch. It validates hashes and JavaScript syntax and makes a source backup before copying files. It stops on unknown modifications rather than overwriting them.
4. Restart:

```powershell
cd C:\dev\voting-app
npx expo start --web --clear
```

5. Reload SecureVote in the phone browser using the same working address you used before. Do not switch your phone to localhost:8081; that points to the phone itself. The existing network/backend configuration is retained.

## How to try it
- Open voter login. Choose the language that already speaks on your phone.
- Tap **Listen on this page**. The current original label or section becomes pale yellow. A word becomes stronger yellow and underlined when the device supplies word-boundary timing.
- Tap **Next** to hear the next visible text section; **Previous** to go back; **Repeat** to hear the current section again. Next controls the reading position only; it does not navigate, click, select, or submit anything.
- With guidance started, tap the email or password input. When its accessible label matches the visible label, that label is highlighted/read. Password and OTP input values are never passed to speech.
- The page scrolls to the current label or section in web browsers without moving keyboard focus. No smooth motion is forced.
- Tap **Stop** to end guidance. Changing language, leaving a page, or removing/changing the active text clears stale speech.
- Test the candidate list and profile with changing candidate names. Reading candidate details is explicit; use headphones if others could hear private selections.
- Verify that ordinary buttons and form inputs still work. For voice/UI testing, stop before the final cast-vote action; do not cast an important ballot merely to test the interface.

The mode is deliberately one section at a time. It does not automatically advance or act on a user's behalf. Existing translated page text is reused; candidate/election values come from the page. This patch does not invent explanations or translate missing content. Some existing security messages remain English. A fixed explanatory tutorial, accessible identity-recovery path and a full screen-reader audit are still separate work.

## Timing, voice and platform limits
All seven language controls are present. Actual audio uses your existing device voices: this patch does not replace voices that already work on the phone or install missing voices on the laptop. Individual-word highlighting requires real word-boundary events from that particular voice/browser. If these events are missing, the current whole label/section stays highlighted. No fake timed word animation is used.

This release targets Expo web, including the phone browser. Native Expo scrolling/visibility ordering has not been completed or verified. Web visibility/order are determined from the registered rendered text elements. Technical selectable receipt fields, masked strings and long hexadecimal hashes are skipped; form input values are never read. Official names/descriptions and visible profile details can be read when guidance reaches them.

Four automated tests passed using simulated React Native/web elements: actual text word highlight and Next/field focus; masked/hash exclusion; parsing plus structural equality of critical auth/vote routines; language change clearing. These are not tests on your phone, do not establish screen-reader conformance, and do not test every route visually. Windows PowerShell installation has not been executed here.

## Recovery
Backups are created in C:\dev\voting-app\SecureVote-InPage-Backups. The backup includes Restore-InPage-Voice.ps1; stop Expo before running it. It restores only patched source files and refuses unknown subsequent edits. It never modifies the database, admin MFA keys, or votes. Pass -Root if your frontend path is different.
