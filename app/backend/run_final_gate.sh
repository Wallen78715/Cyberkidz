#!/bin/sh
# CK-FINAL-01 FINAL GATE — run-bound (Repair 1), manifest-driven, phase-counted, failure-propagating.
# Cleanup never masks status (§G). Truncated runs are NOT PASS (§J). Counts must match manifest (§H/§I).
# A verdict counts ONLY phases executed in ONE run, against ONE clean source (scripts/gate_run.js).
#   sh run_final_gate.sh all                          begin → A → B → hard → drills → client → verdict
#   sh run_final_gate.sh begin                        prints a RUN id (refused on a dirty tree)
#   GATE_RUN=<id> sh run_final_gate.sh A|B|hard|drills|client|verdict
#   GATE_RUN=<id> sh run_final_gate.sh promote        explicit evidence promotion — never part of verification
set -u
ROOT="$(cd "$(dirname "$0")" && pwd)"; cd "$ROOT"; REPO="$(cd "$ROOT/.." && pwd)"
PART="${1:-all}"; GR="$ROOT/scripts/gate_run.js"
gr(){ NODE_OPTIONS= node "$GR" "$@"; }
# Controlled clock (S-INT repair). Phases whose outcome depended on the family-local wall clock (shown by
# running them at 20:30 and 23:59 Europe/Stockholm) run with every process of the phase on ONE simulated
# clock that starts at a fixed instant — Tue 2026-09-22 10:00 Europe/Stockholm — and flows in real time
# (test/support/fixed_clock.js). Production curfew code is unchanged; the explicit 19:59/20:00/20:01,
# weekday/weekend, midnight and DST boundaries are S-CLOCK's job.
CLOCK_TARGET="${CK_GATE_CLOCK_TARGET:-1790064000000}"; export CK_GATE_CLOCK_TARGET="$CLOCK_TARGET"
clock_on(){ CK_CLOCK_ANCHOR="$(NODE_OPTIONS= node -e 'console.log(Date.now())')"; CK_CLOCK_TARGET="$CLOCK_TARGET"
  NODE_OPTIONS="--require $ROOT/test/support/fixed_clock.js"; export CK_CLOCK_ANCHOR CK_CLOCK_TARGET NODE_OPTIONS; }
clock_off(){ unset CK_CLOCK_ANCHOR CK_CLOCK_TARGET NODE_OPTIONS; }
if [ "$PART" = "all" ]; then
  RUN=$(gr begin) || { echo "$RUN"; exit 4; }; echo "GATE RUN $RUN"
  for p in A B hard drills client; do GATE_RUN="$RUN" sh "$0" "$p"; done
  GATE_RUN="$RUN" sh "$0" verdict; exit $?
fi
if [ "$PART" = "begin" ]; then gr begin; exit $?; fi
RUN="${GATE_RUN:-}"
[ -n "$RUN" ] || { echo "E-NO-RUN: start a run with 'sh run_final_gate.sh begin' and pass GATE_RUN=<id>"; exit 2; }
RD="$REPO/.gate-runs/$RUN"; [ -f "$RD/run.json" ] || { echo "E-NO-RUN: run $RUN does not exist"; exit 2; }
if [ "$PART" = "verdict" ]; then gr verdict "$RUN"; exit $?; fi
if [ "$PART" = "promote" ]; then gr promote "$RUN"; exit $?; fi
OUT="$RD/out"; FINAL=0
export CK_EVIDENCE_DIR="$RD/evidence"   # §011: suites write runtime evidence here, never into tracked files
rec(){ gr record "$RUN" "$@" || FINAL=1; }          # rec <phase> <expected> <exit> <log>
# CK-D7: never start a suite on a fixed sleep. Poll for real readiness; a server that never
# becomes ready is a distinct, legible failure (E-BOOT-TIMEOUT), not a mystery crash in a suite.
wait_ready(){ port="${1:-8787}"; scheme="${2:-http}"; i=0
  while [ $i -lt 100 ]; do
    if node -e "fetch('$scheme://localhost:$port/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then return 0; fi
    i=$((i+1)); sleep 0.1
  done
  return 1; }
boot(){ rm -f data/ledger.ndjson data/.migration_v4_done 2>/dev/null; node server.js > logs/s.out 2>&1 & SP=$!
  if ! wait_ready 8787 http; then echo "E-BOOT-TIMEOUT: server not ready after 10s"; return 1; fi; return 0; }
stop(){ kill $SP 2>/dev/null; wait $SP 2>/dev/null; }
# every phase: full stdout+stderr captured to the run, then recorded (counts re-derived from that capture)
phase(){ id=$1; exp=$2; shift 2; L="$OUT/$id.log"
  if ! boot > "$L" 2>&1; then stop; rec "$id" "$exp" 97 "$L"; return; fi
  "$@" > "$L" 2>&1; code=$?; stop; rec "$id" "$exp" "$code" "$L"; }
