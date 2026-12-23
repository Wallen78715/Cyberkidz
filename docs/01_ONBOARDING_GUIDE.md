---
label: Student research and engineering package
title: "Onboarding guide"
subtitle: "Who this package is for, what it contains, the rules that apply, and how to start · 24 November 2026"
docstatus: "Everything in it is synthetic or built for demonstration."
running: "Student package · onboarding guide"
---

# 1. Welcome

This package is for students joining the 360° OCEAN CORTEX programme to work on research and engineering tasks under
supervision. It gives you two working application previews to install on your own computer, the documents you need to
understand them, and a set of research assignments. It is a starting point, not the whole programme: several systems and
archives are not part of it (document 06 lists them).

The two applications are **CyberKidz**, a prototype designed to help children of about 6 to 11 practise staying safe online,
and **HealthKidz**, a prototype health companion for the same age group (food, movement, sleep, feelings). Both are guided
by an animated character, Captain Commander. Both are **adult-only research demonstrations**: they have never been used
with children, and they must not be.

# 2. What you receive

| Folder or file | What it is |
|---|---|
| `00`–`06`, `09`, `10` documents | The sheet to read first, this guide, architecture, installation, assignments, capability register, missing systems, source trees, demonstrations |
| `07_DEMONSTRATIONS/` | The two neutral-asset preview packages, version 1.0.0-rc3-neutral, as student copies (see the next section) |
| `08_READING/` | The safeguarding architecture investigation of 24 November 2026 |
| `tools/` | The one-command preview and the installer |
| `ALLOW_LIST.json`, `EXCLUSIONS.md`, `SANITIZATION_SCAN.json` | Exactly what was put into this package and why, what was kept out, and the scan that checked it |

**Student copies.** The previews are the sealed rc3-neutral packages with recorded redactions: the session cookie values
captured by the builder's test runs are replaced with `<redacted>`; the redaction record is in `ALLOW_LIST.json`. Later corrections are listed, with both
checksums, in `CHANGES_FOR_FINAL_RELEASE.md`, `CHANGES_FOR_RELEASE_R3.md` and `CHANGES_FOR_RELEASE_R4.md`.

**Neutral assets.** The external edition uses neutral placeholders in place of the Captain Commander artwork, clips and
theme music, pending confirmation of the rights to distribute them. Do not try to obtain or add the original material.

# 3. Ground rules

1. **No children, no real personal data.** Use only synthetic data you write yourself. Never enter real names,
   addresses, school names, health information or messages from real people, including your own.
2. **Local only.** Run the previews on your own computer, on test addresses. Do not host them on the internet, do not
   share links or screenshots outside your supervised group, and do not connect them to an AI service.
3. **No redistribution.** This package and its contents are for your work in the programme. Ask before you copy any part
   of it anywhere else, including public code repositories.
4. **Security findings stay private.** If you find a vulnerability, write it up (section 5) and give it to your
   supervisor and the Founder only. Do not test anything you have not installed yourself.
5. **Honest claims.** The previews' safety rules recognise listed wordings, not meaning. Never describe them, or your
   results, as making children safe. Test results on synthetic messages are not evidence of real-world safety.
6. **Ask when unsure.** If a task seems to need something outside these rules (real users, a live model, hosting,
   spending money), stop and ask. These require the Founder's authorisation.

# 4. Your first week

| Day | Do this | You are done when |
|---|---|---|
| 1 | Read this guide, document 05 (capabilities) and document 06 (what is missing) | You can say what the previews do and do not do |
| 2 | Read document 02 (architecture); skim the two release reports in `07_DEMONSTRATIONS/*/docs/rc3/` | You can draw the request path from browser to trust server |
| 3 | Install one preview with document 03 | Its start page opens on your computer over HTTPS |
| 4 | Run its acceptance test | You have a results file with no failures, or a written note of each failure |
| 5 | Choose a research assignment from document 04 with your supervisor | You have a one-page plan |

# 5. How to report a finding

One finding per note, in this shape: **title** (one line); **where** (file and line, or route); **what happens** (exact
steps, with your synthetic input); **what should happen**; **evidence** (output, screenshot without personal data);
**severity** as you judge it (high, medium, low) and why; **suggested fix** if you have one. Keep a copy. Findings already
known are listed in the release reports and in document 05; say if yours is new.

# 6. Words used in the documents

| Word | Meaning here |
|---|-----------|
| Preview | A self-contained package that runs one application behind its own access gateway |
| Gateway | The small web server that admits invited browsers and forwards only the routes the page needs |
| Floor | HealthKidz's fixed safety rules, checked before anything else |
| Held-out set | Test messages written and sealed before the rules they test, used once per candidate |
| Parent rule | The rule that keeps some safety events out of the family account because the person causing harm may share it |
| S5, S5N | The build names: S5 is the corrected build of 24 November; S5N is S5 with neutral placeholders |
| The Founder | The founder and director of the 360° OCEAN CORTEX programme, who authorises every use beyond these rules. Reach the Founder through your supervisor |
