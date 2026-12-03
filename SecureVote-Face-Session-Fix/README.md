# SecureVote camera session fix — 5 October 2026

This patch fixes automatic resumption after multiple faces or a missing verified face. The old session retained identityVerified when paused, then resumed when it detected any one face. The new session invalidates its approval immediately and requires a fresh identity check. A face count by itself cannot approve identity.

## Install

Stop Expo with Ctrl+C. The backend can remain running. Extract this ZIP to C:\dev\SecureVote-Face-Session-Fix, then run in PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\dev\SecureVote-Face-Session-Fix\Install-Face-Session-Fix.ps1"
```

After the green Installed message:

```powershell
cd C:\dev\voting-app
npx expo start --web --clear
```

If the installer prints STOPPED, send that message. It checks reviewed source hashes before changing anything and saves backups. It supports the reviewed October 4 source and the subsequent accessibility, in-page voice and October 5 guided voice screen variants. It keeps the existing voice interface. Install this camera fix after any earlier voice update.

## What changed

- Detection of two or more faces locks the camera session immediately, including during verification.
- Losing the verified face, backgrounding the app, a muted/ended camera track, frozen video or failed identity monitoring removes the old approval.
- Seeing one face again cannot unlock the session. Press Restart identity check in the camera panel and let only the registered voter complete the blink and server comparison.
- Late capture/network results from an interrupted or replaced session cannot restore approval or provide a usable voting permission to the app.
- The local identity comparison runs every three seconds when available, instead of nine. Its reference remains the original server-verified face. The session locks if successful identity monitoring is more than seven seconds old; this can require restarting on a slow device.
- Final authorization uses fresh samples and the existing server comparison. The review screen rechecks that its permission belongs to the uninterrupted session immediately before posting the vote, after its final credential lookup.
- Restart, cancel and vote completion clear local descriptors. No face-match thresholds were lowered, and no candidate choices are sent to face endpoints.

## Repeat the sister test on a demo account

1. Start voting alone as the registered voter. Wait for identity approval.
2. Have a second person enter the camera view. As soon as two faces are detected, the app must pause candidate access and disable vote submission.
3. Let the second person remain alone. The app must stay locked; it must not automatically display Secure session active.
4. Have only the registered voter return, then press Restart identity check. A fresh successful check is required.
5. Separately check that restarting with the other person produces a mismatch. If the real face model accepts them, stop the demo and report that result: it is a separate false-match problem, not proof that continuous identity monitoring works.
6. Test camera interruption/backgrounding. Returning must require a restart. Do not cast an actual ballot for this test.

## Verification and limits

Thirteen automated checks cover two-to-one face transitions, no-face recovery, stale frames/identity, backgrounding, camera mute, delayed initial/final responses, restarts, interrupted captures, single-use permission and the vote-post guard. These use simulated camera/face outputs and server replies; they do not measure real biometric false acceptance or false rejection. Updated JavaScript and all supported installation variants are parsed before packaging.

This remains an academic web prototype. Face detection says how many faces were found; identity matching asks whether a sample resembles the enrolled voter. Neither guarantees detection of all real-world handoffs. Continuous recognition is sampled, not instantaneous. Camera failure is handled by stopping the session, not approving the visible person.

The backend still independently requires its account/election-bound one-time voting permission. This patch does not add server-attested camera liveness, change the backend protocol, revoke a permission already issued at the server, or undo a vote already submitted. A modified hostile browser is outside the assurances of this client-side session guard.

Yesterday's mismatch could involve capture conditions or model limitations; the report alone does not establish tiredness as the cause. This patch addresses the session-resume defect, not recognition accuracy. No backend, admin, database or blockchain files are modified.

## Restore

The installer prints a backup path under C:\dev\voting-app\SecureVote-Face-Session-Backups. Stop Expo and run Restore-Face-Session-Fix.ps1 from that specific backup directory. It refuses to overwrite files changed since this installation. Restart Expo with --clear.
