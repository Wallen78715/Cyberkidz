---
label: Student research and engineering package
title: "Installation and first test"
subtitle: "Three ways to run the previews on your own computer, from a double-click to the full acceptance test · 25 November 2026"
docstatus: "Local use only: never expose a preview to the internet."
running: "Student package · installation"
---

# 1. Choose a level

| Level | Use it to | Install | Tested by the builder |
|---|---|---|---|
| 1. Double-click | See and use both applications as they are | Nothing | Chrome 153 on Linux after a fresh unzip, computer and phone screen sizes, offline: 113 checks passed, 0 failed, 4 recorded for information; Chromium 157: 75 of 75 core checks. The builder's own automated checks on one computer, by the same model family; not independent validation |
| 2. One command | Use one application behind its access gateway, with its own server-side services | One script, root through sudo | Ubuntu 24.04, as a non-root user with sudo; the browser step with Chrome run headless (the test machine has no desktop) |
| 3. Manual | Install step by step, and run the acceptance tests | As in section 4 | Ubuntu 24.04, Chrome |

What was tested for this release, and with which Python, is in `00_READ_THIS_FIRST_SUPPLEMENT`.

Not tested by the builder: Windows 11, WSL2, macOS, and browsers other than Chrome. If you use one of them, record what
happened; that is useful evidence, not a failure on your part.

# 2. Level 1: double-click

Open `07_DEMONSTRATIONS/00_DOUBLE_CLICK_PREVIEW/00_START_HERE.html` in a current browser and choose an application. Each
application is one HTML file that runs on its own in its built-in local demonstration mode: no server, no install, no
account, no internet connection. What you type stays in your browser. Close the tab to finish. CyberKidz keeps nothing;
HealthKidz keeps its demonstration data in the browser, and its *Delete all demo data* button (parent's view, under
Privacy & Data) clears the recorded activity, while the family's set-up and Captain TV's favourites and last-opened
programme stay. The folder's own `README.txt` says what was tested on which systems and what to do if something does not
open. The same twelve files are also included as one archive,
`07_DEMONSTRATIONS/OCX_X231_08_PROPOSED_EXTERNAL_APPLICATION_DEMONSTRATIONS.zip`, with its SHA-256 in the `.sha256`
file beside it. The archive is rebuilt whenever a file of the folder changes, so that the two always hold the same files.

In this mode the server-side parts (the access gateway, the CyberKidz backend, the HealthKidz trust server and its
parent views) are not running. Use level 2 or 3 for them.

# 3. Level 2: one command

On Linux, as your normal user (the script asks for your password for the steps that need root):

```
cd tools/full_local_preview
bash start-full-preview.sh cyberkidz
```

or `healthkidz`. The script:

1. checks for Python 3.11 or later with the gateway's pinned packages. If there is none, as on a new Ubuntu 24.04, it
   makes a private Python environment in `/opt/ocx-full-preview/<application>/venv`; this needs the `python3-venv`
   package and internet access once, and installs nothing into the system Python. It also checks for Node.js 18 or
   later for CyberKidz, OpenSSL, `setpriv`, `useradd` and a browser;
2. installs the preview into `/opt/ocx-full-preview/<application>` with `tools/student_setup_local.sh` (first run only);
3. starts the gateway and the application's services, listening on 127.0.0.1 only, and checks that nothing listens
   beyond it;
4. HealthKidz: creates the invented demonstration families (first run only);
5. issues a personal link for test recipient r1 (valid 12 hours, up to 3 browsers);
6. opens it in a separate browser window with its own profile, which maps the test host name to this computer and
   trusts only this preview's throw-away certificate;
7. waits. **Press Ctrl+C** to stop: it closes that browser window, withdraws the link, stops every process it started
   and checks that nothing is left listening.

From another terminal, `bash stop-full-preview.sh cyberkidz` does the same. A second start reuses the install;
`--fresh` reinstalls (the old install is moved aside, not deleted; the private Python environment is kept); `--port P` chooses another port (defaults: 9601
for CyberKidz, 9611 for HealthKidz, and the next port for the HTTP redirect); `--no-browser` prints the link and the
browser flags instead of opening a window.

**Root is unavoidable at this level.** The package's installer creates two service accounts, and its supervisor starts
as root only to run every service under its own unprivileged account. Use a machine that holds no personal data. Run
one install of each application at a time: CyberKidz's backend uses port 8788 and HealthKidz's trust servers 8481 to
8484.

