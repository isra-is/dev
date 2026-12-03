SecureVote Accessibility Start: login and registration

INSTALL
Stop Expo only. Open Install-SecureVote-Accessibility-Start.txt, copy all text and paste into PowerShell. The installer checks your existing source hashes and requires the earlier Voice Repair. It creates a timestamped backup with Restore-Voice.ps1 and refuses unexpected source changes.
Restart: cd C:\dev\voting-app
npx expo start --web --clear --port 8081

CHANGES
Two screens updated; two shared guidance files added. Fixed help in English, Kannada, Hindi, Urdu, Malayalam, Tamil and Telugu for login, OTP, recovery overview, registration, review and result. Explicit Listen, Repeat and Stop. Step changes and leaving a page clear old app narration. Keyboard focus moves to help on step changes and to main form errors. Visible keyboard outlines in entry screens. Text scales with existing settings; Urdu guidance uses RTL. Registration password reveal controls enlarged. Existing autofill and paste support retained. No backend, API configuration, authentication checks or ballot changes.

AUDIO LIMIT
These translated guides are TEXT, available to screen readers. App speech still needs a matching installed browser voice. Your Kannada welcome MP3 is retained but it is not reused for unrelated instructions. This package adds no new recorded audio. Seven-language audio generation remains pending. No word highlighting yet.

CHECK ON YOUR DEVICE
1. Open login; press Tab repeatedly. Controls should have a visible outline.
2. Press Listen to instructions in English. Stop and Repeat should work without enabling global guidance.
3. Complete login normally. The OTP step must have code instructions, not password instructions.
4. Open registration. Listen must describe registration, not the previous login page.
5. Review registration. Repeat must describe reviewing and editing. It must not speak entered password or OTP values.
6. Switch language. Help text should change; Urdu help should run right to left. Missing browser voices should show the existing explanatory error.
7. With NVDA or TalkBack enabled, keep app speech stopped to avoid overlapping voices. Check reading order, fields, errors and transitions.

VERIFICATION AND LIMITS
Four JavaScript files parse; component tests passed for explicit narration, current-stage repeat, focus, error focus, seven languages, Urdu direction and cleanup. Tests use simulated platform/audio, not a real Windows browser or screen reader. Translation and pronunciation need fluent-speaker review. Candidate, dashboard, modal, camera and ballot accessibility are not completed by this entry-screen package. Password recovery receives overview guidance only; its internal substep narration is future work. This is not a WCAG conformance claim.
