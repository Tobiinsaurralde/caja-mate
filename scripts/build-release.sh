#!/usr/bin/env bash
# Builds the release APK and fails if anything that looks like a CoinGecko key ended up inside it.
# Usage: EXPO_PUBLIC_PROXY_URL=https://your-proxy.example scripts/build-release.sh [abis]
# Release signing: set CAJA_KEYSTORE, CAJA_KEYSTORE_PASSWORD, CAJA_KEY_ALIAS and CAJA_KEY_PASSWORD
# (keep the keystore outside the repo). Without them the APK is signed with the debug key.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${EXPO_PUBLIC_PROXY_URL:?set EXPO_PUBLIC_PROXY_URL to the public proxy URL}"
ABIS="${1:-x86_64,arm64-v8a}"
export NODE_ENV=production
CI=1 npx expo prebuild -p android --no-install
SIGNING=()
if [ -n "${CAJA_KEYSTORE:-}" ]; then
  SIGNING=(
    -Pandroid.injected.signing.store.file="$CAJA_KEYSTORE"
    -Pandroid.injected.signing.store.password="${CAJA_KEYSTORE_PASSWORD:?}"
    -Pandroid.injected.signing.key.alias="${CAJA_KEY_ALIAS:?}"
    -Pandroid.injected.signing.key.password="${CAJA_KEY_PASSWORD:?}"
  )
else
  echo "WARNING: CAJA_KEYSTORE not set, signing with the debug key" >&2
fi
(cd android && ./gradlew assembleRelease -PreactNativeArchitectures="$ABIS" "${SIGNING[@]}")
APK=android/app/build/outputs/apk/release/app-release.apk
if unzip -p "$APK" | LC_ALL=C grep -a -q 'C''G-[A-Za-z0-9]\{20,\}'; then
  echo "ERROR: the APK contains a CoinGecko-style key" >&2
  exit 1
fi
mkdir -p dist
cp "$APK" dist/caja-mate.apk
echo "OK: dist/caja-mate.apk ($(du -h dist/caja-mate.apk | cut -f1)), no key inside"
