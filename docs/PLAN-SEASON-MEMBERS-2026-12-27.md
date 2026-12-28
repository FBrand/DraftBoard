# Who is in a season (question 5, follow-up A30), version 2

## Release notes (read before any push or deploy)

- The app must not be pushed before rules step 1 is deployed: today's rules refuse the whole
  batch, entering a season included.
- Step 1 is `firestore.rules` as of `55c2eb1`. The branch's file already holds step 3,
  so deploy step 1 with: `git show 55c2eb1:firestore.rules`.
- Step 3 need not wait for the experts to open the new app (28 Dec, replaces that condition): it
  only restricts, and the app writes its own entry in the same write that hides a season. A tab
  still on the old app is refused the hide until reloaded; that expert's own charts go, as on any
  rollback. It goes out together with the rules review's R1 to R6.
- Each deploy needs the user's go.

Builds on PLAN-WRITES: season writes go through `utils/records.js`.

## The user's words (27 Dec)

- "5 Number of experts in season=number of fa rosters - 1?"
- "Then usa that to fix 5. plan, review, fix!"

The problem: the rules let any expert hide any season but the show's, because they cannot
count who else is in it. Only the app checks "last one out". Counting rosters cannot work in
rules (no listing); a list the rules can read can.

Left out: deploying the rules (needs the user's go).

## The list

A document of its own, `seasons/{id}/members/all`, its top-level fields the uids, each true
or false. Ordinary one-level merges; nothing in the core changes. Writer: `records.js`.

- Every change of `authors.w` writes, in the same batch, false for the season left and true
  for the season entered (startSeason, enterSeason, scrapSeason).
- An expert the app finds working in a season without being on its list is added: once per
  person and season, confirmed experts only (`repository.isExpert()`, false while a file's
  data is shown), only after the list was read. A second start writes nothing.
- Revoking an expert sets their key false in the listed seasons, by `commitNow`, in the
  revoke's transaction.
- A backup file neither carries it nor restores it: it is not in `everything.js`, and
  restore ignores the path. Experts appear again at their next start.

## Scrapping, in this order

1. One batch: my key false, `authors.w` = the season before, and, when I am the last,
   the season `scrapped`. Wait until it has landed; if refused, nothing else happens.
2. Then delete: my charts and own draft; when last, the official charts, the picks and the
   draft state, then release the roles and move the show.
3. Broken off in between: starting that year again first clears what is left over (official
   and own charts, picks, draft). A role still held by the leaver blocks their official
   chart; an admin releases it. Another expert's personal chart stays, as today.

## Rules

- `seasons/{id}/members/all`: read by experts; an expert writes their own key only; an admin
  may also set any key to false.
- Season update by somebody who is not an admin: `t` may become `scrapped` only if it is not
  the show's season and, after the batch, the list exists, is not empty and holds only false.

## Release, three steps (rules deploys need the user's go)

Today's rules refuse every collection under a season they do not name. An app that writes
the list before they know it would have the whole batch refused, entering a season included.

1. Rules: add the `members` match only.
2. App.
3. Rules: add the restriction, after the experts have opened the new app once.
From step 3 a season without a list can be hidden by an admin only, and the old app cannot
remove a season as the last one out.

## Existing code (grep over src and scripts)

- Season writes: `seasonChange.js`, `seasons.js` (round sizes), restore
  (`records.putSeasons`), `scripts/seed-firestore.mjs` (setup, admin).
- "Who is in it" today: `seasonChange.othersIn` (from `authors.w`), used by `scrapSeason` and
  `SeasonModal`. It stays as the app's check.

## Lost, failed, refused, made up, browsers

Deleted: what scrapping deletes today, now only after the hide has landed. A failed read of
authors or the list: no scrap. A refused hide: nothing deleted, shown in the save bar. A
made-up file cannot write the list. No new browser API; one more read per season.

## Limits

Until every expert has started the app once, a list is incomplete; the app's own check
(`authors.w`) holds then.

## Fails without the change

Rules tests: write another's key; hide while another is true; hide with no list or an empty
one: refused. Hide as the only one: allowed. Unit: scrap with a refused hide deletes
nothing; a restart clears leftovers; a second start writes nothing. Emulator:
seasonTwoExperts.spec.

## Reviewer's conditions (signed 27 Dec with these; they replace what differs above)

1. Step 1 of scrapping goes by `commitNow`, not the queueing batch: yes or no, nothing stays
   behind. Refused: read the list again and say who is in there.
2. A restart clears the official charts, picks and draft only if the season is `scrapped`.
   Own charts there only if my own key is false; no key means unknown, and nothing is
   deleted. Test: entering a season others are in leaves the official roster and the picks
   unchanged.
3. Rules for the list: an expert writes their own key; an admin may write the document, every
   value a boolean. (Rules cannot restrict an admin to setting false.)
4. `readEverything()` leaves the list out on purpose: the path is not named in `missing`.

Build after plan 1 is accepted. Each rules step goes to the Reviewer as its own diff, and out
only on the user's word.
