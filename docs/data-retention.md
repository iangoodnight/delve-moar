# Data-retention policy

DelveMoar stores the least data it can, keeps it only as long as it is
useful, and deletes it in full on request. This document says what is
stored, how long it stays, what deletion actually removes, and where
the "get my data" path is. Self-hosters set their own retention; the
values below are this project's defaults, and they are configurable.

## Sessions and email tokens

Authentication produces a handful of short-lived rows. Each has a time
to live (TTL) after which it no longer works. The TTLs are
environment-tunable settings on the API; the defaults are:

| Data                     | Default TTL | Notes                                                                                                                                                                                                       |
| ------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login session            | 14 days     | Sliding: the window extends on use, so an active session does not expire out from under a signed-in user. Deleting the row revokes the session (logout, or "sign out other sessions" on a password change). |
| Email verification token | 24 hours    | Single-use.                                                                                                                                                                                                 |
| Password reset token     | 1 hour      | Single-use.                                                                                                                                                                                                 |
| Email change token       | 1 hour      | Single-use.                                                                                                                                                                                                 |
| Campaign invite          | 14 days     | Deleted on accept, decline, or revoke.                                                                                                                                                                      |

Expiry is enforced when the row is read or used: an expired session is
rejected, and an expired or already-used token is treated as if it
never existed. Single-use tokens are deleted the moment they are
consumed, so a spent token leaves nothing behind.

Rows that expire without ever being used, a session a user never signs
out of, a reset token nobody clicks, an invite nobody answers, are
ignored but not yet actively pruned from their table. A periodic
cleanup job to delete them is tracked in
[#381](https://github.com/iangoodnight/delve-moar/issues/381). This is
a housekeeping gap, not an access one: an expired row grants nothing.

## Analytics

Usage analytics are **off by default**, aggregate, and carry no
personal data, so there is nothing in them to tie back to a person.
Retention of the aggregate figures is a property of the analytics
instance, not of this application. The full picture, what is and is
not collected, Do Not Track handling, and self-hosting, is in the
[analytics doc](analytics.md).

## User content and accounts

A user owns their account and the content they create: books and the
monsters, spells, and items curated into them, plus any campaigns they
run. The account also holds its preferences (today, the SRD edition to
browse by default). They are visible only to the account holder, stay
empty until the user chooses, and are stored on the user row, so
deleting the account deletes them too.

Deleting an account is immediate, irreversible, and requires the user
to re-enter their password. It removes the user row and cascades to
every record that hangs off it:

- Sessions and email tokens.
- Owned books and their curated contents.
- Owned campaigns, and with each campaign its membership list, its
  enabled-book links, and its pending invites.
- The user's own memberships in, and pending invites to, other
  people's campaigns.

Nothing owned by the account survives it, except in backups taken
before the deletion, until they expire (see [Backups](#backups)). The
public SRD system book has no owner and is never touched by a user
deletion.

### Shared content when someone leaves

A campaign shares content by enabling books that the campaign owner
owns, so what happens to shared content depends on who leaves:

- **The campaign owner (DM) deletes their account.** The campaign is
  deleted, and so are the owner's books that it shared, because both
  belong to that account. Members lose access; nothing is copied to
  them.
- **A member (player) leaves or deletes their account.** Only their
  membership is removed. The campaign, its enabled books, and the
  owner's content are untouched, and other members keep their access.

## Backups

Production data is copied in two ways, for recovery. Each copy holds
every account, email addresses and password hashes included, so each
has a fixed lifetime:

| Backup                        | Kept for                                   | Notes                                                                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Volume snapshot               | 5 days                                     | Taken daily by Fly, which hosts the database, encrypted and stored in the same region. Fly deletes each one after 5 days.                                                                                                                 |
| Logical dump (`task db:dump`) | Until its work is done, and 7 days at most | Taken by hand onto an operator's machine, before every release that runs a migration and occasionally for a restore drill. A release's dump is deleted once that release's deploy is verified healthy; any dump is deleted within 7 days. |

A dump restored into a local database, for a drill or to inspect a
problem, is dropped when that work is done, together with the dump
file.

Deleting an account does not reach into a backup taken before the
deletion. The account stays in a snapshot until Fly expires it, up to
5 days later, and in a dump until the dump is deleted, up to 7 days
later. Restoring production from such a backup would bring the account
back.

Scheduled backups to storage outside Fly are not yet in place; they
are tracked in
[#227](https://github.com/iangoodnight/delve-moar/issues/227), which
adds their lifetime here. The
[backup and restore runbook](runbooks/postgres-backup-restore.md) has
the procedures.

## Getting your data out

The account export endpoint (`GET /v1/account/export`) returns the
data stored for the account, so a user can take it before deleting the
account. It is the "get my data" path that complements deletion. The
export holds:

- The account's profile, preferences included.
- The books it owns, with the monsters, spells, and items curated into
  them. These are SRD entries, public to everyone, so they are listed
  by id rather than copied.
- The campaigns it runs: each one's name and description, the books it
  shares (by id), its members, and its invites.
- The campaigns it plays in: each one's name, its owner, and when the
  account joined.
- The invites waiting for it: each campaign's name, its owner, and
  when the invite was sent and when it lapses.

Other people appear only by their public handle, never by email or id.
A player's export names the campaign and its owner, but not the
campaign's books or its other players: those are the owner's to
export. Invites are exported as stored, so an unanswered invite that
has lapsed stays in the export, with its expiry in the past, until the
cleanup in
[#381](https://github.com/iangoodnight/delve-moar/issues/381) deletes
it.

The export leaves out sessions and email tokens. They are short-lived
credentials, each a hashed token with its timestamps, and there is
nothing in them to take elsewhere.

A test in the API suite keeps the export in step with what is stored:
it fails when a table that holds a user's data is neither in the
export nor left out with a recorded reason.

## Self-hosting

The TTLs above are API settings a self-hoster can change to match
their own policy. Analytics stay off unless the operator turns them
on. This document is this deployment's policy; adapt it for yours.

## Related

- Account export and deletion (#280), the endpoints this policy
  describes.
- The [analytics doc](analytics.md), for the analytics detail.
- The
  [backup and restore runbook](runbooks/postgres-backup-restore.md),
  for how backups are taken, restored, and deleted.
- ADR [0011](decisions/0011-campaign-model.md) (campaign model) and
  ADR [0014](decisions/0014-book-model.md) (book model), for how
  sharing is structured.
