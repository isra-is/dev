SecureVote Compact Voice and Read-Along

Requires the earlier Voice Repair, Kannada Sample and Accessibility Start updates.
Stop Expo. Paste all of Install-SecureVote-Read-Along.txt into PowerShell. Restart Expo with npx expo start --web --clear --port 8081 from C:\dev\voting-app.

Changes
Login and registration: large persistent help panel replaced by compact Listen / Repeat / Stop / Show text controls. Help and keyboard instructions remain available through Show text. The spoken transcript appears when active. Real speech word-boundary events drive bold yellow highlighting; section fallback uses pale blue. Navigation, Stop, completion and errors clear active highlighting. Shared speech state also enables a read-along transcript in the existing footer for other page read buttons. It follows the spoken transcript, not arbitrary labels or input values elsewhere on the page.

Limits
Word events depend on device and voice. With no word events, the spoken section is highlighted and labelled as such. No moving-word timing is fabricated. Your Kannada welcome MP3 is preserved; it has no timing metadata and therefore no word highlighting. Seven-language text controls remain supported; this update does not add any new speech voices or recordings. No new external service or API is used. Full browser, screen-reader and language-quality testing remains necessary.

Validation
All 4 files parsed with no unbound identifiers. Engine tests passed for actual boundary events, repeated words, offsets between chunks, stale/malformed events, Stop cleanup, Unicode words, recorded playback, speed, Repeat and blocked playback. Component tests passed for collapsed initial UI, Show text, focus, seven languages and Urdu direction. Tests use simulated speech/platform callbacks, not physical-device audio.

Install safety
Checks source hashes, backs up changed files, provides Restore-Voice.ps1 and rolls back copy failures. Refuses unknown source versions. Existing audio and form screens are not replaced.

Try it
1. English Login: initial help paragraph should be hidden.
2. Listen: transcript appears; watch yellow highlight if your voice emits word timing.
3. Stop: highlight/transcript clears unless Show text is selected.
4. Show text: reveals instructions without starting speech.
5. Repeat and step change: correct current instructions, no leftover word highlight.
6. Dashboard Read this page: read-along transcript appears in the voice footer.
