# Staging environment runbook

How to stand up and operate the staging environment, a parallel copy
of production that deploys from `main`. Staging exists to rehearse
schema migrations and exercise the auth flows against a
production-like target before anything reaches prod (ADR
[0015](../decisions/0015-staging-environment.md),
[#169](https://github.com/iangoodnight/delve-moar/issues/169)).

The workflow and the staging Fly config ship in the repo; everything
below is one-time operator setup that cannot live in the repo
(accounts, secrets, DNS). It mirrors the production bring-up in the
[deploy runbook](../deploy.md).

## Topology

Staging is the prod stack a second time, on its own subdomain:

| Piece          | Production                                | Staging                                                   |
| -------------- | ----------------------------------------- | --------------------------------------------------------- |
| Web            | `delvemoar.com` (Vercel, production)      | `staging.delvemoar.com` (Vercel, a preview of `main`)     |
| API            | `api.delvemoar.com` (Fly `delvemoar-api`) | `api.staging.delvemoar.com` (Fly `delvemoar-api-staging`) |
| Postgres       | Fly `delvemoar-db`                        | Fly `delvemoar-db-staging` (separate cluster)             |
| Cookie domain  | `.delvemoar.com`                          | `.staging.delvemoar.com`                                  |
| Deploy trigger | GitHub Release                            | every merge into `main`, or by hand                       |

The API lives under `api.staging.delvemoar.com`, not the bare
`*.fly.dev` host, so that the session cookie domain
(`.staging.delvemoar.com`) covers both the web and API subdomains, the
same way prod does. Staging must never point at prod's database or
send real email (see [Notes](#notes)).

## One-time setup

### 1. Provision the Fly app and IPs

The prod Fly app is Terraform-managed, but the Terraform Cloud
workspace (`delvemoar-fly`) is pinned to the single prod app, and the
Postgres cluster is already provisioned with `flyctl` rather than
Terraform. The simplest path that matches that split is to create the
staging app with `flyctl` too:

```sh
fly apps create delvemoar-api-staging --org personal
fly ips allocate-v4 -a delvemoar-api-staging
fly ips allocate-v6 -a delvemoar-api-staging
```

To keep staging in IaC instead, run the `infra/terraform/fly` module
in a second Terraform Cloud workspace (for example
`delvemoar-fly-staging`) with `-var app_name=delvemoar-api-staging`;
do not reuse the prod workspace, or its state will fight over the app
name.

### 2. Create and attach the staging Postgres

A separate cluster, never the prod one:

```sh
fly postgres create \
  --name delvemoar-db-staging --region iad \
  --initial-cluster-size 1 \
  --vm-size shared-cpu-1x --volume-size 1
fly postgres attach delvemoar-db-staging --app delvemoar-api-staging
```

`attach` sets the `DATABASE_URL` secret on the staging app. Confirm it
points at `delvemoar-db-staging` and nothing else does.

### 3. Custom domains and TLS

- **API:** issue a cert and point DNS at the staging app.

  ```sh
  fly certs add api.staging.delvemoar.com -a delvemoar-api-staging
  ```

  Then add the A / AAAA records (or a CNAME to
  `delvemoar-api-staging.fly.dev`) that `fly certs show` prints, and
  wait for the cert to validate.

- **Web:** in the Vercel project, add `staging.delvemoar.com`,
  connected to Preview, then add the CNAME Vercel shows. Vercel asks
  for a branch there and refuses `main`, its production branch. Name
  one that Vercel never builds, since it points the domain at that
  branch's builds; the Deploy (staging) workflow points it at each
  staging build instead. Ours is `dev`, a branch that no longer
  exists: `git.deploymentEnabled` in `apps/web/vercel.json` keeps
  Vercel from building it if someone pushes one again.

### 4. Set the staging Fly secrets

These make staging differ from prod (see the
[reference table](#configuration-reference)). The console mailer is
the default, so leaving the SMTP variables unset keeps staging from
emailing anyone:

```sh
fly secrets set -a delvemoar-api-staging \
  ENV=staging \
  SESSION_COOKIE_DOMAIN=.staging.delvemoar.com \
  CORS_ALLOWED_ORIGINS=https://staging.delvemoar.com \
  FRONTEND_BASE_URL=https://staging.delvemoar.com \
  SENTRY_ENVIRONMENT=staging
```

`DATABASE_URL` is already set by the Postgres attach. Sessions are
opaque and server-side and CSRF is a double-submit cookie, so there is
no app signing secret to set. A staging `SENTRY_DSN` is optional; set
it to a staging Sentry project if you want staging errors tracked
separately.

### 5. Add the GitHub `staging` environment

The workflow (`.github/workflows/deploy-staging.yml`) runs in the
`staging` GitHub environment. Create it under Settings > Environments,
limit it to the branches `main` and `release/*` with no bypass for
administrators, and add:

- `FLY_API_TOKEN`, a secret: a token that can deploy the staging app
  (`fly tokens create deploy -a delvemoar-api-staging`).
- `VERCEL_TOKEN`, a secret: a Vercel token of its own, scoped to the
  web project.
- `VERCEL_TEAM_ID` and `VERCEL_PROJECT_ID`, as variables.

### 6. Configure Vercel for staging

In the Vercel project, for Preview on all branches:

- Set `VITE_APP_API_URL=https://api.staging.delvemoar.com`.
- Leave `VITE_APP_ANALYTICS_DOMAIN` unset (analytics stay off on
  staging).
- Enable Deployment Protection (password or Vercel authentication) so
  staging is not publicly reachable or crawlable.

## Deploying

Every merge into `main` deploys staging, through the **Deploy
(staging)** workflow, in the order a release deploys production:

1. **The API**, through the action that production uses. First,
   `fly.staging.toml`'s release command applies `alembic upgrade head`
   and the SRD load to the staging database; a failure stops the
   deploy with the running version still serving, exactly like prod.
   Then the workflow waits until `/health` names the commit.
2. **The web**, as a Vercel preview of the same commit. Once it is
   built, the workflow points `staging.delvemoar.com` at it.

A merge while staging is deploying waits for that deploy to finish; if
several are waiting, only the newest deploys.

To put another branch on staging, such as a hotfix's `release/*`
branch, run the workflow on it by hand ("Run workflow" in the GitHub
Actions tab). The next merge into `main` puts staging back.

## Pull request previews

Vercel builds a preview of every pull request. The Preview workflow
(`.github/workflows/preview.yml`) gives each one from a branch of this
repository a host under staging, `pr-<number>.staging.delvemoar.com`,
and links it in a comment on the pull request. The host is the same
site as `api.staging.delvemoar.com`, falls under the staging cookie
domain, and is trusted by the staging API through
`CORS_ALLOWED_ORIGIN_REGEX`, so a preview works the way staging does,
signing in included, and one sign-in works across staging and every
preview. Like staging, it sits behind Vercel's login. When the pull
request closes, the host comes off and the comment is deleted.

The workflow waits for Vercel's build of the pull request's head
commit, assigns it the host with `scripts/deploy_web.sh alias`, and
comments with the link and that commit. A newer push replaces a run
still waiting, and its run edits the comment. The workflow is not a
required check: when Vercel's build fails, the job fails with Vercel's
reason, the host and the comment stay on the last build that worked,
and the next push, or a rerun, assigns the host again.

What a preview does not cover:

- **Forks and Dependabot.** Their runs get no secrets, so their
  previews get no host and no comment, and the staging API does not
  trust a `vercel.app` origin. Vercel does not build a fork's preview
  until a maintainer authorizes it. Until then, Vercel's commit status
  on the pull request fails with "Authorization required to deploy",
  and links to the approval.
- **API changes.** A preview calls the staging API, which runs the
  code last deployed to staging. A pull request that changes the API
  and the web together works fully in its preview only once its API
  change is on staging.
- **Email links.** Email from staging links to
  `https://staging.delvemoar.com` (`FRONTEND_BASE_URL`), not to the
  preview.

### One-time setup

1. **Vercel:** add the domain `*.staging.delvemoar.com` to the
   project, connected to Preview on the branch that
   `staging.delvemoar.com` names. The Deploy (staging) workflow points
   it at each staging build too, so a name that no pull request holds
   shows staging, behind Vercel's login. Never connect it to
   Production.
2. **DNS**, at the DNS host for `delvemoar.com`. Vercel offers to move
   the whole domain to its nameservers; these records keep it where it
   is. The NS records let Vercel issue the wildcard certificate, and
   `api.staging` keeps its own record, which takes precedence over the
   wildcard.

   | Record                                  | Type  | Value                                         |
   | --------------------------------------- | ----- | --------------------------------------------- |
   | `*.staging.delvemoar.com`               | CNAME | the project's Vercel target, as for `staging` |
   | `_acme-challenge.staging.delvemoar.com` | NS    | `ns1.vercel-dns.com`, `ns2.vercel-dns.com`    |

3. **Fly:** trust the preview hosts on the staging API.

   ```bash
   fly secrets set -a delvemoar-api-staging \
     'CORS_ALLOWED_ORIGIN_REGEX=^https://pr-[0-9]+\.staging\.delvemoar\.com$'
   ```

4. **GitHub:** the secret and variables go in `Preview`, the
   environment that Vercel's GitHub integration creates for its
   preview deployments; GitHub ignores case in environment names, so
   it is the workflow's `preview`. Add the variables `VERCEL_TEAM_ID`
   and `VERCEL_PROJECT_ID`, and a `VERCEL_TOKEN` secret: a token of
   its own, scoped to the web project, which is enough to assign and
   remove the hosts and can be revoked without touching releases.
5. **Vercel:** set `VITE_APP_API_URL` to
   `https://api.staging.delvemoar.com` for Preview on all branches.
   Vercel keeps one Preview value per variable, so a row that covers
   both Production and Preview has to be limited to Production first;
   otherwise every preview calls the production API.
6. **Vercel:** turn off pull request comments, in the project's
   **Settings → Git**, under **Connected Git Repository**. Vercel's
   bot links each build's `vercel.app` address, which the staging API
   does not trust. Its commit status is a separate setting, and still
   links each build and its logs.

To check, open the link in a pull request's preview comment, sign in,
and save something: the browser console shows no CORS errors.

## Configuration reference

| Where                          | Variable                              | Value                                          | Notes                                 |
| ------------------------------ | ------------------------------------- | ---------------------------------------------- | ------------------------------------- |
| Fly (`delvemoar-api-staging`)  | `ENV`                                 | `staging`                                      | drives cookie-secure + Sentry env     |
| Fly                            | `DATABASE_URL`                        | staging cluster                                | set by `fly postgres attach`          |
| Fly                            | `SESSION_COOKIE_DOMAIN`               | `.staging.delvemoar.com`                       | shares the cookie across web + API    |
| Fly                            | `CORS_ALLOWED_ORIGINS`                | `https://staging.delvemoar.com`                | the staging web origin                |
| Fly                            | `CORS_ALLOWED_ORIGIN_REGEX`           | `^https://pr-[0-9]+\.staging\.delvemoar\.com$` | the pull request previews             |
| Fly                            | `FRONTEND_BASE_URL`                   | `https://staging.delvemoar.com`                | used in email links                   |
| Fly                            | `SENTRY_ENVIRONMENT`                  | `staging`                                      | optional; falls back to `ENV`         |
| Fly                            | SMTP vars                             | unset                                          | unset = console mailer, no real email |
| GitHub env `staging`           | `FLY_API_TOKEN`                       | staging deploy token                           | used by the workflow                  |
| GitHub env `staging`           | `VERCEL_TOKEN`                        | a token of its own, scoped to the web project  | used by the workflow                  |
| GitHub env `staging`           | `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID` | the team and the web project                   | variables, not secrets                |
| GitHub env `Preview`           | `VERCEL_TOKEN`                        | a token of its own, scoped to the web project  | used by the Preview workflow          |
| GitHub env `Preview`           | `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID` | the team and the web project                   | variables, not secrets                |
| Vercel (Preview, all branches) | `VITE_APP_API_URL`                    | `https://api.staging.delvemoar.com`            | the staging API                       |

## Verification checklist

Run after the first staging deploy.

- [ ] **API up.** `curl https://api.staging.delvemoar.com/health`
      returns 200, and its `commit` is the `main` SHA the workflow
      deployed.
- [ ] **Migrations applied.** The workflow's "Deploy the API" step
      reports the release command completed,
      `fly logs -a delvemoar-api-staging` shows `release: done` from
      the release machine, and the staging DB is at head
      (`fly ssh console -a delvemoar-api-staging -C "uv run alembic current"`).
- [ ] **Web up and protected.** `https://staging.delvemoar.com` loads
      behind the deployment-protection gate and reaches the staging
      API (no CORS errors in the console).
- [ ] **Auth end to end.** Sign up on staging, then read the
      verification link from the app logs
      (`fly logs -a delvemoar-api-staging`) rather than an inbox
      (console mailer), and confirm the flow completes.
- [ ] **Cookie isolation.** The session cookie is scoped to
      `.staging.delvemoar.com`, so a staging login does not affect
      prod.
- [ ] **noindex.** Staging serves `noindex, nofollow`, same as prod.
- [ ] **Data isolation.** The staging app's `DATABASE_URL` points at
      `delvemoar-db-staging`, never `delvemoar-db`.

## Notes

- **No real email.** Staging uses the console mailer (the default), so
  verification, reset, and invite links print to the logs. Never wire
  real SMTP to staging; if a full click-through is needed, point it at
  a mail-catcher (Mailpit), not a live provider.
- **Isolation is load-bearing.** The separate Postgres cluster and the
  console mailer are the two things that make it safe to rehearse
  destructive migrations and auth flows on staging. Keep them
  separate.
- **Cost.** Staging runs `min_machines_running = 0`
  (`apps/api/fly.staging.toml`), so the API machine stops when idle
  and costs little; the second Postgres is the main standing cost.
- **Teardown.** To retire staging:
  `fly apps destroy delvemoar-api-staging` and
  `fly apps destroy delvemoar-db-staging`, remove the Vercel domain
  and the GitHub `staging` environment, and delete the DNS records.
