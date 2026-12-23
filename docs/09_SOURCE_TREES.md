---
label: Student research and engineering package
title: "Source trees"
subtitle: "Where each piece of source in this package is, what it is, how it starts and how it is tested · 25 November 2026"
docstatus: "Every tree listed here is already inside this package; nothing was fetched from elsewhere."
running: "Student package · source trees"
---

# 1. What is here

These are the authorised technical source trees recovered from the programme's files for this package. All of them sit
inside the two student copies of the sealed 1.0.0-rc3-neutral packages (`07_DEMONSTRATIONS`), or in `tools`. Paths below
are relative to `07_DEMONSTRATIONS/CYBERKIDZ_STANDALONE_PREVIEW_1.0.0-rc3-neutral` (CK) or
`07_DEMONSTRATIONS/HEALTHKIDZ_STANDALONE_PREVIEW_1.0.0-rc3-neutral` (HK).

| Tree | Where | Language | Starts with | Its own tests |
|---|---|---|---|---|
| CyberKidz client (build S5N) | CK `app/cyberkidz/cyberkidz-v24-slc-s5n.html` (local demonstration mode) and `….hosted.html` (served through the gateway) | HTML, CSS, JavaScript in one file | Open the file in a browser | `tests/accept_cyberkidz.py` (through the gateway); `tools/dev_check_ck.js` |
| CyberKidz backend (original, frozen) | CK `app/cyberkidz/backend/` | Node.js, no dependencies | `CK_ENV=staging node server.js` (port 8788), as the gateway's supervisor does | The acceptance test (document 03, section 4.4), which exercises it through the gateway. `backend/test/` holds the developers' own batteries. `run_final_gate.sh`, their release gate, cannot be run from this package: it needs their version-control work tree and a `logs/` folder, and neither is included |
| HealthKidz application (build S5N) | HK `app/healthkidz/source/*.jsx` (source) and `app/healthkidz/*.html` (built pages; use the `-noai` page) | React (JSX) | Open the built page in a browser | `tests/accept_healthkidz.py` |
| HealthKidz trust server (S5) | HK `app/healthkidz/trust-server/server.py`, with the diff of each build step (`CHANGES_FROM_S2.diff` to `CHANGES_FROM_S4.diff`) | Python, standard library only | `python3 -I server.py <database> <port>` (the supervisor passes both) | `tools/run_hk_batteries.py`, `tools/check_trust_s5_delta.py` |
| Shared safety rules (S5) | CK and HK `tools/s5_rules.py` | Python, generating JavaScript | Imported by the build tools | `check_ck()` inside it; the trust-server delta checks |
| Access gateway and supervisor | CK or HK `gateway/` (`preview_core.py`, `preview_services.py`, `preview_admin.py`, one adapter per application) | Python (starlette, uvicorn, jinja2) | `preview_services.py --config …` as root | Acceptance groups S (security) and F (failure isolation); `tests/check_independence.py` |
| Gateway pages | CK or HK `site/` | Jinja templates, CSS | Served by the gateway | Acceptance group C |
| Acceptance tests | CK or HK `tests/` | Python, Playwright | `accept_*.py --env testenv.json` | They are the tests |
| Build tools (recorded replacements) | CK or HK `tools/make_*.py`, `tools/neutral/`, `tools/assemble_*.py` | Python | Not runnable here: they read the builder's inputs, which are not in this package. Read them to see exactly how each build was made | — |
| Uncertainty scorer (experimental) | HK `tools/uncertainty_scorer/` | Python, scikit-learn | `train_scorer.py` (its training data is not included) | Assignment A4 |
| Held-out evaluation helpers | `tools/heldout/`, HK `tools/heldout/` | Python | The CyberKidz and HealthKidz evaluators, with your own set | Assignment A1 |
| Local installation and launcher | `tools/student_setup_local.sh`, `tools/full_local_preview/` | POSIX shell, bash | Document 03 | Document 10 |

# 2. Integrity

Each student copy keeps the sealed package's `RELEASE_MANIFEST.json`, which lists every file with its sealed SHA-256.
Where a student copy differs from the sealed package, the `STUDENT_COPY_…` records beside the manifest list the file,
the rule and both hashes. The differences are redactions (session values from test runs, the builder's local paths, a
personal identifier, quotations of held-out test messages) and, since the final release, corrections of wording and
labels in the application pages and their sources; in this edition also two layout repairs, a notice in Design My
Plate and names for four buttons (`CHANGES_FOR_RELEASE_R4.md`). The rest of each tree is byte for byte the sealed package.

**HealthKidz: page and source.** Each built HealthKidz page embeds, unchanged, what the TypeScript compiler makes of
the source beside it. To check that, compile the source and look for the result in the page:

```
cd app/healthkidz/source
tsc --jsx react --allowJs --module commonjs --target es2020 \
    --skipLibCheck --esModuleInterop --outDir out HealthKidz-v5.6.0-s5n-noai.jsx
```

The whole of `out/HealthKidz-v5.6.0-s5n-noai.js` then occurs, once, in `healthkidz-v5.6.0-s5n-noai.html`. For this
edition that was done with TypeScript 6.0.2; the builder's record (`BUILD_RECORD_s5n-noai.json`) names 7.0.2 for the
sealed build. The rest of the page, the React runtime and the page frame, was not built again: its sources are not in
this package.

# 3. Version labels you will meet

The applications carry several numbers, and they do not all name the same thing:

| You see | Where | What it is |
|---|---|---|
| `1.0.0-rc3-neutral` | the names of the two preview folders | the version of each preview package |
| S5N | build records, document names | the build step of the client inside that package |
| `v24` and `v5.6.0` | the file names `cyberkidz-v24-…` and `healthkidz-v5.6.0-…`, `HealthKidz-v5.6.0-…jsx` | a number kept in each client's file names from one build step to the next; it does not change with the build |
| "PREVIEW 1.0.0-rc3-neutral" | a chip on HealthKidz's first screen | the name of the preview package the page belongs to. Until this edition the chip showed "v4.2 · TEFLON 8ff7fa8", two labels from comments in the interface source (a policy engine "(v4.2)" and design tokens "frozen at TEFLON 8ff7fa8") that identified no build |
| `5.2.0-rc1` | the HealthKidz trust server's `/version` answer | the trust server's own service version |

To say exactly which build you ran, quote the preview folder's name and the file's SHA-256, not a number on the screen.

# 4. What is not here

The frozen product source archives of CyberKidz and HealthKidz (their full development histories), the research
engines, and the systems listed in document 06 are not in this package. Document 06 says why, and what would change it.
