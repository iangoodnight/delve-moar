# Deployment runbook

DelveMoar runs on two platforms:

| Layer      | Platform                      | URL                             |
| ---------- | ----------------------------- | ------------------------------- |
| Web (SPA)  | Vercel (Hobby)                | `https://delvemoar.com`         |
| API        | Fly.io (`delvemoar-api`)      | `https://api.delvemoar.com`     |
| MCP server | Fly.io (`delvemoar-mcp`)      | `https://mcp.delvemoar.com/mcp` |
| Postgres   | Fly Postgres (`delvemoar-db`) | private network only            |

## How production deploys work

Publishing a GitHub Release deploys production, through the Deploy
workflow (`.github/workflows/deploy.yml`): the API, then the web, so
the new web never runs against the old API. A merge into `main`
deploys only [staging](runbooks/staging.md).

Before anything deploys, the workflow checks that GitHub verifies the
signature on the release's tag, that the tag names the version in
`VERSION` and points at the commit being deployed
(`scripts/check_release_tag.sh`), and that the Vercel token works. A
release that fails there has changed nothing. A release published
while another one deploys waits for it.

The workflow's tokens live in the `production` GitHub environment (see
[GitHub Actions secrets](#github-actions-secrets)).

### API (Fly.io)

The `deploy-api` action (`.github/actions/deploy-api`), which staging
deploys through too, takes these steps in order:

1. Build the Docker image from `apps/api/Dockerfile`, tagged with the
   git SHA (`registry.fly.io/delvemoar-api:<sha>`). Never `latest`.
2. Push the image to the Fly registry.
3. Deploy via `flyctl deploy --image <sha>`. Before any machine is
   updated, Fly runs the `release_command` from `apps/api/fly.toml`
   once, in a temporary machine on the new image in the primary region
   (`iad`): `apps/api/scripts/release.sh` applies
   `alembic upgrade head`, then loads the SRD. If either fails, the
   deploy stops, the job fails, and the running version keeps serving.
   On success the job log shows only that the release command
   completed; its own output (the migrations and the per-resource SRD
   counts, ending in `release: done`) is in
   `fly logs -a delvemoar-api`. On a failure flyctl also prints the
   last lines of that output into the job log.
4. Wait until `/health` on the API's public domain names the commit.
   The web deploys only after that.

`task fly:deploy` (a manual deploy of the current HEAD) goes through
the same release command.

### Web (Vercel)

Once the API serves the release, the workflow has Vercel build the
tagged commit for production and waits until the site serves that
build (`scripts/deploy_web.sh deploy --production`). The script
cancels the build, and fails, if Vercel builds any other commit.

Vercel's GitHub integration builds a preview of every branch but
`main`, which `git.deploymentEnabled` in `apps/web/vercel.json` turns
off, so a merge never reaches production. For the previews, see the
[staging runbook](runbooks/staging.md#pull-request-previews).

### MCP server (Fly.io)

The read-only MCP server (`apps/mcp`) deploys to its own Fly app,
`delvemoar-mcp`, built from `apps/mcp/Dockerfile` with a repo-root
build context (it is a pnpm workspace member). Deploy it with
`task fly:deploy:mcp`, which builds the current HEAD, pushes to the
Fly registry, and runs `flyctl deploy --config apps/mcp/fly.toml`. It
is a stateless wrapper over the public API, so it has no database and
no migrations. Standing it up in production (creating the Fly app plus
DNS and TLS for `mcp.delvemoar.com`) is tracked in issue #464.

It keeps one machine running (`min_machines_running = 1`), so its
uptime check never reads a cold-start wake as downtime and no caller
waits for the boot. Its only secret is `SENTRY_DSN`, which turns on
error tracking; unset, the server sends nothing. `SENTRY_ENVIRONMENT`
is set in `apps/mcp/fly.toml`. Setting the secret is part of the
[monitoring runbook's one-time setup](runbooks/monitoring.md#one-time-setup).

## Release ritual

See [CONTRIBUTING.md](../CONTRIBUTING.md#cutting-a-release-manual) for
the full step-by-step. In brief:

1. Merge a release PR titled `chore(release): vX.Y.Z` into `main`.
   `pnpm release:version` prepares it: it bumps `VERSION` and writes
   the changelog section from the changesets.
2. Tag its merge commit with `git tag -s`, push the tag, and check it
   with `scripts/check_release_tag.sh`.
3. If the release runs a migration, back up production first.
4. Publish a GitHub Release for the tag. This starts the Deploy
   workflow.

A fix that can't wait for the rest of `main` ships from a release
branch: [Shipping a hotfix](../CONTRIBUTING.md#shipping-a-hotfix).

## Rollback

### Web rollback

In the Vercel dashboard, open the project, find the previous
deployment, and click "Promote to Production". Instant, no rebuild.

Alternatively via CLI:

```bash
vercel rollback --scope delvemoar
```

### API rollback

Re-deploy a previous image SHA. The prior SHA is visible in the GitHub
release history, the Fly deployment log, or the `commit` field of
`/health`.

If the rollback crosses a migration, reverse it **first**, while the
current image is still serving: an older image's Alembic does not know
revisions added after it, so it cannot downgrade them. The current
code then runs briefly against the older schema, so keep the gap to
the redeploy short.

```bash
fly ssh console --app delvemoar-api \
  -C "uv run alembic downgrade -1"
```

Then deploy the previous image, skipping the release command. An image
older than the release command has no `scripts/release.sh`, and on any
older image `alembic upgrade head` fails against a database that is
ahead of it.

```bash
flyctl deploy \
  --config apps/api/fly.toml \
  --image registry.fly.io/delvemoar-api:<previous-sha> \
  --ha=false \
  --skip-release-command
```

## Backup and restore

Database recovery (daily volume snapshots, on-demand logical dumps,
and the tested restore procedure) lives in its own runbook:
[Postgres backup and restore](runbooks/postgres-backup-restore.md).
Take a logical backup before any release that runs a migration; the
[release checklist](../CONTRIBUTING.md#cutting-a-release-manual) calls
this out.

## Seeding the database

The SRD catalog (monsters, spells, items, in both the 2014 and 2024
editions) is vendored in the repo as a JSON snapshot under
`apps/api/data/srd/` and loaded by `apps/api/scripts/seed_srd.py`. The
load is offline (no third-party API in the deploy path), idempotent
(rows whose content is unchanged are left alone), and runs in a single
transaction.

**Every deploy loads it.** The release command
(`apps/api/scripts/release.sh`) runs the seed from the new image right
after migrations, before any machine is updated, so a release that
changes the snapshot or the seed's content derivation applies on its
own, with no manual reseed. A failed load rolls back and stops the
deploy, like a failed migration.

To load by hand (first-deploy seeding, disaster-recovery reseeding, or
a re-run outside a release), run it inside the deployed container over
`fly ssh`:

```bash
fly ssh console --app delvemoar-api -C "uv run python -m scripts.seed_srd all"
```

`all` loads monsters, spells, and items; pass `monsters`, `spells`, or
`items` for a single resource. Every edition loads unless
`--edition 2014` or `--edition 2024` picks one. It needs only
`DATABASE_URL` (the attached Postgres sets it). This is also the
disaster-recovery path (see the
[backup and restore runbook](runbooks/postgres-backup-restore.md)).

### Refreshing the SRD snapshot

The snapshot only changes through a reviewed PR. To pull upstream
changes from
[5e-bits/5e-database](https://github.com/5e-bits/5e-database) (served
by dnd5eapi.co), run `task srd:refresh` locally (both editions; add
`-- --edition 2024` for one), review the diff under
`apps/api/data/srd/`, and commit it. The API tests validate the
vendored files offline (canonical format, unique entries, every record
converts and builds a row the API can serve), so a refresh that would
break the seed fails in CI before it can ship.

## Infrastructure provisioning (first-time setup)

These steps are one-time. The repo ships with the IaC config; apply it
once to stand up the production infrastructure.

### Prerequisites

- `flyctl` installed and authenticated (`fly auth login`)
- `terraform` >= 1.5 installed
- A [Terraform Cloud](https://app.terraform.io) free account, org
  named `delvemoar`, workspace named `delvemoar-fly`
- `TF_TOKEN_app_terraform_io` set in the shell (or in GitHub Actions
  secrets for CI)

### Fly app and Postgres

```bash
# Create the API app (Terraform will reference this name)
fly apps create delvemoar-api

# Create the Postgres cluster (managed outside Terraform to keep
# credentials out of state)
fly postgres create \
  --name delvemoar-db \
  --region iad \
  --initial-cluster-size 1 \
  --vm-size shared-cpu-1x \
  --volume-size 1

# Attach the cluster -- this sets DATABASE_URL as a Fly secret on the app
fly postgres attach delvemoar-db --app delvemoar-api
```

### Terraform apply

```bash
cd infra/terraform/fly
terraform init
terraform apply
```

This provisions the Fly app record and dedicated IPv4/IPv6 addresses.
Use the output `api_ipv4` and `api_ipv6` values when configuring DNS.

### Vercel project

1. Go to <https://vercel.com/new> and import the GitHub repo.
2. Set **Root Directory** to `apps/web`.
3. Vercel auto-detects Vite; confirm framework is "Vite".
4. Add environment variables
   (`VITE_APP_API_URL=https://api.delvemoar.com`,
   `VITE_APP_TITLE=DelveMoar`). To turn on privacy-friendly analytics,
   also set `VITE_APP_ANALYTICS_DOMAIN` (and, for a self-hosted
   Plausible instance, `VITE_APP_ANALYTICS_SRC`); leave them unset to
   keep analytics off. See [analytics](analytics.md).
5. Deploy. Note the team's ID and the project's ID: the Deploy
   workflow reads them as `VERCEL_TEAM_ID` and `VERCEL_PROJECT_ID`.

### DNS

| Record              | Type  | Value                                   |
| ------------------- | ----- | --------------------------------------- |
| `delvemoar.com`     | A     | Vercel's IP (shown in Vercel > Domains) |
| `delvemoar.com`     | AAAA  | Vercel's IPv6                           |
| `www.delvemoar.com` | CNAME | `cname.vercel-dns.com`                  |
| `api.delvemoar.com` | A     | `api_ipv4` from Terraform output        |
| `api.delvemoar.com` | AAAA  | `api_ipv6` from Terraform output        |

Vercel handles the `www` -> apex redirect automatically once both
domains are added to the project.

### GitHub Actions secrets

Add these in **Settings > Environments > production**. The environment
accepts only `v*` tags, and administrators can't bypass that. Staging
has an environment of its own (see the
[staging runbook](runbooks/staging.md#5-add-the-github-staging-environment)).

| Name                | Kind     | Value                                                      |
| ------------------- | -------- | ---------------------------------------------------------- |
| `FLY_API_TOKEN`     | secret   | Output of `fly tokens create deploy -a delvemoar-api`      |
| `VERCEL_TOKEN`      | secret   | A Vercel access token for the web project                  |
| `VERCEL_TEAM_ID`    | variable | The Vercel team's ID (`team_...`), in its general settings |
| `VERCEL_PROJECT_ID` | variable | The web project's ID (`prj_...`), in its general settings  |

And in **Settings > Secrets and variables > Actions** (repo-level):

| Secret                      | Value                      |
| --------------------------- | -------------------------- |
| `TF_TOKEN_app_terraform_io` | Terraform Cloud user token |

## Observability

Quick log and health surfaces:

- **Fly logs**: `fly logs -a delvemoar-api`
- **Fly dashboard**: <https://fly.io/apps/delvemoar-api>
- **Vercel logs**: Vercel dashboard > project > Deployments >
  Functions
- **Health check**: `curl https://api.delvemoar.com/health`. It
  reports the running release's `version` (from the repo `VERSION`
  file) and `commit` (the full SHA, which is also the Fly image tag),
  so it confirms a deploy swapped.
- **MCP server**: `fly logs -a delvemoar-mcp` (or `task fly:logs:mcp`)
  and `curl https://mcp.delvemoar.com/health`. Its startup line ends
  in `(error tracking on)` when `SENTRY_DSN` is set.

For error tracking, uptime checks, Postgres metrics, and alerting
(Sentry plus Fly Grafana), and the production secrets that turn them
on, see the [monitoring and alerting runbook](runbooks/monitoring.md).