**Windows 11.** `Start full preview (Windows 11, WSL2).cmd` runs the same script inside Ubuntu under WSL2. It is written
but **untested**: whether a browser window opens depends on your WSL2 set-up. If none opens, run the script with
`--no-browser` inside Ubuntu and start Chrome or Edge with the printed link and flags.

To remove everything: stop the preview, then delete `/opt/ocx-full-preview`, the folder `~/.ocx-full-preview` and the
service accounts the installer created (`ckpgw`, `ckpapp`, or `hkpgw`, `hkpapp`).

# 4. Level 3: manual install and acceptance test

## 4.1 What you need

| Item | Version used by the builder | Notes |
|---|---|---|
| A disposable Linux machine (virtual machine is best) | Ubuntu 24.04 | The installer creates service accounts, so you need root. Do not use a machine that holds personal data |
| Python | 3.11 or later (tested: 3.13, and Ubuntu 24.04's own 3.12) | The gateway needs starlette 1.7.0, uvicorn 0.54.0, jinja2 3.1.6 and their dependencies (`install/requirements.txt`). You do not install them yourself: see below |
| `python3-venv` and internet access, once | Ubuntu: `apt install python3-venv` | Only if your Python does not already have those packages |
| Node.js | 18 or later (tested 22) | CyberKidz only, for its original backend |
| OpenSSL, util-linux (`setpriv`), `useradd` | any current | For the test certificate and the service accounts |
| Chrome or Chromium, and Python Playwright | tested Chrome 153 | Only for the acceptance test (section 4.4) |

No AI service, API key, domain name or public address is needed or allowed.

**The Python packages.** The previews start Python in isolated mode (`python3 -I`), which reads only packages that are
installed for the whole interpreter, not those of one user. The setup script of section 4.2 looks after this: if
`python3 -I -c "import starlette, uvicorn, jinja2"` does not succeed with your Python, the script makes a private
environment inside the install root (`/srv/ck-demo/venv`), installs the pinned packages there and uses that Python for
the preview. Nothing is installed into the system Python, and deleting the install root removes the environment.
Do not run `pip install` with Ubuntu's own Python: it refuses with `error: externally-managed-environment`, and there
is no need to override that. If you would rather use a Python that you manage yourself, install the packages into it
with `python3 -I -m pip install -r install/requirements.txt` and name it when you run the script (`PYTHON=/path/to/python3 sh …`).

## 4.2 Install one preview

As root, with an unused install root, a work folder and two free local ports:

```
cd 07_DEMONSTRATIONS
sh ../tools/student_setup_local.sh cyberkidz \
   CYBERKIDZ_STANDALONE_PREVIEW_1.0.0-rc3-neutral /srv/ck-demo /root/ck-work 9545 9182
```

The script runs the package's own installer into `/srv/ck-demo`, makes a throw-away certificate authority and a
certificate for the test host name `cyberkidz.student.test`, writes a local configuration (127.0.0.1 only, test mode,
four invented recipients) and writes `/root/ck-work/testenv.json` for the tests. It prints the commands that start and
stop the preview, and the Python it uses: your own, or the private environment's. It also writes that Python's path to
`/root/ck-work/python.txt`, and the commands below read it from there. Start the preview with the printed `start:`
command.

For HealthKidz use `healthkidz`, its own package folder, another root and other ports:

```
sh ../tools/student_setup_local.sh healthkidz \
   HEALTHKIDZ_STANDALONE_PREVIEW_1.0.0-rc3-neutral /srv/hk-demo /root/hk-work 9645 9282
```

and after starting it create the demonstration family of each recipient:

```
PY=$(cat /root/hk-work/python.txt)
"$PY" -I /srv/hk-demo/opt/healthkidz-preview/gateway/preview_admin.py \
   --config /srv/hk-demo/etc/healthkidz-preview/preview.json provision-hk --recipient r1
```

(repeat for r2, r3, r4).

## 4.3 Open it in a browser

```
PY=$(cat /root/ck-work/python.txt)
"$PY" -I /srv/ck-demo/opt/cyberkidz-preview/gateway/preview_admin.py \
   --config /srv/ck-demo/etc/cyberkidz-preview/preview.json issue --recipient r1
SPKI=$(cat /root/ck-work/pki/spki.txt)
google-chrome --user-data-dir=/tmp/ck-profile \
   --host-resolver-rules="MAP cyberkidz.student.test:443 127.0.0.1:9545" \
   --ignore-certificate-errors-spki-list="$SPKI" --no-proxy-server "<the printed link>"
```

The link opens the preview's start page; choose *Open CyberKidz*. A link works on a limited number of browsers and ends
when revoked: `preview_admin.py … revoke --recipient r1`.

The host name `cyberkidz.student.test` exists only on your own computer. `--no-proxy-server` keeps the browser from
asking a web proxy for it; without the option, on a computer that reaches the internet through a proxy, the page
fails with `ERR_TUNNEL_CONNECTION_FAILED`. The launcher of level 2 adds the option itself.

## 4.4 Run the acceptance test

```
cd CYBERKIDZ_STANDALONE_PREVIEW_1.0.0-rc3-neutral
PY=$(cat /root/ck-work/python.txt)
"$PY" -I tests/accept_cyberkidz.py --env /root/ck-work/testenv.json \
   --evidence /root/ck-work/evidence
```

The test needs Python Playwright in the same Python: `"$PY" -I -c "import playwright"` must print nothing. If it
prints an error and `$PY` is the private environment, add Playwright to it with `"$PY" -I -m pip install playwright`
(tested with Playwright 1.65). The test drives the Chrome named in `testenv.json`; no browser has to be downloaded.

HealthKidz: `tests/accept_healthkidz.py … --phase main`, with `/root/hk-work`. The stand-in AI phase (`--phase standin`) needs a configuration
switch described in the release report; you do not need it. Each run prints one line per check and writes a results
file. Some checks (failure isolation, secrets and logs) need root. Compare your counts with the builder's from this
package (document 10): CyberKidz 57 pass; HealthKidz main phase 66 pass and 1 recorded.

## 4.5 Clean up

Stop the preview (`kill $(cat /srv/ck-demo/run/cyberkidz-preview/services.pid)`), then delete the install root (the
private Python environment, if one was made, is inside it), the work folder and the two service accounts
(`userdel ckpgw; userdel ckpapp`, or `hkpgw` and `hkpapp`). The test certificate authority is in the work folder and goes
with it: it is trusted by nothing else, but it should not outlive the test.

# 5. If something fails

| Symptom | Likely cause |
|---|---|
| Level 1: a page opens blank | Scripts are blocked in the browser, or the file was opened from inside the zip: unpack it first |
| Level 2 stops at "port … is in use" | Another program, or another install of the same application, uses that port: stop it, or use `--port` |
| Level 2 or 3 cannot create the Python environment | `python3-venv` is missing (Ubuntu: `sudo apt install python3-venv`), or there is no internet access for the one-time package download |
| `error: externally-managed-environment` | `pip install` was run with Ubuntu's own Python. It is not needed: the setup script and the launcher make a private environment themselves (section 4.1) |
| The services stop with `ModuleNotFoundError: No module named 'jinja2'` | The packages were installed for one user only, and isolated Python does not read them. Delete the install root and the work folder and run the setup script again: it makes the private environment |
| `student_setup_local.sh` stops with "`/srv/ck-demo exists: choose a new root`" | An earlier attempt left a partly installed root. Stop anything that is still running, delete that install root and its work folder (in the example, `/srv/ck-demo` and `/root/ck-work`), and run the script again |
| The start page does not load | The services are not running, or the port is in use: read `logs/services.log` in the work folder |
| The browser warns about the certificate | The browser was not started with the SPKI pin (level 2 does this for you) |
| The link fails with `ERR_TUNNEL_CONNECTION_FAILED` | The computer uses a web proxy: start the browser with `--no-proxy-server` as well (section 4.3) |
| HealthKidz start page shows no sign-in | `provision-hk` was not run for that recipient |
| CyberKidz backend checks fail | Node.js is missing or older than 18; port 8788 is in use |
| The page says "Not allowed" | The session was ended, or the link is used up or revoked: issue a new link (section 4.3), or start the launcher again |
| Chrome says "Running as root without --no-sandbox is not supported" | The browser was started as root. Start it as your ordinary user, and copy the link and the content of `spki.txt` from the root terminal |
