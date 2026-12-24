# Portless rollout notes

[portless](https://github.com/vercel-labs/portless) replaces `localhost:PORT` dev
URLs with stable, named `.localhost` HTTPS URLs. Installed globally (`npm i -g
portless`, v0.15.1). Node 26 on this machine satisfies the Node 24+ requirement.

## One-time privileged setup (do this once)

The proxy binds port 443, which needs elevation once. Run in your terminal:

```sh
# Stop the temporary non-privileged proxy if it is running
portless proxy stop

# Install the proxy as a startup service (binds 443, survives reboot) + trust CA
sudo portless service install
portless trust
portless doctor            # expect 0 failures
```

After that, every registered app is reachable at `https://<name>.localhost` with a
trusted cert and no port. Until then, a non-privileged fallback proxy serves the
same routes on `https://<name>.localhost:1355`.

## BattCal dashboard

Registered as a static alias (the dashboard server is a plain Node process, not a
portless-run dev server):

```sh
portless alias battcal 4437     # already done -> https://battcal.localhost
```

## Framework caveat (Next.js apps)

Add the portless hostname to `allowedDevOrigins` in each Next app's config, e.g.:

```js
// next.config.js
module.exports = { allowedDevOrigins: ["squared.localhost", "*.squared.localhost"] };
```

Vite apps that hardcode `http://localhost:PORT` proxy targets (dev-workspace-dashboard
-> 8010, heatmapfinance -> host.docker.internal) should point those at the new
`.localhost` names with `changeOrigin: true` to avoid the 508 loop portless warns on.