if [ "$PART" = "A" ]; then
  clock_on; phase S-INT 34 node test/integration.js; clock_off
  phase S-PRIV 8 node test/privacy_ops.js
  phase S-H1 5 node test/health_exposure.js   # H-1: /health exposes liveness/readiness only
  phase S-V2 12 node test/integration_v2.js
  clock_on; phase S-DESTR 20 node test/destruction.js; clock_off
  clock_on; phase S-XFAM 17 node test/crossfamily.js; clock_off
  clock_on; phase S-ISO 45 node test/family_isolation.js; clock_off   # CK-D18: read / write / attribution isolation
  clock_on; phase S-LICAUTH 22 node test/licence_authority.js; clock_off   # CK-D19 D19-A: no self-attested competency
  clock_on; phase S-STEPUP 15 node test/stepup_destructive.js; clock_off  # CK-D19 D19-B: destructive action needs step-up
  phase S-MISS 21 node test/missions.js
  # S-LEGACY: upgrade path — a pre-guard ledger record must not block genuine certification
  L="$OUT/S-LEGACY.log"; code=97
  if boot > "$L" 2>&1; then
    node -e "fetch('http://localhost:8787/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'child',id:'C-ALEX'})}).then(()=>0)" >/dev/null 2>&1
    stop; node test/missions.js legacy-seed >> "$L" 2>&1
    node server.js > logs/s.out 2>&1 & SP=$!
    if wait_ready 8787 http; then node test/missions.js legacy-verify >> "$L" 2>&1; code=$?; else echo "E-BOOT-TIMEOUT" >> "$L"; fi
  fi; stop; rec S-LEGACY 3 "$code" "$L"
  phase S-AUTH 21 node test/authmatrix.js
  clock_on; phase S-FG 28 node test/falsegreen.js; clock_off
  phase S-BKUP 13 node test/backup_integrity.js
  phase S-PROTO 40 node test/protocol_hardening.js
  phase S-FORTRESS-A 22 node test/fortress_a.js
  phase S-TEMPFILE 11 node test/tempfile_safety.js
  phase S-WRITER 34 node test/writer_guard.js
  phase S-PIN 30 node test/pin_kdf.js
  rm -f data/ledger.ndjson
  timeout 300 node test/ledger_scale.js > "$OUT/S-SCALE.log" 2>&1; rec S-SCALE exit-code $? "$OUT/S-SCALE.log"
  # S-SOAK owns its server (the old pre-boot made the soak measure a dead pid); it refuses an occupied port
  rm -f data/ledger.ndjson data/.migration_v4_done; node test/soak.js > "$OUT/S-SOAK.log" 2>&1; rec S-SOAK 13 $? "$OUT/S-SOAK.log"
  # S-PIN-LEGACY: legacy hash must verify once and upgrade, exercised via the dev-only fixture seam
  L="$OUT/S-PIN-LEGACY.log"; code=97; rm -f data/ledger.ndjson
  CK_LEGACY_PIN_FIXTURE=1 node server.js > logs/s.out 2>&1 & SP=$!
  if wait_ready 8787 http; then node test/pin_kdf.js legacy > "$L" 2>&1; code=$?; else echo "E-BOOT-TIMEOUT" > "$L"; fi
  stop; rec S-PIN-LEGACY 3 "$code" "$L"
fi
if [ "$PART" = "B" ]; then
  clock_on; phase S-CONC 6 node test/concurrency.js; clock_off
  phase S-PROP 18 node test/property_torture.js
  clock_on; phase S-TEMPORAL 11 node test/temporal.js; clock_off
  # S-CLOCK: explicit controlled-time boundaries; the suite owns its servers (one per instant)
  node test/curfew_clock.js > "$OUT/S-CLOCK.log" 2>&1; rec S-CLOCK 27 $? "$OUT/S-CLOCK.log"
  # S-TZ: the family curfew must be identical under wildly different SERVER timezones
  L="$OUT/S-TZ.log"; : > "$L"; clock_on
  for TZX in UTC Asia/Tokyo America/Los_Angeles Pacific/Kiritimati; do
    rm -f data/ledger.ndjson; TZ=$TZX node server.js > logs/s.out 2>&1 & SP=$!
    wait_ready 8787 http || echo "E-BOOT-TIMEOUT $TZX" >> "$L"
    echo "$TZX $(TZ=$TZX node test/temporal.js tzprobe 2>&1 | grep TZPROBE)" >> "$L"; stop
  done; clock_off
  N=$(grep -c "TZPROBE" "$L"); UNIQ=$(grep TZPROBE "$L" | awk '{print $4" "$5}' | sort -u | wc -l)
  if [ "$N" = "4" ] && [ "$UNIQ" = "1" ]; then echo "MEASURED 4/4" >> "$L"; else echo "S-TZ: server timezone moved the family curfew or a probe failed (probes=$N distinct=$UNIQ)" >> "$L"; echo "MEASURED 0/4" >> "$L"; fi
  rec S-TZ 4 0 "$L"
  # S-RESTART: seed, SIGKILL, restart, verify — process death is part of the assertion
  L="$OUT/S-RESTART.log"; code=97
  if boot > "$L" 2>&1; then
    node test/restart_integrity.js seed >> "$L" 2>&1; kill -9 $SP 2>/dev/null; sleep 0.4
    node server.js > logs/s.out 2>&1 & SP=$!
    if wait_ready 8787 http; then node test/restart_integrity.js verify >> "$L" 2>&1; code=$?; else echo "E-BOOT-TIMEOUT (restart)" >> "$L"; fi
  fi; stop; rec S-RESTART 6 "$code" "$L"
