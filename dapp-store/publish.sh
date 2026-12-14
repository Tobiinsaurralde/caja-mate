#!/usr/bin/env bash
# Publishes a new Caja Mate version to the Solana dApp Store. Not run in CI: it needs the publisher keypair and a
# portal API key, and the app must already exist in the Publisher Portal with its App NFT (see README.md).
# Usage: DAPP_STORE_API_KEY=... dapp-store/publish.sh <apk> <publisher-keypair.json> "<what's new>" <idempotency-key>
set -euo pipefail
APK="${1:?path to the signed release APK}"
KEYPAIR="${2:?path to the publisher keypair (outside the repo)}"
WHATS_NEW="${3:?what changed in this version}"
IDEMPOTENCY_KEY="${4:?reuse the same key on every retry of this release}"
: "${DAPP_STORE_API_KEY:?set DAPP_STORE_API_KEY from the portal (Dashboard > Settings > API keys)}"

BUILD_TOOLS="$(ls -d "${ANDROID_HOME:?}"/build-tools/* | sort -V | tail -1)"
CERT="$("$BUILD_TOOLS/apksigner" verify --print-certs "$APK")"
echo "$CERT" | grep -E 'certificate (DN|SHA-256)'
if echo "$CERT" | grep -q 'CN=Android Debug'; then
  echo "ERROR: $APK is signed with the debug key; the dApp Store rejects it" >&2
  exit 1
fi
unzip -l "$APK" | grep -q 'lib/arm64-v8a/' || { echo "ERROR: $APK has no arm64-v8a libraries" >&2; exit 1; }

npx -y @solana-mobile/dapp-store-cli@1.0.1 \
  --apk-file "$APK" \
  --keypair "$KEYPAIR" \
  --whats-new "$WHATS_NEW" \
  --idempotency-key "$IDEMPOTENCY_KEY" \
  --portal-url https://publish.solanamobile.com \
  --verbose
