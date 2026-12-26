# The shared backend

The app runs against one of three stores, picked at build time by
`VITE_BACKEND`. Everything above the adapter is the same in each.

| value | store |
|---|---|
| `local` | this browser's localStorage (the default) |
| `memory` | nothing persisted; has no `loadSync`, so code that assumes instant reads breaks in tests |
| `firebase` | Firestore, with this browser's own work layered on top |

## Who may do what

`firestore.rules` is the only boundary. `canEdit()` in the app decides what the
interface offers, nothing more.

- **A viewer** is signed in anonymously and writes nothing. What he changes
  stays in his browser, laid over what the database says.
- **An expert** is signed in with Google, has a verified email, and has an
  invite at `email2author/{email}`. The invite is the permission.
- **An admin** is an expert listed in `admins/{email}`. Only admins move the show
  to another season (or change a season's year, or remove the show's season), invite,
  revoke and reinstate experts and make other admins, never removing
  themselves, and they may release a role held by somebody who is away.
- **Roles** held by one expert at a time: the **draft lead**
  (`draft_state/{season}`), who alone records picks, and the **maintainers**
  (`maintainers/{season}_{consensus|rosterState|fa_state_v1}`), who alone write
  the shared board and the official charts.
- **Boards** are visible to their owner, to experts or to everybody. A private
  board is not even listed for others, so the app lists boards with one query
  per thing the asker may see.
- **Personal rosters and free agency** work the same way, through
  `seasons/{id}/chart_access/{stage}_{uid}` `{v, o}`. No document means
  experts. Official is public.

`authors/{uid}` is a profile (name, email, the season he works in). Its
"removed" flag is for display; deleting the invite is what revokes. A removed
expert's boards and roles become claimable without being rewritten.

A rule evaluation may make ten lookups, and `exists` and `get` of one document
count separately. A shared-board write uses all ten: add nothing to that path.

Evaluations are readable by everybody. They belong to their author, not to a
board, so no board's visibility governs them.

## Running it locally

```sh
npm run emulator        # Firestore :8080 in a container (needs no Java here)
npm run build:firebase  # builds dist-fb against the emulator
npx vite preview --outDir dist-fb --port 4177
```

The emulator starts empty; seed it with
`npm run seed:firestore -- --project demo-draftboard --host 127.0.0.1:8080`.
The app itself never seeds. `npm run test:full` runs every suite, including the
rules and two-user browser tests against its own emulator.

## Deploying

A push to `firebase0.2` deploys the app to `/firebase2/`. It does **not**
deploy the rules:

```sh
firebase deploy --only firestore:rules
```

The order depends on the change. Rules usually go first, so the new app is not
refused. When the rules take something away that the old app relies on (as when
board lists became filtered), the app goes first, and pages still open must be
reloaded. Decide per change, and not during a show.

Firebase config comes from the environment (`.env.example`). It identifies the
project and authorises nothing. All of API key, auth domain, project id and app
id must be present, or every read fails.

## A fresh project

Seed it with a service-account key (which bypasses the rules; never commit it):

```sh
npm run seed:firestore -- --project <id> --key ./service-account.json --admin you@example.com
```

The script uploads the folder `data-example/`, or the one named by `--data`,
in the format the CSV build reads (`data-example/` is the example). One folder
per season, named by its year; its `boards/` holds one CSV per board, named by
the file, and `consensus` is the shared one.

`--admin <email>` also invites the first expert and makes him admin; without one
nobody can invite anybody. The address must be exactly the one Google returns for
the account.

The script writes only to a project with no season and no board yet.
`--wipe` empties a used project first. It keeps invites, admins and the experts'
own profiles, and deletes everything else they entered. It lists that and asks
for the project id before deleting, so run it in a terminal. With `--dry-run`
and the key it only lists.

## Two things that will bite

**Rules read short field names** (`src/data/fieldNames.js`): ownership is `o`,
not `ownerId`. A rule naming a missing property denies everything.

**The emulator's debug logs grow without bound.** A rules test that fails for no
reason has twice been a multi-gigabyte `firebase-debug.log`;
`scripts/firestore-emulator.sh` empties them on start.
