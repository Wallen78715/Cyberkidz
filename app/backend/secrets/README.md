# SECRETS — NEVER SHIPPED
This directory is intentionally EMPTY in release artifacts.
Provision per environment, never commit, never client-side:
- SESSION_HMAC_KEY  (required outside dev; weak/placeholder values refuse startup: E-SECRET-WEAK)
- LIVE_AI_KEY       (Anthropic server key; placeholder patterns refuse startup: E-AIKEY-PLACEHOLDER)
- staging-key.pem / staging-cert.pem (TLS; CK_TLS=1 without them refuses startup: E-TLS-FILES)
