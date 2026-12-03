# Security checks from the supplied screenshots

Every row begins NOT TESTED. These images are a checklist, not a completed audit.
Use PASS / FAIL / NOT APPLICABLE with a reason, date and evidence after reviewing
the current code and testing a disposable local demo environment.

| # | Check | Current review status |
| --- | --- | --- |
| 1 | Exposed database credentials | NOT TESTED |
| 2 | Public .env files | NOT TESTED |
| 3 | Hardcoded secrets | NOT TESTED |
| 4 | Weak authentication | NOT TESTED |
| 5 | Missing authorization checks | NOT TESTED |
| 6 | Cross-user access | NOT TESTED |
| 7 | Open database permissions | NOT TESTED |
| 8 | Cloud-service misconfiguration | NOT TESTED |
| 9 | Unprotected admin routes | NOT TESTED |
| 10 | Exposed production debug tools | NOT TESTED |
| 11 | Logs leaking secrets | NOT TESTED |
| 12 | Verbose production errors | NOT TESTED |
| 13 | Secrets in Git/history | NOT TESTED; separate local history review needed |
| 14 | Secrets in client JavaScript | NOT TESTED |
| 15 | Client-only security enforcement | NOT TESTED |
| 16 | Input validation | NOT TESTED |
| 17 | SQL injection | NOT TESTED |
| 18 | NoSQL injection | Confirm applicability; retained backend uses SQLite |
| 19 | Cross-site scripting (XSS) | NOT TESTED |
| 20 | Cross-site request forgery (CSRF) | NOT TESTED; assess actual credential transport |
| 21 | Insecure file uploads | NOT TESTED |
| 22 | Path traversal | NOT TESTED |
| 23 | Server-side request forgery (SSRF) | NOT TESTED |
| 24 | Broken password reset | NOT TESTED |
| 25 | Weak session management | NOT TESTED |
| 26 | JWT secrets and token validation | NOT TESTED |
| 27 | Permissive CORS | NOT TESTED |
| 28 | Rate limits | NOT TESTED |
| 29 | Exposed environments | NOT TESTED |
| 30 | Default credentials | NOT TESTED |
| 31 | Unsigned webhooks | Confirm whether webhooks exist |
| 32 | Frontend-only payment checks | Confirm applicability; no payment flow known |
| 33 | IDOR / broken object-level authorization | NOT TESTED |
| 34 | APIs consuming user input | NOT TESTED |
| 35 | Exposed logs | NOT TESTED |
| 36 | Exposed source maps | NOT TESTED; assess content and actual exposure |

Source maps being accessible is not automatically an exploitable vulnerability.
Similarly, CORS is not authentication. Determine the actual impact and validate
each finding. Use OWASP ASVS and relevant cheat sheets to structure the review.

Additional SecureVote checks:
- State/constituency restrictions enforced by backend registry and election scope.
- Duplicate-vote protection, including concurrent requests and retries.
- Voter identity separated from candidate choice in records, logs and receipts.
- OTP expiry/replay/brute-force handling; admin TOTP replay and recovery limits.
- Session expiry, logout/revocation and admin role boundaries.
- Camera identity switch, multiple faces, failure/retry behavior and liveness limits.
- Candidate evidence, publication state, change history and upload sanitization.
- Blockchain anchoring authority, modified proof rejection, local restart behavior.
- Backup/restore, poll opening/closing, incomplete transactions and honest errors.
- Accessibility must not skip authentication or announce/log private vote choices.

Evidence row template:
Check | Source/API | Expected behavior | Actual result | Status | Evidence | Fix | Retest
