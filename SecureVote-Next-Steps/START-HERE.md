# SecureVote: first action

Presentation: Wednesday, 14 October 2026. This pack prepares the next changes;
it does not install, certify or change SecureVote.

1. Extract the ZIP to `C:\dev\SecureVote-Next-Steps`.
2. Open PowerShell and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\dev\SecureVote-Next-Steps\Export-SecureVote-Source.ps1"
```

3. The script prints the path to a new `SecureVote-Source-...zip` on your Desktop.
   Review the exported folder's EXPORT-NOTES.txt and manifest.json, then upload
   that ZIP in this conversation. Do not send the original database, .env,
   authenticator keys, recovery codes or biometric templates.

The exporter only reads selected source files in C:\dev\voting-app,
C:\dev\backend, and optionally C:\dev\securevote-blockchain. It writes new
review copies and a ZIP. It never starts the app, changes credentials, imports
voters, changes votes or modifies original code. Source credential detection is
limited and does not replace reviewing the export before sharing.

For a different parent folder, add `-DevRoot "D:\your-folder"`. If your Desktop
cannot be resolved, add `-OutputRoot "C:\dev"`.

Also tell us the phone model used for TalkBack testing and whether the admin
computer has a fingerprint reader. These help device testing; you do not need
to share passwords, codes or biometric data.

Open IMPLEMENTATION-ORDER.md for the full plan. Class data collection can use
CLASS-DEMO-ROSTER.md. These are planning documents, not working import files.
