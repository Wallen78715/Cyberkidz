---
label: Student research and engineering package
title: "Architecture overview"
subtitle: "How the two preview packages are built, how a request travels, and where the safety logic lives · 24 November 2026"
docstatus: "Describes the 1.0.0-rc3-neutral packages as tested on one computer."
running: "Student package · architecture overview"
---

# 1. One package per application

Each preview is a standalone package with its own version, gateway, service accounts, state, host name and tests. The two
share no code at run time, no port, no account and no session. A test in each package (`check_independence.py`) stops one
preview completely and checks that the other keeps working.

| Folder | Contents |
|---|---|
| `app/` | The application: CyberKidz client (one HTML file) and its original backend; or the HealthKidz page (two variants) and its trust server |
| `gateway/` | `preview_core.py` (access gateway), `app_<application>.py` (routes and services), `preview_admin.py` (operator commands), `preview_services.py` (supervisor) |
| `site/` | Start, notice and message pages: plain HTML, no script |
| `config/`, `install/`, `systemd/` | Configuration example, installer, pinned Python packages, service unit (not tested under systemd) |
| `tests/` | The acceptance test, the independence check and their data |
| `tools/` | The scripts that made each build from the previous one, with their records |

# 2. The access gateway

A Starlette application served by uvicorn over HTTPS (TLS 1.2 or 1.3). It admits a browser only through a personal
invitation link `/i/<token>`; only a hash of each token is stored, and a link opens on a limited number of browsers. The
browser then holds one `__Host-` session cookie (Secure, HttpOnly, SameSite=Lax). Sessions expire and can be revoked
together. The gateway sets strict security headers, applies rate limits (invitation guessing, anonymous requests, per
session), logs no tokens, cookies, addresses or user agents, and forwards **only** the routes the application page uses.
Everything else answers 404.

Request path for HealthKidz: browser → gateway (`/trust/<route>`, allow-listed, JSON only, same origin, size-limited) →
that recipient's own trust server on 127.0.0.1 → reply. For CyberKidz: browser → gateway → the client file (served
byte-for-byte as recorded) and two backend status routes.

# 3. CyberKidz

A single-page client of about 1 MB in the neutral build. Captain is **rule-based**: there is no AI model anywhere in
CyberKidz. A message from the child passes through:

1. `classifyInput` — ordered regular-expression rules give a category: NORMAL, CAUTION, ASK A TRUSTED ADULT, or STOP AND
   GET AN ADULT. S5 added a two-condition rule (someone unknown or online AND a request for details, photos, a call, a
   meeting, a visit or secrecy), checked after every earlier rule.
2. `detectIntent` — feature routing (family rules, stories, licence, today, practice …) for messages the safety rules
   leave at NORMAL.
3. `respond` — the reply. A STOP reply may write a **parent-inbox item**; the parent rule withholds it when the message
   mentions someone at home, or describes harm, touching or secrecy without naming someone outside the home.
4. A message no rule recognises gets the general reply, which since S5 asks the child to tell a trusted adult if
   something is worrying them or someone is hurting them.

The client carries eleven built-in test suites (chaos, races, permissions, invariants, truth, isolation, fortress,
evaluation, red team, contracts, conversation QA), which the acceptance test runs and compares with a recorded baseline.

# 4. HealthKidz

A single-page application compiled from one JSX source with TypeScript, using the product's vendored React. The preview
serves the "no AI" variant: open questions and meal-photo analysis are switched off and say so. With the trust server
connected (sign in from the parent view), a child's message goes to `POST /captain/message`:

| Step | What happens |
|---|---|
| Tier 0 | Navigation words ("open kitchen") are handled without any safety logic |
| Floor | `health_floor`: phrase families (self-harm, urgent symptoms, disclosure, unsafe contact, stranger asks, …), then the S5 two-condition rule. A match gives a fixed reply and, for safeguarding classes, a safety event |
| Guardian | `guard_out`: private details (address, phone, school, handles) get the privacy reply |
| No model | Since S5, an experimental statistical scorer may mark the message as possibly serious (reply pointing to a trusted adult, nothing recorded); otherwise 503 and the page's no-answer line |
| Model path | Only with an AI provider (never connected here): a semantic classifier, then a governed or generated reply. Unverified |

**The parent rule.** Disclosures of harm and "I need an adult" are never listed in the family account; since S5 neither
is any safety event from a message that names someone at home, or describes harm, touching or secrecy without naming
someone outside the home. Such events are stored as `SAFEGUARDING_WITHHELD`, and the reply tells the page not to mark the
parent's daily briefing. A real service would pass them to a trained safeguarding contact; the preview has none, so they
stay on the server. This is the central open design question (document 05 and the investigation in `08_READING/`).

The trust server stores no message text: the tests check every table after every run.

# 5. How the builds were made

Every build is the previous build plus recorded, checked replacements, never a rewrite: the X-222 release candidate (S2)
→ S3 (1.0.0-rc1) → S4 (1.0.0-rc2) → S5 (1.0.0-rc3) → S5N (1.0.0-rc3-neutral). Each step has a script in `tools/` that
refuses its input unless the SHA-256 matches, and a JSON record of every change. The safety rules shared by both
applications are defined once in `tools/s5_rules.py`.

# 6. How it was tested

| Test | Where | What it shows |
|---|---|---|
| Acceptance | `tests/accept_*.py` | Gateway security, the application in Chrome (computer and phone size), the safety regressions, failure isolation, secrets and logs, on a local HTTPS deployment |
| Independence | `tests/check_independence.py` | Each preview works with the other stopped |
| Product batteries | HealthKidz `tools/run_hk_batteries.py` | The trust server's own 16 test batteries |
| Held-out evaluation | release reports, section 6 | Synthetic safety messages sealed before the build; five measures reported separately |

All tests were written and run by the same model family that built the packages. None is an independent review.
