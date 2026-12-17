# StudioPulse AI Security Checklist

## Prioritize before production use

- [ ] **Authorization and tenant isolation:** Confirm every API checks that the signed-in user owns the requested project, settings, YouTube connection, history, and comment-reply data. Add tests for cross-account access attempts.
- [ ] **OAuth security:** Verify YouTube OAuth uses a single-use `state` value, exact redirect URI matching, minimal scopes, and secure token storage. Test token refresh, revocation, and disconnect behavior.
- [ ] **Secrets and credentials:** Ensure JWT signing keys, Gemini keys, OAuth secrets, and YouTube tokens never enter source control, browser bundles, logs, or error responses. Rotate any credentials that may have been exposed.
- [ ] **Automatic replies:** Treat viewer comments and AI output as untrusted. Test prompt-injection attempts, duplicate processing, unsafe replies, and behavior when video visibility changes. Keep a clear disable switch and monitor API usage.
- [ ] **Privacy:** Verify private and unlisted video content is excluded before it is displayed, sent to AI, or stored. Avoid logging comment text, tokens, or other sensitive data; define retention and account-deletion behavior.

## Check before each release

- [ ] **Web protections:** Check CORS allowlists, CSRF defenses where cookie authentication is used, secure cookie flags, output encoding, and security headers such as Content Security Policy (CSP).
- [ ] **Input and upload validation:** Enforce size and type limits and validate uploaded content by its actual format. Test path traversal and unsafe URL handling.
- [ ] **API resilience:** Add per-user rate limits, request timeouts, safe error responses, and validation for all API inputs.
- [ ] **Database and infrastructure:** Use least-privilege database and cloud credentials; encrypt secrets and backups; review database access and migration permissions.
- [ ] **Dependencies and CI:** Run dependency vulnerability and secret scans, plus static analysis in CI. Keep dependencies patched and lockfiles current.
- [ ] **Security tests:** Include authentication and authorization, OAuth callback, upload validation, privacy filtering, and auto-reply safety and idempotency checks in the test suite.
- [ ] **Operations:** Review production logs and access, alert on unusual OAuth/API activity, document incident response, and periodically test restoring from backup.

> This is a forward-looking checklist, not a security audit of the current code.
