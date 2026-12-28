# What an expert keeps lives in the database

User, 28 Dec, word for word:

> Experts personal drafts live in the db.
> Settings:
> * Open tab, focus mode dont need backup
> * season you're viewing db
> * Team db global and per expert. expert initializes from global
> * athletic matrix link db global
>
> which makes your fixes wrong again

Visitors keep everything in their browser ("Viewers dont write to the db").

## Where each goes

| What | Expert | Visitor |
|---|---|---|
| Own draft | `authors/{uid}/drafts/{seasonId}`, read and written by that expert only | device, as now |
| Team | global in `settings/app`; own in the author record (`t`), copied from the global one the first time, then independent | own in the browser, else the global one |
| Season viewed | author record (`v`); the browser's copy only bridges until the session is there | browser |
| Athletic matrix link, position values | `settings/app` (already) | |
| Open tab, focus mode | browser; in no backup file and no restore | same |

## Code

- `data/ownDraft.js` stays the one place: an expert's draft goes through the repository (queued,
  belongs to its author, A40), a visitor's to the device. Callers unchanged.
- `appSettings.getSessionTeam/setSessionTeam`: the table above. The global team is set where the
  other settings are, by an admin only (**asked of the user**, 28 Dec; plan assumes admin).
- `seasons.viewedSeason/setViewedSeason`: the table above.
- A draft or team already only in an expert's browser is taken up once, where the database has none.
- `backupFile`: an expert's drafts come from the database; tab and focus leave the file and the
  restore list. An older file that has them is taken without them.
- Scrapping a season removes the expert's draft of it, as now.
- Backup dialog and user guide: rewritten to match. Dialog, signed in: "Your work, your own drafts
  and your settings are saved in the database. Only in this browser: changes not sent yet, and
  which tab you have open."

## Rules (deployed only on the user's word; the file also holds step 3 and R1-R6)

    match /authors/{authorId}/drafts/{seasonId} {
      allow read, write: if isExpert() && authorId == request.auth.uid;
    }
    // settings/app: the key `session_team_v1` changes only by an admin

The new app needs these before it is deployed: without them an expert's draft is refused.

## SPEC (not edited without the user's permission; proposed)

§6 "Nobody else's draft or undrafted signings are shared at all. They stay on the machine they
were made on." becomes: "Nobody else's draft or undrafted signings are shared. An expert's are
kept in the database, where only that expert reads them; a viewer's stay in the browser." And
"yours never leaves your machine" becomes "yours is shown to nobody else".

## Lost, failed, refused, made up

Lost: nothing; the browser's copy is taken up, not deleted until it has landed. A draft that
cannot be read is not overwritten (`loadFailed`: no write). A refused write shows in the save bar.
A made-up file: drafts and team only from your own file, as now.

## Tests, each red first

Rules: another expert, a viewer and a stranger can neither read nor write a draft; a non-admin
cannot change the global team, can change the rest. Unit: draft by role; team copied once; viewed
season by role; tab and focus in no file. Browser (shared): an expert's own draft is there in a
second browser; dialog text.

## Reviewer's sign-off (28 Dec): signed, with these; they replace what differs above

1. The viewed season is taken once per page load and then stays, as `settled` does; another
   device's change counts at the next load. Test: `v` changes in the store under an open page.
2. The own draft is followed while working alone, with the `acted` guard. Test: two pages of one
   expert, a pick on each, both stored.
3. Once the person is known an expert's draft is read again; nothing is saved before the database
   has answered. **Lost:** offline after a reload an expert's own draft is not there (today it is).
4. The browser's draft and team are copied up, never deleted, once per person, only where the
   database has answered that there is none.
5. A shared player gets the global team: live draft, undrafted signings there, official
   publishing. A signing on an expert's own roster writes the club onto the player only if their
   team is the global one. Own draft and own roster show their own team. (Our assumption.)
6. Tab and focus leave the file and the restore, not what "Discard my changes" clears.
7. SPEC: also "From then on your picks stay on your machine" (Following a draft, or not).
8. Dialog, experts: "Clearing site data deletes only changes not sent yet." The not-backed-up
   line no longer appears for an expert's draft.

Rules: the global team is compared before and after, also when `settings/app` is created; the
rest of that document stays any expert's. Commits: draft; season; team; backup and texts, each
to the Reviewer on its own.

## Built

- **Draft.** Its backup and restore went in with it (the restore would otherwise have looked at the
  browser). The setup script's `--wipe` now removes drafts under a kept profile.
- **Draft, after review.** No own draft can be changed before the sign-in check has ended, nor an
  expert's before the database's is on screen.
- **Limit, not built against:** the draft is written whole. A device that was offline with an unsent
  pick overwrites, once back, what another device did meanwhile.
- **Release:** the rules go first. Without them an expert's own draft cannot be read or changed.
- **Team.** An admin sets the show's team in Settings. The live draft marks and writes it for its
  lead; a follower still sees their own team marked. An expert's roster writes the club onto a
  player only where their team is the show's; "Sync from FA/Draft/UDFA" takes their own team's picks.
