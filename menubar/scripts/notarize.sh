#!/bin/bash
# notarize.sh - Developer ID sign, notarize, and staple BattCalBar.app.
#
# BattCalBar is not Mac App Store / TestFlight compatible: App Sandbox would
# block launchctl, the batt helper, and the engine gate files the app writes
# under /var/tmp and ~/.battcal. Ship outside the store with Developer ID.
#
# This script is intentionally not run by CI here. It never prints secrets.
# Required environment (provide these on a trusted Mac, never commit them):
#   DEVELOPMENT_TEAM                 Apple Developer Team ID
#   DEVELOPER_ID_APPLICATION         Full identity, e.g.
#                                    "Developer ID Application: Name (TEAMID)"
#   APP_STORE_CONNECT_API_KEY_ID     App Store Connect API key id
#   APP_STORE_CONNECT_ISSUER_ID      App Store Connect issuer id
#   APP_STORE_CONNECT_API_KEY_P8     Contents of the .p8 private key
# Optional:
#   CONFIG=Release
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

CONFIG="${CONFIG:-Release}"
DERIVED="$ROOT/build-notarize"
APP="$DERIVED/Build/Products/$CONFIG/BattCalBar.app"
ZIP="$DERIVED/BattCalBar.zip"
KEY_FILE=""

need_env() {
  local name="$1"
  if [ -z "${!name:-}" ]; then
    echo "missing required env: $name" >&2
    exit 1
  fi
}

cleanup() {
  if [ -n "$KEY_FILE" ] && [ -f "$KEY_FILE" ]; then
    rm -f "$KEY_FILE"
  fi
}
trap cleanup EXIT

need_env DEVELOPMENT_TEAM
need_env DEVELOPER_ID_APPLICATION
need_env APP_STORE_CONNECT_API_KEY_ID
need_env APP_STORE_CONNECT_ISSUER_ID
need_env APP_STORE_CONNECT_API_KEY_P8

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "xcodegen is required" >&2
  exit 1
fi

echo "==> generate"
xcodegen generate

echo "==> archive/build with Developer ID + hardened runtime"
# Hardened runtime is required for notarization. Sandbox stays off.
xcodebuild -project BattCalBar.xcodeproj -scheme BattCalBar -configuration "$CONFIG" \
  -derivedDataPath "$DERIVED" -destination 'platform=macOS,arch=arm64' \
  CODE_SIGN_STYLE=Manual \
  CODE_SIGN_IDENTITY="$DEVELOPER_ID_APPLICATION" \
  DEVELOPMENT_TEAM="$DEVELOPMENT_TEAM" \
  ENABLE_HARDENED_RUNTIME=YES \
  ENABLE_APP_SANDBOX=NO \
  OTHER_CODE_SIGN_FLAGS="--timestamp --options=runtime" \
  build

if [ ! -d "$APP" ]; then
  echo "built app missing: $APP" >&2
  exit 1
fi

echo "==> verify signature"
codesign --verify --strict --verbose=2 "$APP"
codesign -dv --verbose=2 "$APP" 2>&1 | grep -E 'Authority=|TeamIdentifier=|Runtime Version=' || true

echo "==> zip for notary"
rm -f "$ZIP"
ditto -c -k --keepParent "$APP" "$ZIP"

KEY_FILE="$(mktemp -t battcal-asc-key)"
# Write the key with restrictive permissions; never echo the contents.
umask 077
printf '%s\n' "$APP_STORE_CONNECT_API_KEY_P8" > "$KEY_FILE"

echo "==> notarize"
xcrun notarytool submit "$ZIP" \
  --key "$KEY_FILE" \
  --key-id "$APP_STORE_CONNECT_API_KEY_ID" \
  --issuer "$APP_STORE_CONNECT_ISSUER_ID" \
  --wait

echo "==> staple"
xcrun stapler staple "$APP"
xcrun stapler validate "$APP"
spctl --assess --type execute --verbose=2 "$APP" || true

echo "==> notarized app: $APP"
