#!/bin/bash
set -e
cd "$(dirname "$0")/.."
PREV=$(readlink releases/rollback_ref)
[ -z "$PREV" ] && echo "no rollback reference" && exit 1
ln -sfn "$PREV" releases/current
echo "rolled back to $PREV build=$(cat releases/$PREV/BUILD_ID | head -c 12)"