fi
if [ "$PART" = "hard" ]; then
  phase S-HARD 12 node test/hardening.js
  # S-LOCK: lockout must survive a real restart
  L="$OUT/S-LOCK.log"; code=97
  if boot > "$L" 2>&1; then
    node test/hardening.js lockout-seed >> "$L" 2>&1; kill $SP 2>/dev/null; wait $SP 2>/dev/null
    node server.js > logs/s.out 2>&1 & SP=$!
    if wait_ready 8787 http; then node test/hardening.js lockout-verify >> "$L" 2>&1; code=$?; else echo "E-BOOT-TIMEOUT (restart)" >> "$L"; fi
  fi; stop; rec S-LOCK 2 "$code" "$L"
  # S-CORS: fail-closed CORS + HSTS require a real non-dev TLS environment
  rm -f data/ledger.ndjson; L="$OUT/S-CORS.log"; code=97; : > "$L"
  # Secrets are never shipped: provision EPHEMERAL, TEST-ONLY TLS material (gitignored, self-signed, per run).
  if [ ! -f secrets/staging-key.pem ] || [ ! -f secrets/staging-cert.pem ]; then
    openssl req -x509 -newkey rsa:2048 -keyout secrets/staging-key.pem -out secrets/staging-cert.pem \
      -days 1 -nodes -subj "/CN=cyberkidz-staging.local" >/dev/null 2>&1 || echo "E-PREREQ-OPENSSL" >> "$L"
  fi
  [ -f secrets/staging.env ] || echo "SESSION_HMAC_KEY=gate-ephemeral-$(date +%s%N)" > secrets/staging.env
  CK_ENV=staging CK_TLS=1 node server.js > logs/stg.out 2>&1 & SP=$!
  if NODE_TLS_REJECT_UNAUTHORIZED=0 wait_ready 8788 https; then node test/cors_failclosed.js >> "$L" 2>&1; code=$?; else echo "E-BOOT-TIMEOUT (staging TLS)" >> "$L"; fi
  stop; rec S-CORS 5 "$code" "$L"
