#!/bin/bash
# CK-D14: every backup carries a product marker so it cannot be mistaken for, or swapped with,
# another product's archive. The marker is data, not security by itself — the ledger genesis
# carries the authoritative identity.
set -e
cd "$(dirname "$0")/.."
STAMP=$(date +%Y%m%d-%H%M%S)
printf 'PRODUCT=CYBERKIDZ\nSCHEMA=v4\nCREATED=%s\n' "$STAMP" > data/.ck-product
tar czf "backups/ledger-$STAMP.tar.gz" data/
sha256sum "backups/ledger-$STAMP.tar.gz" > "backups/ledger-$STAMP.sha256"
echo "backups/ledger-$STAMP.tar.gz"
