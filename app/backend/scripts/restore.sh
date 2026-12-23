#!/bin/bash
# CK-D1 fix: outer checksum AND inner hash-chain verified in a staging dir BEFORE live data is touched.
set -e
cd "$(dirname "$0")/.."
F="$1"
sha256sum -c "${F%.tar.gz}.sha256" >/dev/null || { echo "RESTORE REFUSED: E-BACKUP-CHECKSUM (outer digest mismatch)"; exit 90; }
STAGE=$(mktemp -d)
tar xzf "$F" -C "$STAGE" || { rm -rf "$STAGE"; echo "RESTORE REFUSED: E-BACKUP-UNREADABLE"; exit 91; }
# CK-D14: refuse an archive that is not a CyberKidz backup. Checked BEFORE the chain, because a
# foreign product's ledger can be perfectly well-formed — validity is not identity.
if [ ! -f "$STAGE/data/.ck-product" ]; then
  rm -rf "$STAGE"; echo "RESTORE REFUSED: E-BACKUP-NO-PRODUCT-MARKER (not a CyberKidz backup, or a pre-marker legacy archive)"; exit 94
fi
if ! grep -qx 'PRODUCT=CYBERKIDZ' "$STAGE/data/.ck-product"; then
  rm -rf "$STAGE"; echo "RESTORE REFUSED: E-BACKUP-FOREIGN-PRODUCT (archive belongs to another product)"; exit 93
fi
if ! head -1 "$STAGE/data/ledger.ndjson" | grep -q '"product":"CYBERKIDZ"'; then
  if head -1 "$STAGE/data/ledger.ndjson" | grep -q '"product":"'; then
    rm -rf "$STAGE"; echo "RESTORE REFUSED: E-LEDGER-FOREIGN-PRODUCT (ledger genesis names another product)"; exit 93
  fi
fi
if ! node scripts/verify_ledger.js "$STAGE/data/ledger.ndjson" >/dev/null 2>&1; then
  rm -rf "$STAGE"
  echo "RESTORE REFUSED: E-BACKUP-CHAIN-BROKEN (logical tamper detected; live data untouched)"
  exit 92
fi
rm -rf data && mv "$STAGE/data" data && rm -rf "$STAGE"
echo "restored from $F (outer digest + inner chain verified)"