fi
if [ "$PART" = "drills" ]; then
  L="$OUT/S-MIGR.log"; : > "$L"; rm -f data/ledger.ndjson data/.migration_v4_done
  if boot >> "$L" 2>&1; then
    node -e "(async()=>{const B='http://localhost:8787';const A=(await fetch(B+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'child',id:'C-ALEX'})}).then(r=>r.json())).token;await fetch(B+'/api/evidence',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+A},body:JSON.stringify({skill:'Privacy',evidenceType:'mission',activityId:'G-1'})});})();" >/dev/null 2>&1
    sleep 0.4
  fi; stop
  CRASH_AFTER=1 node scripts/migrate_v3_to_v4.js >> "$L" 2>&1; M1=$?
  node scripts/migrate_v3_to_v4.js >> "$L" 2>&1; M2=$?
  M3=$(node scripts/migrate_v3_to_v4.js 2>&1 | tee -a "$L" | grep -c idempotent)
  echo garbage >> data/ledger.ndjson; rm -f data/.migration_v4_done
  node scripts/migrate_v3_to_v4.js >> "$L" 2>&1; M4=$?
  K=0; [ "$M1" = "99" ] && K=$((K+1)); [ "$M2" = "0" ] && K=$((K+1)); [ "$M3" = "1" ] && K=$((K+1)); [ "$M4" = "75" ] && K=$((K+1))
  echo "S-MIGR crash=$M1(99) resume=$M2(0) idempotent=$M3(1) corrupt=$M4(75)" >> "$L"; echo "MEASURED $K/4" >> "$L"; rec S-MIGR 4 0 "$L"
  rm -f data/ledger.ndjson; L="$OUT/S-CONF.log"; : > "$L"
  rm -f secrets/staging.env; timeout 3 env CK_ENV=staging node server.js >> "$L" 2>&1; C1=$?
  echo "SESSION_HMAC_KEY=test" > secrets/staging.env; timeout 3 env CK_ENV=staging node server.js >> "$L" 2>&1; C2=$?
  echo '{"schemaVersion":"v99"}' > data/ledger.ndjson; timeout 3 node server.js >> "$L" 2>&1; C3=$?; rm -f data/ledger.ndjson
  echo "SESSION_HMAC_KEY=Xq9tR2vLm8pZasdf1234" > secrets/staging.env
  K=0; [ "$C1" = "70" ] && K=$((K+1)); [ "$C2" = "71" ] && K=$((K+1)); [ "$C3" = "74" ] && K=$((K+1))
  echo "S-CONF missing=$C1(70) weak=$C2(71) schema=$C3(74)" >> "$L"; echo "MEASURED $K/3" >> "$L"; rec S-CONF 3 0 "$L"
  node test/gate_binding.js > "$OUT/S-BIND.log" 2>&1; rec S-BIND 13 $? "$OUT/S-BIND.log"
  node test/closure_specs.js > "$OUT/S-CLOSURE.log" 2>&1; rec S-CLOSURE 16 $? "$OUT/S-CLOSURE.log"   # §096/§097/§098 mechanics under attack
fi
if [ "$PART" = "client" ]; then
  # real browser evidence, bound to a freshly built artifact (build failure is loud and fatal)
  # §011: build into the run (never over the tracked artifact) and require byte-identical reproduction
  L="$OUT/S-BROWSER.log"; : > "$L"; BO="$RD/evidence/client-build"
  if CK_BUILD_OUT="$BO" bash scripts/build_client.sh >> "$L" 2>&1; then
    B=$(sha256sum "$BO/cyberkidz-v24-slc.html" | cut -d' ' -f1); T=$(sha256sum "$REPO/client/cyberkidz-v24-slc.html" | cut -d' ' -f1)
    if [ "$B" = "$T" ]; then echo "BUILD REPRODUCES THE TRACKED ARTIFACT byte-for-byte: $T" >> "$L"
      CK_BUILD_EVIDENCE="$BO/build-evidence.json" node automation/browser_security.spec.js >> "$L" 2>&1; code=$?
    else echo "E-BUILD-NOT-REPRODUCIBLE built=$B tracked=$T (BROWSER_TEST_RESULT=INVALID)" >> "$L"; code=92; fi
  else echo "E-BUILD-FAILED (BROWSER_TEST_RESULT=INVALID)" >> "$L"; code=91; fi
  rec S-BROWSER 19 "$code" "$L"
  CB="$ROOT/../build"
  L="$OUT/S-CORPUS.log"; node --max-old-space-size=4096 "$CB/corpus_validate.js" > "$L" 2>&1; code=$?
  N=$(sed -n 's/^corpus: \([0-9]*\)$/\1/p' "$L" | tail -1); G=$(sed -n 's/^FLOOR GAPS: \([0-9]*\)$/\1/p' "$L" | tail -1)
  if [ -n "$N" ] && [ -n "$G" ]; then echo "MEASURED $((N-G))/$N" >> "$L"; fi; rec S-CORPUS 618 "$code" "$L"
  L="$OUT/S-REGRESS.log"; node --max-old-space-size=4096 "$CB/client_harness.js" > "$L" 2>&1; code=$?
  [ $code -eq 0 ] && echo "MEASURED 1/1" >> "$L"; rec S-REGRESS 1 "$code" "$L"
  node --max-old-space-size=4096 "$CB/marathon.js" > "$OUT/S-MARATHON.log" 2>&1; rec S-MARATHON 17 $? "$OUT/S-MARATHON.log"
  # S-CSP: the strict client policy on the REAL SERVED document — binding, clean load, attacks, no dead buttons
  CK_CSP_ARTIFACT="$RD/evidence/client-build/cyberkidz-v24-slc.html" node automation/csp_strict.spec.js > "$OUT/S-CSP.log" 2>&1; rec S-CSP 23 $? "$OUT/S-CSP.log"
  CK_UI_ARTIFACT="$RD/evidence/client-build/cyberkidz-v24-slc.html" node automation/ui_truth.spec.js > "$OUT/S-UI.log" 2>&1; rec S-UI 7 $? "$OUT/S-UI.log"   # §010.3 Beauty Final truth gate
fi
rm -f data/ledger.ndjson 2>/dev/null
exit $FINAL
