# Monitoring and alerting runbook

How production failures get noticed without watching logs by hand, and
how to wire it up. Phase 1b puts user accounts behind the API and a
real auth UI in the browser, so a silent 500 or an outage now costs
real users. This runbook is the monitoring baseline that gates
shipping auth to production (#167).

The integration code ships disabled. The API, web, and MCP seams stay
inert until their Sentry DSNs are set, so nothing is emitted from
local dev, CI, tests, or a self-hosted instance. Turning monitoring on
in production is the secret-setting and account work below; it does
not need a code change.

## What we rely on

One vendor plus the platform we already run on:

1. **Sentry** (SaaS, Team plan) for error tracking on the API, the web
   app, and the MCP server, the uptime checks on the public endpoints,
   and the alert delivery. One account, one dashboard, one place to
   manage alert rules.
2. **Fly managed Grafana** (`fly-metrics.net`) for Postgres metrics
   (connections, CPU/memory, database size). This is built into the
   Fly organization with no setup. It is view-only: we read the
   dashboards there, but alert rules must live elsewhere (see below).

Email is the alert channel for now. A chat webhook can be added later
in Sentry without touching the app.

## Error tracking (Sentry)

The seams:

- API: [`app/observability.py`](../../apps/api/app/observability.py),
  initialized before the app is created in
  [`app/main.py`](../../apps/api/app/main.py). No-op until
  `SENTRY_DSN` is set.
- Web:
  [`lib/monitoring`](../../apps/web/src/lib/monitoring/monitoring.ts),
  initialized before render in
  [`main.tsx`](../../apps/web/src/main.tsx). No-op until
  `VITE_APP_SENTRY_DSN` is set; the app's `ErrorBoundary` reports
  caught errors through it.
- MCP server: [`src/monitoring.ts`](../../apps/mcp/src/monitoring.ts),
  initialized before the HTTP transport listens in
  [`src/http.ts`](../../apps/mcp/src/http.ts). Until `SENTRY_DSN` is
  set it does not even load the SDK, and the stdio transport never
  initializes it. It reports a tool failure that is not the caller's
  own mistake (an upstream 5xx, a network error, a malformed upstream
  response), tagged with the tool name, plus errors in the `/mcp`
  handler, uncaught exceptions, and unhandled rejections (which still
  crash the process, as without Sentry). An upstream 400, 404, or 422
  (an unknown slug, a bad filter) is the caller's mistake and is not
  reported.

All three keep PII off and tracing off (errors only) to stay within
the plan's included volume. The web seam additionally strips query
strings from event URLs and breadcrumbs, because the verify-email and
reset-password routes carry single-use tokens in the query. The MCP
seam turns off each kind of request data by name, because version 11
of Sentry's JavaScript SDK collects all of it by default. See the
[privacy note](#privacy) below.

### One-time setup

1. Create a Sentry account / organization on the Team plan. The free
   Developer plan covers error tracking but runs only one uptime
   monitor (see [Uptime monitoring](#uptime-monitoring-sentry)).
2. Create three projects: a **Python** project for the API, a
   **React** project for the web app, and a **Node.js** project for
   the MCP server. Each has its own DSN.
3. Set the API DSN as a Fly secret (it is redeployed automatically):

   ```sh
   fly secrets set SENTRY_DSN='https://<key>@<org>.ingest.sentry.io/<id>' \
     -a delvemoar-api
   ```

   `SENTRY_ENVIRONMENT` and `SENTRY_TRACES_SAMPLE_RATE` are optional
   overrides (environment falls back to `ENV`, tracing defaults to
   off).

4. Set the MCP DSN as a Fly secret. `--stage` holds it for the next
   deploy instead of restarting the running machine, and the deploy
   brings the code that reads it:

   ```sh
   fly secrets set SENTRY_DSN='https://<key>@<org>.ingest.sentry.io/<id>' \
     --stage -a delvemoar-mcp
   task fly:deploy:mcp
   ```

   `SENTRY_ENVIRONMENT` is already `production` in
   [`apps/mcp/fly.toml`](../../apps/mcp/fly.toml). In the Sentry
   project's settings, also turn on **Prevent Storing of IP
   Addresses** (Security & Privacy). The seam never sends the caller's
   IP; this keeps Sentry from storing one if that ever changes.

5. Set the web DSN in the Vercel project (Settings > Environment
   Variables, Production scope): `VITE_APP_SENTRY_DSN`. A Sentry DSN
   is a write-only ingest key, not a secret, so it is safe to ship in
   the client bundle.
6. For readable web stack traces, add the source-map upload
   credentials to the **same Vercel project** as build-time variables
   (Production scope). These are read by `@sentry/vite-plugin` during
   `pnpm build`; `SENTRY_AUTH_TOKEN` is a real secret and must never
   carry the `VITE_APP_` prefix, so it never reaches the bundle.

   | Variable            | Purpose                               |
   | ------------------- | ------------------------------------- |
   | `SENTRY_AUTH_TOKEN` | Authorizes source-map upload (secret) |
   | `SENTRY_ORG`        | Sentry organization slug              |
   | `SENTRY_PROJECT`    | The web project slug                  |

   With no `SENTRY_AUTH_TOKEN`, the build skips source maps entirely
   (it never fails on a missing token), so local and CI builds are
   unaffected.

## Uptime monitoring (Sentry)

In Sentry, create three **Uptime** monitors:

| Target | URL                                | Expect |
| ------ | ---------------------------------- | ------ |
| Web    | `https://delvemoar.com`            | 200    |
| API    | `https://api.delvemoar.com/health` | 200    |
| MCP    | `https://mcp.delvemoar.com/health` | 200    |

A short interval (1-5 min) is fine; the MCP monitor uses 5 minutes
(see [below](#why-the-mcp-machine-stays-running)). The API and the MCP
server both run with `min_machines_running = 1` (see
[`apps/api/fly.toml`](../../apps/api/fly.toml) and
[`apps/mcp/fly.toml`](../../apps/mcp/fly.toml)), so a check never
reads a cold-start wake as downtime. Keep Sentry's default failure
tolerance of three consecutive failures, so at a 5-minute interval an
outage alerts after about 15 minutes. Attach the email alert (below)
to all three monitors.

Sentry's Developer, Team, and Business plans each include one uptime
monitor. Each additional monitor costs $1.00 a month (pricing as of
December 2026) and can only be paid from a pay-as-you-go budget, which
only the paid plans have, so the free Developer plan runs a single
monitor. We use the Team plan, the cheapest paid one; Business adds
nothing this setup needs. In the organization's subscription settings,
set the pay-as-you-go budget to at least $1.00 a month for each
monitor past the first. The same budget pays for errors past the
plan's included volume, so its size is also the cap on that spend.

### Why the MCP machine stays running

The MCP app used to idle to zero (`min_machines_running = 0`), and an
uptime check interacts with that. Fly stops a machine after several
minutes without traffic, so a 1-minute check would keep it awake as a
side effect, while a check every 20 minutes or more would find it
stopped and wake it each time. We keep one machine running, set in
`apps/mcp/fly.toml`, and check it every 5 minutes:

- A stopped machine took 5.3 s to answer its first request (measured
  on 2026-12-08; a running one answers in about 0.15 s). With one
  always running, no caller waits for the boot, and a slow wake never
  counts as downtime.
- An outage alerts in about 15 minutes, instead of about an hour with
  a 20-minute check.
- It costs one `shared-cpu-1x` 256 MB machine, $2.19 per 30 days in
  `iad` (pricing as of December 2026), instead of a fraction of that
  while idle.
- The setting lives in `fly.toml`, so changing the monitor's interval
  later cannot quietly change how the machine runs.

To go back to scale-to-zero, set `min_machines_running = 0` and move
the MCP check to 20 minutes or more, so each check measures the cold
start that callers would then wait for. Keep the check's timeout well
above that cold start.

## Postgres metrics (Fly Grafana)

Open `fly-metrics.net` (or `fly dashboard metrics`), select the
organization, and open the Postgres dashboard for `delvemoar-db`. It
shows connection counts, CPU and memory, and database size with no
setup. This managed Grafana is **view-only**: it renders Fly's
dashboards but does not let you create or save alert rules, so storage
alerting has to live outside it (options below).

The cluster is a single **1 GB** volume (see the
[backup runbook](postgres-backup-restore.md)), so the metric that
matters most is database size. At current scale this is not a
near-term risk: the prod DB is SRD-only and well under 1 MB (the
backup drill dumped roughly 400 KB), and the daily volume snapshots
are the backstop. A storage alert is a future-growth safety net, not a
launch gate. Connections are worth a glance but are not close to the
limit either.

When you do want the alert, there are three options, cheapest first:

1. **Defer.** Rely on the daily snapshots plus the manual headroom
   below, and revisit if the database starts growing (homebrew
   content, more users).
2. **Real alerting via your own Grafana.** Because the Fly-managed
   Grafana cannot save alert rules, stand up a separate Grafana (for
   example the Grafana Cloud free tier) pointed at Fly's Prometheus
   endpoint (`https://api.fly.io/prometheus/<org-slug>`, with an
   `Authorization: Bearer <fly readonly token>` header) and configure
   the ~80%-of-1 GB alert there, routed to the same email.
3. **One-time manual headroom.** `fly volumes extend <vol_id> -s <GB>`
   grows the volume (volumes only grow; confirm the flags with
   `fly volumes extend --help`). Auto-extend is not available for this
   legacy Fly Postgres volume, so any growth is manual.

## Alerting

In Sentry, configure at least one **email** alert and confirm the
delivery address. The baseline alert rules:

- A new issue (error) is seen in any of the three projects.
- An uptime monitor goes down.
- (Optional) Postgres volume usage crosses the storage threshold. This
  cannot be an alert in the Fly-managed Grafana; see
  [Postgres metrics](#postgres-metrics-fly-grafana) for how to wire it
  (your own Grafana on Fly's Prometheus) or why it can be deferred.

Sentry's default "alert on a new issue" rule covers the first; each
new project gets its own, so check that the MCP project's rule emails
the same address. The uptime alert is attached to the monitors above.

## Configuration reference

| Where                    | Variable                    | Required        | Notes               |
| ------------------------ | --------------------------- | --------------- | ------------------- |
| Fly (`delvemoar-api`)    | `SENTRY_DSN`                | to enable API   | empty = disabled    |
| Fly                      | `SENTRY_ENVIRONMENT`        | no              | falls back to `ENV` |
| Fly                      | `SENTRY_TRACES_SAMPLE_RATE` | no              | default `0.0`       |
| Fly (`delvemoar-mcp`)    | `SENTRY_DSN`                | to enable MCP   | empty = disabled    |
| `apps/mcp/fly.toml`      | `SENTRY_ENVIRONMENT`        | no              | `production`        |
| Vercel (web, Production) | `VITE_APP_SENTRY_DSN`       | to enable web   | shipped in bundle   |
| Vercel build             | `SENTRY_AUTH_TOKEN`         | for source maps | secret; build-only  |
| Vercel build             | `SENTRY_ORG`                | for source maps | org slug            |
| Vercel build             | `SENTRY_PROJECT`            | for source maps | web project slug    |

## Verification checklist

Run after the first deploy with the DSNs set. This is what satisfies
the #167 and #521 acceptance criteria.

- [ ] **API errors live.** Trigger a deliberate error against prod and
      confirm the event appears in the API project. The cleanest
      one-off is a captured message from inside the running app:

  ```sh
  curl https://api.delvemoar.com/health   # wake the machine first
  fly ssh console -a delvemoar-api \
    -C "python -c 'import sentry_sdk; sentry_sdk.capture_message(\"prod smoke\"); sentry_sdk.flush()'"
  ```

- [ ] **Web errors live.** On `https://delvemoar.com`, throw an
      uncaught error from the browser console (Sentry's global handler
      catches it):

  ```js
  setTimeout(() => {
    throw new Error("sentry web smoke");
  });
  ```

  Confirm it lands in the web project with a readable (un-minified)
  stack trace, which also proves the source-map upload worked.

- [ ] **MCP errors live.** After the deploy,
      `fly logs -a delvemoar-mcp` shows
      `listening on :8080 (error tracking on)`. Then send a captured
      message from inside the running machine:

  ```sh
  fly ssh console -a delvemoar-mcp -C "env NODE_PATH=/repo/apps/mcp/node_modules node -e \"const S = require('@sentry/node'); S.init(); console.log(S.isEnabled() ? 'sending' : 'no SENTRY_DSN here'); S.captureMessage('mcp prod smoke'); S.flush(5000)\""
  ```

  It prints `sending`. Confirm the message lands in the MCP project,
  tagged `production`.

- [ ] **Uptime live.** Confirm all three monitors read "up" in Sentry.

- [ ] **Alert path verified.** Use Sentry's "send test notification"
      on the alert rule and confirm the email arrives. The error
      smokes above also exercise the new-issue rule end to end.

Remove any deliberate test errors and resolve the smoke issues in
Sentry afterward.

## Privacy

Sentry becomes a third-party processor of error data, so the seams are
deliberately conservative:

- `send_default_pii` is off in both SDKs; user identity is not
  attached to events.
- The MCP seam turns off each kind of request data that Sentry's
  JavaScript SDK collects by default since version 11: request and
  response bodies (which hold the tool arguments), headers, cookies,
  query strings, the client IP, and MCP tool inputs and outputs. It
  also drops the breadcrumbs of its calls to the API, whose URLs carry
  slugs. An event keeps the error, its stack, and the tool name. A
  test sends a tool call through the real SDK and checks that none of
  the caller's data is in what would be sent.
- Tracing is off, so no request transactions are sent.
- The API seam attaches neither request bodies nor stack-frame
  variables to events (`max_request_body_size="never"`,
  `include_local_variables=False`). `send_default_pii` alone allows
  both, and both carry what users send, such as passwords and email
  addresses. Events keep the exception, its stack trace with source
  lines, and the request's method, URL, and headers, minus cookies and
  auth headers.
- A failed database query's values stay out of API events too. The
  engine hides SQLAlchemy's list of bound parameters
  (`hide_parameters=True`), and since Postgres's DETAIL lines and
  asyncpg's argument errors can still quote a value, a `before_send`
  hook replaces the text of every exception in a database error's
  event with the driver's error, its SQLSTATE and constraint, and the
  parameterized statement.
- The API's console mail transport logs each email it would send, so
  staging and a self-hosted instance without SMTP can read the links.
  The API seam ignores the mailer's logger, so those lines, with the
  recipient's address and a working single-use link, never become
  breadcrumbs or events.
- An SMTP error can quote an address: a refused recipient carries one,
  and the mail server's reply often echoes it. The API's `before_send`
  hook also replaces the text of every exception in such an event with
  the error's class and the reply codes, such as
  `SMTPRecipientsRefused, 550 5.1.1`. An SMTP error with no reply,
  such as a refused connection, keeps its text, which names the
  server.
- The web seam strips query strings from event URLs and breadcrumbs,
  so the single-use tokens in verify-email and reset-password links
  never reach Sentry.
- Session Replay is not enabled.

The site runs with `noindex` and has no public audience yet; revisit
the privacy-policy wording if that changes.
