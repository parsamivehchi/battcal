# Cloud mirror mechanics

## Moved from CLAUDE.md (2026-10-22)

Moved from the previous CLAUDE.md. Venture-identifying hostnames were redacted on 2026-12-31. NOTE: the Vercel-era hosting facts below (project, alias, apex rewrites, push-to-main deploy) are superseded in the repo by cloud/wrangler.jsonc (Cloudflare Worker battcal-mivehchi via OpenNext, unrouted); whether the Vercel project still serves is unverified 2026-10-22.


- Live at https://mivehchi.dev/battcal behind owner OIDC SSO (owner-only). Vercel
  project `battcal` (team mivehchi, rootDirectory `cloud`, outside-root files ON,
  GitHub-connected: push to main = production deploy). Stable alias
  `battcal.vercel.app`; the apex repo `domains/mivehchi.dev` carries the two
  `/battcal` rewrites. Login card sources live in `cloud/app/login/*`.
- Data: the Mac PUSHES (outbound only) to `battcal_*` tables in the hosted Supabase
  project (hub migration `0022_battcal.sql`; RLS on, no policies = service-role only).
  server.mjs's push loop is gated on `~/.battcal/cloud.json` ({url, serviceRoleKey},
  mode 600, NEVER committed): status 30 s, telemetry 60 s incremental (cursor file
  `~/.battcal/cloud-cursor`), cycles/log/evidence 5 min, 30 d telemetry purge.
  Absent config = no-op, so OSS installs are unaffected.
- The mirror has NO direct controls: `cloudDataSource` has no control methods and
  `cloud/` ships no control routes. Direct controls exist only on the Mac
  (battcal.localhost + menu bar). The one write surface is the remote command QUEUE:
  `POST /battcal/api/command` (owner-gated) inserts a whitelisted intent row into
  `battcal_commands` (hub migration 0023); server.mjs polls every 30 s, claims each
  pending row via compare-and-set, RE-VALIDATES against its own whitelist (pause /
  resume / mode / break 1-240m; rows older than 10 min expire), executes through the
  same primitives as the local POST routes, settles the row (done/rejected/expired),
  and pushes a fresh status doc. The Mac stays the sole authority; never add a cloud
  route that mutates anything but that table. All personal values in `cloud/` are
  env-driven (`cloud/.env.example`); the auth kit follows the netstats basePath
  deviations (relative Locations, explicit "/" proxy matcher, /battcal redirect URI).

