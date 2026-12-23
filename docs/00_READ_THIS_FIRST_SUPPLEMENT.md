---
label: Student research and engineering package
title: "Read this first: what was tested, and notes on this edition"
subtitle: "On which systems the previews have and have not been tested, and what to know before you install · 26 November 2026"
docstatus: "Local use only: never expose a preview to the internet."
running: "Student package · read this first"
---

Both applications are adult-only research demonstrations with synthetic data. They are not to be used by or with
children. No AI model is connected. `00_READ_THIS_FIRST_SUPPLEMENT.pdf` and `00_READ_THIS_FIRST_SUPPLEMENT.md` are the
same text.

# 1. Before you install

- **Python packages** (document 03, section 4.1). You do not run `pip install` yourself. If your Python does not already
  have the gateway's packages, the setup script (level 3) or the launcher (level 2) makes a private Python environment
  for the preview and installs them there. Nothing is installed into the system Python. This is what makes the previews
  work with Ubuntu 24.04's own Python 3.12, which refuses a system-wide `pip install`.
- **A web proxy** (document 03, section 4.3). The browser command carries `--no-proxy-server`.
- **Root.** Levels 2 and 3 need root through `sudo`, because the installer creates service accounts. Use a machine that
  holds no personal data.

# 2. What has been tested, and what has not

| Level | By the builder (document 03) | For this edition, on the files as delivered |
|----|--------|------------------|
| 1. Double-click | Chrome 153 on Linux; computer and phone-sized windows; offline | Chrome for Testing 158 and Playwright's Chromium on Ubuntu 24.04, headless: both start pages and both applications open at computer and phone size; demonstration D1 of document 10 completes; the corrections of this edition were checked in the browser (HealthKidz: 25 checks at two window sizes; CyberKidz: the Captain screen at six window widths from 320 to 1280 pixels) |
| 2. One command | Ubuntu 24.04; Chrome run headless | Ubuntu 24.04 in a cloud container, as root; Chrome for Testing 158, headless. With Python 3.13 that already had the packages: start, 127.0.0.1 only, personal link, Ctrl+C, start again and the stop script, for each application. With Ubuntu's own Python 3.12, where the launcher made its own environment: the same, and `--fresh` |
| 3. Manual | Ubuntu 24.04; Chrome | The same machine, Node.js 22, with Python 3.13 and with Ubuntu's own Python 3.12 (private environment made by the setup script): install, acceptance test and clean-up. With both: CyberKidz 57 pass; HealthKidz main phase 66 pass and 1 recorded |

**Not independently tested**, by the builder or for this edition:

- Windows 11 with any browser, and the two Windows starters, `Open-Previews-Windows.cmd` and
  `Start full preview (Windows 11, WSL2).cmd` (read through only);
- Windows Subsystem for Linux (WSL2);
- macOS with any browser, and `Open-Previews-macOS.command` (syntax checked only);
- Linux systems other than Ubuntu 24.04; Python other than 3.12 and 3.13; Node.js other than 22;
- Firefox, Safari and Edge, on any system;
- real phones and tablets: a phone-sized window in a desktop browser is not a phone;
- screen readers: the names added to four buttons of HealthKidz were checked in the page, not with a screen reader;
- a computer with a display: every browser test for this edition ran headless, and as root;
- level 2 as an ordinary user with `sudo` (the builder tested that; this edition's runs were made as root);
- a computer without internet access at the moment the private Python environment has to be made: that step needs
  the internet once, and the `python3-venv` package.

Every test named here was run by AI sessions of one model family, on the builder's machine and on one further machine.
None is an independent validation. If you use an untested system, record what happens: that is useful evidence, not a
failure on your part.

# 3. Notes on this edition

- **What was corrected in the applications.** HealthKidz: the chip on the first screen names the preview; the page
  without AI no longer promises meal scanning in its welcome; a Swedish word in the English interface is translated;
  four buttons have names for assistive technology; and Design My Plate says when the plate is full. CyberKidz: at phone
  width the STOP button is no longer cut off, and the mode chip no longer lies on the Captain's name plate. The safety
  rules, the Captain's lines and the tests' checks are unchanged. `CHANGES_FOR_RELEASE_R4.md` lists every file.
- **How HealthKidz was built.** Each HealthKidz page embeds, unchanged, what the TypeScript compiler makes of the
  source file beside it (`app/healthkidz/source/`). For this edition the sources were corrected and the pages built
  from them; document 09 says how to check that yourself.
- **The studio's name.** This edition does not name the studio that made the original character media. In the builder's
  records the name reads `<studio name>`; the two acceptance tests hold the original credit line in encoded form, so
  that they can still check that the neutral builds do not carry it.
- **Windows: long paths.** By calculation, not by test: extracted with "Extract All" into a Downloads folder, no file of
  this package exceeds Windows' limit of 259 characters for a path, for a user name of up to 30 characters and the zip
  file's name as delivered. If the zip file has been given a much longer name, extract it to a short folder such as
  `C:\OCX`.
- **The double-click archive.** `OCX_X231_08_PROPOSED_EXTERNAL_APPLICATION_DEMONSTRATIONS.zip`, in `07_DEMONSTRATIONS`,
  holds the same twelve files as the folder `00_DOUBLE_CLICK_PREVIEW`. It keeps the name under which every earlier
  record lists it; it is not a proposal any more but part of this edition. Its checksum is in the `.sha256` file
  beside it.
- **Placeholders.** The character's artwork, clips and theme are replaced by neutral placeholders, because the rights to
  the original media are not on file. Where a title announced a trailer or a theme, it says that a placeholder plays.
- **HealthKidz and the internet.** Opened by double-click on a computer that is online, HealthKidz asks Google for its
  web font; that is the only request either application makes. Offline, and behind the gateway of levels 2 and 3, it
  uses a system font.
- **Spelling.** The applications use American spelling on screen; these documents use British spelling.
- **Checksums and records.** The package's checksum list is `SHA256SUMS.txt`, in the top folder. `RELEASE_MANIFEST.json`
  inside each preview folder describes the sealed preview; the `STUDENT_COPY_…` records beside it list every file that
  differs from it, with both checksums.
