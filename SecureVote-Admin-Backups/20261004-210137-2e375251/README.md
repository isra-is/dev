# SecureVote administrator security update — 4 October 2026

This patch is for the uploaded October 4 source, with backend at C:\dev\backend and frontend at C:\dev\voting-app. It changes six source files. It does not add blockchain, candidate, voice, voter OTP delivery or face-verification features.

## Install
1. Stop backend and Expo with Ctrl+C in their terminals. Keep your existing project backup.
2. Download the installer TXT. Open it in a text editor, select all, copy, and paste into PowerShell. It is a self-contained script; do not paste the Markdown README. Default project parent is C:\dev. Change `$Root` at the top only if necessary.
3. The installer verifies source hashes, checks installed dependencies, parses the patch and runs an in-memory test using your installed better-sqlite3. It then creates a private local database/source backup under C:\dev\SecureVote-Admin-Backups and installs the files. No package upgrades are required. If any guard fails, stop and share the error text, not your secrets or database.
4. In PowerShell run:

```powershell
cd C:\dev\backend
node .\admin_security_setup.js
```

Enter an existing active administrator email. In your phone's authenticator app, choose manual setup: account name SecureVote admin, the private key printed in your terminal, time based, 6 digits, 30 seconds, SHA-1 (these are usually the defaults). Keep the key private. Complete first login within 30 minutes.
5. Start backend with your usual command (`npm start` if that is your existing start command). In another terminal:

```powershell
cd C:\dev\voting-app
npx expo start --web --clear
```

6. Sign in as admin with password, then the six-digit authenticator code. Save all eight recovery codes privately and tick the acknowledgement before continuing. Configure each administrator/auditor separately. Existing administrator tokens are rejected.

## Verify on your computer
- Password alone must not open the dashboard; a wrong authenticator code must not grant access.
- A correct fresh code opens the dashboard. Reusing a code from the same time interval is rejected; wait for the next code.
- Sign out, and verify the old session cannot use admin APIs. Try sign-out-all with two independently signed-in browsers.
- Auditor accounts must remain unable to perform election-admin mutations.
- Exercise voter login and normal pages as a regression check; use a test election for any vote test.

## Recovery and backups
The MFA encryption key normally lives at `%LOCALAPPDATA%\SecureVote\Security\admin-mfa.key` on Windows, outside the project. Run setup and backend as the same Windows user, or deliberately configure ADMIN_MFA_KEY_PATH consistently. Back up this key securely together with the database. Never upload keys, recovery codes, authenticator setup output, .env files or database backups into chat/source control.

An unused recovery code can replace the authenticator code after the password; it revokes that account's older sessions. If all codes are lost or enrollment expired, stop backend and run `node .\admin_security_setup.js --reset`, enter the existing email and explicitly confirm RESET. This requires trusted local machine access; it revokes sessions and replaces the authenticator enrollment. If the encryption key file is missing but MFA records exist, the script refuses to invent a replacement: restore the correct key backup first.

Each installation backup contains Restore-Admin-Security.ps1 for source-only rollback. Stop the app before using it. Rollback removes the new MFA enforcement, so keep it offline until repaired. The rollback intentionally leaves the current database and MFA key untouched. Do not restore an old database over new votes. A failed source copy attempts immediate source rollback; inspect any reported rollback error before restarting.

## What changes
- Password followed by time-based authenticator verification; no admin access JWT after password alone.
- Encrypted authenticator secrets, hashed single-use recovery codes, five-minute challenges, replay prevention and failed-attempt limits.
- Server-checked sessions, fixed 15-minute absolute lifetime and 10-minute inactivity lifetime. The previous ADMIN_JWT_EXPIRES_IN override no longer controls admin sessions. Activity is authenticated server requests, not mouse movement.
- Logout/current and logout-all revocation. Password/role changes, deactivation and MFA reset invalidate sessions.
- Local enrollment/reset and API security events join the existing administrator audit chain.
- Additive administrator security tables are created at setup/backend startup; no ballot schema changes in this patch.

## Verification and limits
13 automated checks passed in the development environment: 11 backend/security/parser checks and 2 simulated React login-flow checks. They cover RFC 6238 vectors, replay/lockouts/recovery, session invalidation, HTTP authorization, audit continuity, and recovery-code acknowledgement. Backend tests used Node SQLite through a better-sqlite3-compatible adapter; UI tests used mocked React Native/navigation/network. The installer additionally runs an in-memory check against your actual better-sqlite3 installation.

PowerShell installation, actual authenticator pairing, full Expo build and physical-device behavior have NOT been executed here. This is an academic-project security improvement, not a production voting-security certification. TOTP is not phishing resistant. Admin token storage remains AsyncStorage and therefore still needs browser/XSS hardening. Someone controlling the backend machine can alter code, keys and database; local hash chaining is not independent audit proof. Voter OTP delivery, face trust, ballot secrecy and independent blockchain verification remain separate work.

Source references for the mechanisms: https://www.rfc-editor.org/rfc/rfc6238 ; https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html ; https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
