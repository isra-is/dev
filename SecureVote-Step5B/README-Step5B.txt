SECUREVOTE STEP 5B - CONTINUOUS LOCAL IDENTITY ASSURANCE

1. Stop the Expo development server. The backend may remain stopped or running;
   this installer does not change backend or blockchain source.

2. Extract this complete package. Keep the installer and payload folder together.

3. Run in PowerShell:

   powershell -ExecutionPolicy Bypass `
     -File ".\Install-SecureVote-Continuous-Voting-Step5B.ps1"

4. After PASS, restart the backend if needed:

   cd C:\dev\backend
   npm start

5. In another terminal, restart Expo:

   cd C:\dev\voting-app
   npx expo start --web -c

6. Test with an eligible voter who already has an approved identity reference and
   encrypted face enrolment:

   - Open an active election.
   - Select Start secure voting and allow camera access.
   - Keep one face visible and blink once.
   - Wait for Secure session active.
   - Browse candidates and open a profile; the camera dock must remain active.
   - Cover the camera or leave the frame; candidate controls must pause.
   - Return to view and continue.
   - Select a candidate and open Review.
   - Confirm the selection.
   - Select Final check & cast vote securely.
   - The final registered-face match and one-time authorization occur automatically.
   - After a successful vote, the camera must stop and the receipt must appear.

PRIVACY BOUNDARY

- Video frames are processed in the browser and are not recorded or uploaded.
- The microphone is not requested.
- Only initial and final mathematical face descriptors are sent to existing protected
  face endpoints.
- Candidate names, candidate IDs, party data and ballot choices are never included in
  face-verification requests.
- The anonymous vote endpoint still receives the selected candidate only when casting.

CURRENT LIMIT

Step 5B continuous monitoring is implemented for the SecureVote web build. Native phone
camera monitoring requires a separate on-device inference implementation and is not
claimed by this package.
