#!/bin/bash
# Reproducible deploy with rollback reference (SANDBOX: local releases dir; external hosting NOT EXECUTED — documented)
set -e
cd "$(dirname "$0")/.."
STAMP=$(date +%Y%m%d-%H%M%S)
REL="releases/$STAMP"
mkdir -p "$REL"
cp -r server.js config test scripts README.md "$REL/"
sha1sum server.js | awk '{print $1}' > "$REL/BUILD_ID"
[ -L releases/current ] && cp -P releases/current releases/rollback_ref 2>/dev/null || true
ln -sfn "$STAMP" releases/current
echo "deployed $STAMP build=$(cat $REL/BUILD_ID | head -c 12) rollback_ref=$(readlink releases/rollback_ref 2>/dev/null || echo none)"
