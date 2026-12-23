#!/bin/bash
# Build the client LOUDLY. A silent build failure once let a browser test run against stale bytes
# and report a real fix as broken. Exit code propagates, stderr is never discarded, and the built
# artifact hash is recorded so evidence can be bound to the exact bytes tested.
# §011: with CK_BUILD_OUT=<dir> (the gate) the artifact and its evidence are written ONLY into that
# directory, and the evidence states whether the build reproduces the tracked artifact byte-for-byte.
# Without it (a deliberate developer build) the tracked artifact is rebuilt in place.
set -euo pipefail
cd "$(dirname "$0")/../.."
REPO="$(pwd)"; TRACKED="$REPO/client/cyberkidz-v24-slc.html"
if [ -n "${CK_BUILD_OUT:-}" ]; then mkdir -p "$CK_BUILD_OUT"; OUTD="$(cd "$CK_BUILD_OUT" && pwd)"; ART="$OUTD/cyberkidz-v24-slc.html"; EVF="$OUTD/build-evidence.json"
else ART="$TRACKED"; EVF="$REPO/client/.build-evidence.json"; fi
BEFORE=$( [ -f "$ART" ] && sha256sum "$ART" | cut -d' ' -f1 || echo none )
( cd assets && python3 ../build/build_verify.py ../build/v24_template.html "$ART" ) 1>&2
AFTER=$(sha256sum "$ART" | cut -d' ' -f1)
[ -n "$AFTER" ] || { echo "E-BUILD-NO-ARTIFACT" >&2; exit 91; }
TRK=$(sha256sum "$TRACKED" | cut -d' ' -f1)
printf '{"built_at":"%s","artifact_sha256":"%s","previous_sha256":"%s","changed":%s,"tracked_sha256":"%s","reproduces_tracked":%s}\n' \
  "$(date -u +%FT%TZ)" "$AFTER" "$BEFORE" "$([ "$AFTER" != "$BEFORE" ] && echo true || echo false)" "$TRK" "$([ "$AFTER" = "$TRK" ] && echo true || echo false)" \
  > "$EVF"
echo "$AFTER"
