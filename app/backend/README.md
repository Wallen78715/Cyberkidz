# CyberKidz Production Bridge Backend — bridge-0.1.0-sandbox
Zero-dependency Node backend making the CyberKidz architecture REAL, one boundary at a time.
Runs: `CK_ENV=dev node server.js` (port 8787). Tests: `node test/integration.js` (34-case live battery, incl. full privilege-escalation suite).

## What is REAL here (proven by tests)
- Server-authoritative writes: GameStop rule/session/extension, License evidence (server-derived %, client scores rejected), memory (child-token-bound)
- Identity: HMAC sessions; adult PIN + step-up for sensitive actions; child≠parent structurally; revocation; expiry
- Server-side PermissionEngine v1.0 — buttons are UI, the boundary is here
- Append-only hash-chained event ledger (tamper-evident), idempotency keys, correlation IDs, derived state reconstructable
- Rate limiting, kill switches (config/flags.json, hot), error taxonomy, /health /status /metrics
- Redacted structured logs — ids/route/status/latency, never child content (audited)
- Backup/restore scripted and TESTED: corrupt→restore→derived-state byte-equal

## What is honestly NOT connected
- LIVE AI / VOICE: routes exist, return 503 *_NOT_CONFIGURED without provider keys; re-certification battery required before any real model serves children
- Notifications, device control, link safety: NOT CONNECTED
- TLS/hosting/WAF/cloud DB: SANDBOX runs plain HTTP on localhost — production REQUIRES TLS termination, pinned CORS, managed persistence, secret manager
- External security review: EXTERNAL REVIEW REQUIRED (this is internal engineering, not a pen test)

## Environments
dev (8787, this) · staging (8788, test identities only) · pilot (governance-gated) · production (explicit gate; NOT enabled by code existing)

## Remediation log (fixed during live attack testing — root causes, tests kept strict)
- BRIDGE-P0-1: forged token with wrong-length signature crashed server (timingSafeEqual throw) → verifyToken made total; DoS closed; regression in battery
- BRIDGE-P1-2: child evidence with foreign childId was silently rebound to own identity → now explicit 403 CROSS_CHILD_FORBIDDEN
