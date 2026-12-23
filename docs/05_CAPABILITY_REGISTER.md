---
label: Student research and engineering package
title: "Capability register"
subtitle: "What each part of the two previews does today, in one word, with the evidence · 25 November 2026"
docstatus: "Statuses come from the builder's local tests of the 1.0.0-rc3-neutral packages."
running: "Student package · capability register"
---

**Status words.** WORKING: tested locally by the builder. WORD RULES: works for the wordings and combinations the rules
list, not for meaning. EXPERIMENTAL: present, unproven, removable. SIMULATED: shown with invented data and labelled so in
the application. OFF: present and switched off in the preview. NOT CONNECTED, NOT VERIFIED, NOT INCLUDED, MISSING: as the
words say. NOT PERMITTED: a rule, not a technical state.

| Application | Capability | Status | Evidence or note |
|---|---|---|---|
| Both | Access gateway: invitations, sessions, expiry, revocation, rate limits, security headers, route allow-list, logs without tokens | **WORKING** | Acceptance groups S and F; tested on one computer, not on a real host |
| Both | Double-click local demonstration mode: the HTML file alone, no install, no server | **WORKING** | The builder's own automated checks on one computer, by the same model family, not independent validation: after a fresh unzip, Chrome 153 on Linux passed 113 checks, failed 0 and recorded 4 for information, at computer and phone sizes, offline; Chromium 157 passed 75 of 75 core checks (X-231); other browsers and systems not tested |
| Both | One-command full local preview (start-full-preview.sh), server-backed, 127.0.0.1 only | **WORKING** | 18 of 18 launcher checks per application on Ubuntu 24.04 as a non-root user with sudo (X-230); WSL2 and Windows 11 not tested |
| Both | Hosted deployment on a real domain with a real certificate | **MISSING** | Never done; needs the Founder's authorisation |
| Both | Independence of the two previews | **WORKING** | check_independence.py, 4 of 4 |
| Both | Captain Commander artwork, clips, theme music | **NOT INCLUDED** | Neutral placeholders, pending confirmation of the rights to distribute the artwork, clips and theme music |
| Both | Use with children | **NOT PERMITTED** | Adult-only research demonstrations |
| CyberKidz | Captain conversation | **WORD RULES** | Rule-based; no AI model anywhere in CyberKidz |
| CyberKidz | Safety classification of the child's message (STOP, ASK A TRUSTED ADULT, CAUTION) | **WORD RULES** | Held-out v2: 14 of 31 safety messages not recognised (S5); they get the general reply, which advises a trusted adult |
| CyberKidz | Stranger-contact rule (someone unknown or online AND a request) | **WORD RULES** | S5 C11; two conditions together |
| CyberKidz | Parent inbox with the conservative parent rule | **WORD RULES** | No item when someone at home is named, or harm, touching or secrecy without a named outside person |
| CyberKidz | Feature replies (family rules, stories, licence, today, practice) | **WORKING** | Known defect CK-05: a risk message containing a feature word can get a feature reply |
| CyberKidz | Practice scenarios, digital licence, GameStop balance countdown | **WORKING** | Acceptance walk C5 |
| CyberKidz | Eleven built-in test suites | **WORKING** | Counts equal the X-222 baseline (acceptance C8) |
| CyberKidz | Original backend (bridge 1.2.0-sandbox, staging) | **WORKING** | Only its two status routes are reachable through the gateway |
| CyberKidz | Link checking, safety modules, notifications, screen-usage figures | **SIMULATED** | Labelled as simulated in the application |
| CyberKidz | Live AI, voice, device controls, real usage data | **NOT CONNECTED** | Adapters defined in the client; nothing connected |
| CyberKidz | Real-time 3D Captain | **MISSING** | Awaiting an approved runtime asset; none exists in the files |
| HealthKidz | Application page (no AI variant): missions, kitchen, Lion Beat, feelings check-ins, parent view | **WORKING** | Acceptance walk C5, C8-C13 |
| HealthKidz | Trust server per recipient (accounts, children, sessions, safety events, export, deletion) | **WORKING** | Product batteries: 13 of 16 exit 0 (the 3 others explained in the release report) |
| HealthKidz | Safety floor (phrase families + two-condition stranger rule) | **WORD RULES** | Held-out v2: 14 of 31 safety messages not recognised (S5) |
| HealthKidz | Privacy guardian (address, phone, school, handles) | **WORD RULES** | Reply now also says to show a trusted grown-up |
| HealthKidz | Uncertainty scorer (no-model path) | **EXPERIMENTAL** | Character n-grams and logistic regression on 311 synthetic messages; can only add caution; nothing recorded |
| HealthKidz | Parent rule (withheld safeguarding events, daily-briefing mark) | **WORD RULES** | Events kept on the server; no safeguarding contact exists to receive them |
| HealthKidz | Semantic safety classifier (model path) | **NOT VERIFIED** | Needs an AI provider; never run against a real model in this programme |
| HealthKidz | Open questions answered by an AI model | **OFF** | The page says so; tested only with a labelled local stand-in |
| HealthKidz | Meal-photo analysis | **OFF** | Needs an AI model; the page says so |
| HealthKidz | Quick Help ('I need an adult', 'Something online upset me', …) | **WORKING** | Server replies; 'I need an adult' is never listed for the family |
| HealthKidz | Real authentication for families | **NOT CONNECTED** | Demonstration accounts only; the parent view says so |
| HealthKidz | Google Fonts | **OFF** | Blocked by default for privacy (gateway policy) |

The same table is in `capability_register.csv`. Where a status rests on a number, the number is in the release report of
that preview (`07_DEMONSTRATIONS/*/docs/rc3/`) or in the safeguarding investigation (`08_READING/`).
