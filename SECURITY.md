# Security

## Implemented controls
- Passwords hashed with bcrypt; OTP codes stored hashed, single-use, expire in 5 minutes.
- OTP attempt limit and resend cooldown; global rate limiting (Throttler).
- Short-lived JWT access tokens with rotating refresh tokens; refresh-token reuse detection.
- Server-side validation (whitelist + forbid unknown fields).
- Every resource query is scoped to the authenticated user.
- Secrets only via environment variables; Swagger protected by basic auth in production.

## Reporting a vulnerability
Please do not open a public issue. Email the maintainer with details and reproduction steps.
