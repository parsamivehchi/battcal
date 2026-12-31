#!/bin/bash
# verify.sh - generate, build, test, launch, and screenshot BattCalBar on this Mac.
# Safe for a cloud Mac VM: never talks to batt, never changes charging.
# If nothing is listening on localhost:4437, a GET-only sample server is started
# so the popover can render. Screenshots land in menubar/build/screenshots
# (and ARTIFACTS_DIR when that directory exists).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(cd "$ROOT/.." && pwd)"
cd "$ROOT"

CONFIG="${CONFIG:-Debug}"
DERIVED="$ROOT/build"
SHOT_DIR="${SHOT_DIR:-$DERIVED/screenshots}"
APP="$DERIVED/Build/Products/$CONFIG/BattCalBar.app"
SCHEME="BattCalBar"
DEST="platform=macOS,arch=arm64"
MOCK_PID=""
STARTED_APP=0

cleanup() {
  if [ -n "$MOCK_PID" ] && kill -0 "$MOCK_PID" 2>/dev/null; then
    kill "$MOCK_PID" 2>/dev/null || true
    wait "$MOCK_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

need() {
  command -v "$1" >/dev/null 2>&1 || { echo "missing required tool: $1" >&2; exit 1; }
}

echo "==> tools"
if ! command -v xcodegen >/dev/null 2>&1; then
  need brew
  echo "installing xcodegen"
  brew install xcodegen
fi
need xcodegen
need xcodebuild
need xcrun
need osascript
need screencapture

echo "==> generate"
xcodegen generate

echo "==> build ($CONFIG)"
xcodebuild -project BattCalBar.xcodeproj -scheme "$SCHEME" -configuration "$CONFIG" \
  -derivedDataPath "$DERIVED" -destination "$DEST" build

echo "==> test"
xcodebuild -project BattCalBar.xcodeproj -scheme "$SCHEME" -configuration "$CONFIG" \
  -derivedDataPath "$DERIVED" -destination "$DEST" test

if [ ! -d "$APP" ]; then
  echo "built app missing: $APP" >&2
  exit 1
fi

echo "==> local API"
if ! curl -sf --max-time 2 "http://127.0.0.1:4437/api/status" >/dev/null; then
  echo "nothing on :4437; starting GET-only sample server"
  node "$ROOT/scripts/sample-status-server.mjs" &
  MOCK_PID=$!
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    curl -sf --max-time 1 "http://127.0.0.1:4437/api/status" >/dev/null && break
    sleep 0.3
  done
  curl -sf --max-time 2 "http://127.0.0.1:4437/api/status" >/dev/null
fi

echo "==> launch"
osascript -e 'tell application "BattCalBar" to quit' >/dev/null 2>&1 || true
pkill -x BattCalBar >/dev/null 2>&1 || true
sleep 0.5
open "$APP"
STARTED_APP=1

# Wait until the status item exists and has left the initial offline probe.
for _ in $(seq 1 30); do
  if osascript -e 'tell application "System Events" to exists process "BattCalBar"' | grep -q true; then
    desc="$(osascript <<'EOF' 2>/dev/null || true
tell application "System Events"
  tell process "BattCalBar"
    if (count of menu bars) < 2 then return ""
    return description of menu bar item 1 of menu bar 2
  end tell
end tell
EOF
)"
    if [ -n "$desc" ]; then
      echo "status item: $desc"
      break
    fi
  fi
  sleep 0.5
done

# Give the 15 s poll a chance to pick up /api/status after launch.
sleep 16
desc="$(osascript <<'EOF' 2>/dev/null || true
tell application "System Events"
  tell process "BattCalBar"
    return description of menu bar item 1 of menu bar 2
  end tell
end tell
EOF
)"
echo "status item after poll: $desc"

mkdir -p "$SHOT_DIR"
echo "==> screenshots -> $SHOT_DIR"

# Hide other foreground apps so the menu bar capture is the Mac desktop.
osascript <<'EOF' >/dev/null 2>&1 || true
tell application "System Events"
  repeat with p in (every process whose background only is false)
    set n to name of p
    if n is not "BattCalBar" and n is not "Finder" then
      try
        set visible of p to false
      end try
    end if
  end repeat
end tell
tell application "BattCalBar" to activate
EOF
sleep 0.6

screencapture -x "$SHOT_DIR/menubar.png"
screencapture -x -R 0,0,1280,36 "$SHOT_DIR/menubar-strip.png"

osascript <<'EOF'
tell application "System Events"
  tell process "BattCalBar"
    click menu bar item 1 of menu bar 2
  end tell
end tell
EOF
sleep 1.2
screencapture -x "$SHOT_DIR/popover.png"

osascript <<'EOF'
tell application "BattCalBar" to activate
delay 0.3
tell application "System Events"
  tell process "BattCalBar"
    try
      click menu item "Settings…" of menu 1 of menu bar item "BattCalBar" of menu bar 1
    on error
      click menu item "Settings..." of menu 1 of menu bar item "BattCalBar" of menu bar 1
    end try
  end tell
end tell
EOF
sleep 1.2
screencapture -x "$SHOT_DIR/settings.png"

if [ -n "${ARTIFACTS_DIR:-}" ]; then
  mkdir -p "$ARTIFACTS_DIR"
  cp "$SHOT_DIR"/menubar.png "$SHOT_DIR"/menubar-strip.png "$SHOT_DIR"/popover.png "$SHOT_DIR"/settings.png "$ARTIFACTS_DIR"/
elif [ -d /opt/cursor/artifacts ]; then
  cp "$SHOT_DIR"/menubar.png /opt/cursor/artifacts/battcal_menubar.png
  cp "$SHOT_DIR"/menubar-strip.png /opt/cursor/artifacts/battcal_menubar_strip.png
  cp "$SHOT_DIR"/popover.png /opt/cursor/artifacts/battcal_popover.png
  cp "$SHOT_DIR"/settings.png /opt/cursor/artifacts/battcal_settings.png
fi

echo "==> done"
ls -la "$SHOT_DIR"
# Leave the app running so the menu bar UI stays available.
true
