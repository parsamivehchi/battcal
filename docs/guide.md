# BattCal guide

The longer parts that sit behind the [README](../README.md).

## Menu bar readout

```
menu bar (icon only by default):
   [band glyph]    idle or holding
   ⚡ +38W · 1:12   charging: watts and time to full
   ⇣ -22W          draining in calibration
   ⏸               paused, normal charging
   ⚠               server unreachable
```

Left-click opens the popover. Right-clicking the menu bar item cycles the readout: icon only, time left, watts, true health, watts and time.

## Controls

| Action | Menu bar app | Terminal |
|---|---|---|
| Pause and charge at full speed | select **Normal charging** | `touch /var/tmp/battcal.pause` |
| Resume cycling | select **Longevity** or **Calibration** | `rm /var/tmp/battcal.pause` |
| Switch mode | select it | `echo calibration > /var/tmp/battcal.mode` (or `longevity`) |
| Timed full-speed break, resumes by itself | banner button during a drain | `echo $(($(date +%s)+1800)) > /var/tmp/battcal.pause` |
| Watch live | open the dashboard | `tail -f ~/Library/Logs/battcal.log` |
| History per cycle | open the dashboard | `open ~/Library/Logs/battcal-history.csv` |

The app's **Open dashboard** button opens `https://battcal.localhost`, a name that needs [portless](https://github.com/vercel-labs/portless). Without it, open `http://localhost:4437`.

## Settings file

Overrides live in `~/.battcal/config`, which the engine reads. Names and defaults:

```sh
LONGEVITY_LOW=10    # longevity band floor, percent
LONGEVITY_HIGH=90   # longevity band ceiling, percent
CALIBRATION_LOW=5   # calibration drain floor, percent
HOLD_SECS=3600      # calibration: hold at 100% this long, seconds
POLL=15             # check interval, seconds
LOAD_THRESHOLD=8.0  # 1 minute load average that counts as a busy CPU
LOAD_RESUME=6.0     # resume draining only after load falls below this
RESUME_DEBOUNCE=3   # for this many checks in a row
LED_SCHEME=battcal  # battcal | truthful | off
BATT=/opt/homebrew/bin/batt
```

## Why the numbers disagree

For a 2023 MacBook Pro 14" that read **89%** in System Settings, the battery gauge (bq40z651) said:

| Source | Value | Share of design |
|---|---|---|
| AppleRawMaxCapacity (what coconutBattery shows) | 4,700 mAh | 77.4% |
| NominalChargeCapacity | 4,850 mAh | 79.8% |
| Apple's smoothed "Maximum Capacity" | | 89% |

The raw value is the gauge's live usable-capacity estimate, which can go stale low under shallow use. Apple's number is a long-window filtered figure, which can go stale high. Full-range cycles give both fresh data. After one BattCal cycle on that machine the raw estimate moved from 77.4% to 80.6%.

Each completed cycle adds a row to `~/Library/Logs/battcal-history.csv` with these columns:

```
date,cycle_count,raw_mAh,nominal_mAh,apple_health,mode,band_low,band_high,duration_min
```

## How it works

- [batt](https://github.com/charlie0129/batt) cuts the power adapter in software, so the Mac runs on battery while plugged in.
- A LaunchAgent state machine, [`bin/battcal-engine.sh`](../bin/battcal-engine.sh), does drain, charge, hold, repeat, with `caffeinate -i` keeping the Mac awake during drains.
- It reads the physical charger from `AdapterDetails`, which survives the software cut. Unplug and it restores normal behaviour and stops blocking sleep until power returns.
- A SwiftUI menu bar app (`menubar/`, macOS 14 or later), or a lighter SwiftBar plugin (`swiftbar/`). Run one, not both.
- A web dashboard (`dashboard/` and `server/`) with charts, the cycle table, the event log and controls. Themes: System (the default), Light, Dark, Midnight, Forest and Warm.
- Pause is a file (`/var/tmp/battcal.pause`), so a Shortcut or cron can toggle it too.

## Home-only cycling

The menu bar app can limit cycling to your own Wi-Fi networks, so a plugged-in Mac in a cafe or meeting room charges like any other. It is **on by default with an empty list**, so nothing cycles until you add a network in **Settings > Home Cycling** or turn it off.

The app reads the network name (macOS asks for Location permission for that) and writes an at-home signal to `/var/tmp/battcal-athome`. The engine treats a missing signal, or one older than 90 seconds, as away. So quitting the app, revoking Location or a glitch all leave you on normal charging. The limit stays in force after the app quits; turn it off in Settings first if you want to cycle without the app.

## Work schedule

Cycle on weekdays and charge normally after hours. Set days and times in **Settings > Work Schedule** (menu bar) or the **Work schedule** card (dashboard). Inside the window BattCal cycles as usual, with the Wi-Fi limit still applying. Outside it the battery charges to 100% and stays there.

- Manual actions win until the next boundary. To stop for longer, turn the schedule off.
- The file is `~/.battcal/schedule` (`DAYS=12345`, `START=0800`, `END=1800`, 1 is Monday). Delete it to turn the schedule off.
- API: `GET /api/schedule`, and `POST /api/schedule` with `{"enabled":true,"days":[1,2,3,4,5],"start":"08:00","end":"18:00"}` and the header `x-battcal: 1`.
- A window cannot run overnight.

## Genius Bar report

The dashboard's **Genius Bar** page turns BattCal's telemetry into a printable one-page report. It leads with the macOS "Maximum Capacity" number and Condition flag, then lists estimated runtime, internal resistance, possible unexpected shutdowns (gaps in telemetry), temperature ranges and capacity lost to date. If the data shows no symptoms, it says so. **Start prep cycle** runs a full 5-100% pass the evening before an appointment so macOS estimates capacity again.

The engine also sends a macOS notification if the battery Condition reads as needing service.

## The charger light

BattCal drives the MagSafe light (amber, green or off).

| Light while plugged in | Meaning |
|---|---|
| Dark | Draining in longevity mode |
| Slow green pulse | Draining in calibration mode |
| Amber | Charging |
| Green | At target or full |
| Normal Apple behaviour | Paused or off |

Set `LED_SCHEME=truthful` (the light follows charging) or `LED_SCHEME=off` (never touched) in `~/.battcal/config`.

## Build the app

Needs Xcode and [XcodeGen](https://github.com/yonaskolb/XcodeGen).

```sh
cd menubar
xcodegen
xcodebuild -project BattCalBar.xcodeproj -scheme BattCalBar -configuration Release -derivedDataPath build build
cp -R build/Build/Products/Release/BattCalBar.app /Applications/
```

## Development

After editing, `./deploy.sh` rebuilds and redeploys what is already installed (engine, dashboard server, menu bar app), checks each, and does not change your charging mode.

```sh
./deploy.sh                 # build, deploy and verify
./deploy.sh [engine|server|dashboard|menubar|verify|release vX.Y.Z]
./deploy.sh --dry-run       # show what it would do
./scripts/check.sh          # the check deploy.sh runs first (read only)
```

Edit `bin/battcal-engine.sh`, not the deployed copy. `./deploy.sh release vX.Y.Z` builds, ad-hoc signs, zips and publishes a release.

To see the dashboard with made-up data, with no engine and no effect on charging:

```sh
npm run build --prefix dashboard
node scripts/demo-server.mjs   # http://localhost:4461
```
