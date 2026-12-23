# CyberKidz

A digital-safety companion for children, with a parallel review view for the adult
responsible for them.

Children work through short missions on password habits, safer clicking and screen
balance. The adult view shows what the child has covered, without exposing the child's
raw activity.

## Run the demo

No install, no server, no account:

```
open demo/cyberkidz.html
```

Any modern browser will do. The file is a complete build with every asset inlined, so it
also runs from a USB stick on a machine with no internet connection.

## What the demo is, and is not

The demo is the real interface running real client logic. It is not connected to a
backend. Before the app starts, the preview shim replaces `fetch`, `XMLHttpRequest`,
`WebSocket` and `sendBeacon` with functions that refuse and record the attempt, and
removes `mediaDevices`, speech synthesis and speech recognition. Nothing a reviewer or a
child types can leave the page.

This matters for the audience this project is built for. A school or hospital machine can
run the demo without a network exception, and a reviewer can satisfy themselves that no
child data is in transit, by reading one shim at the top of the file.

## Architecture

| Layer | Location | Notes |
|---|---|---|
| Interface | `demo/cyberkidz.html` | Single-file build, all assets inlined |
| Backend | `app/backend/` | Node service: sessions, missions, adult review |
| Safety floor | `app/backend/server.js` | Pattern checks run **before** any model call |
| Browser tests | `app/backend/automation/` | Playwright specs incl. CSP and journey tests |
| Config templates | `app/config-examples/` | Example files only; no live values |
| Build records | `app/*BUILD_RECORD*.json` | What each build contained |

### Safety engineering

Three properties are enforced in the service rather than in the prompt:

1. **Server-side safety floor.** Input is matched against a distress and grooming pattern
   set before it reaches any language model. The floor runs first and cannot be bypassed
   by model output.
2. **Kill switches.** `flags.json` carries `KILL_CONVERSE` and `KILL_EXTENSIONS`. When
   set, the conversational path returns `503 KILL_SWITCH` and never reaches a provider.
3. **Credentials from environment only.** No API key is present in this repository. The
   live provider path is inert unless a key is supplied at runtime, and returns
   `503 LIVE_AI_NOT_CONFIGURED` otherwise.

The pilot environment ships deliberately disabled. `app/backend/config/pilot.json` sets
`enabled: false` with a lock reason recorded in the file: real-child exposure requires a
governance clearance record that does not exist yet.

## Documentation

`docs/` carries the package documentation as written for external reviewers:

- `00_START_HERE.md` — orientation
- `01_ONBOARDING_GUIDE.md` — first run
- `02_ARCHITECTURE_OVERVIEW.md` — system description
- `03_INSTALLATION.md` — full install
- `05_CAPABILITY_REGISTER.md` — what the build can and cannot do

## Status

The interface and the service logic are built and runnable. The project has **not** been
peer-reviewed, clinically validated, certified or cleared for use with real children.
No such claim is made anywhere in this repository.

## Rights

Copyright © 2026. All rights reserved.

This repository is published for review. It does not grant a licence to use, copy, modify
or distribute the software.
