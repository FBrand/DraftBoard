# Import proof (plan 3)

Made on `7c2780c`, 36 cells on real builds: `tests/proof/importProof.spec.js`
(`sh scripts/full-suite.sh --config playwright.proof.config.js -g "same"`, then `-g "(empty|gone)"`;
about 6 and 4 minutes).

- **Files.** new: exported by this build. live: exported by `origin/firebase0.2` (`b9d73a3`),
  version 1. master: `tests/fixtures/sessions/master.json`.
- **Work in the new and live files.** Own board "Mine" with a tag, one player to injured reserve,
  an own draft with one pick.
- **Not in the work, so not proven here:** remarks, a changed free agency chart, a season the
  visitor started themselves.
- **Browser.** same: holds that work, **changed after the file was made** (one more player to
  reserve, the tag off, one more pick), then imported with everything ticked. empty: nothing kept.
  gone: CSV, the data files out of reach; Firebase, the project deleted down to the first admin
  and the invites.
- **Does not apply:** expert and admin on the CSV build (18 cells): it has no sign-in.

## Visitor (CSV and Firebase builds gave the same result in every cell)

| File | same browser (changed after) | empty browser | data gone |
|---|---|---|---|
| new | all three changes undone | all back | all back, shown over the file's data |
| live | all three changes undone | all back | accepted; nothing shows until the data is back, then all of it |
| master | 100 questions; the file's tag, roster and draft replace what was there | 100 questions, all back | refused: "The published players could not be read"; nothing changed |

The master file's tag is on the shared board and its draft has two picks; both came back.

## Expert (Firebase)

| File | same browser (changed after) | empty browser | database gone |
|---|---|---|---|
| new | offered: own board, roster, own draft, view settings. Ticked: all three changes undone | own draft ticked and back; the rest is in the database | own draft back; board and roster **blocked: "an admin restores it first"** |
| live | own draft back; board and roster stay changed (the file does not hold them) | own draft back | accepted; own draft shows when the data is back |
| master | 100 questions; offered: added player, corrections, own board, roster, own draft; the shared board's change blocked (admin only). Ticked: restored | own board, roster, added player, own draft back | refused as for a visitor |

## Admin (Firebase)

| File | same browser (changed after) | empty browser | database gone |
|---|---|---|---|
| new | as expert | as expert | seasons, settings, players, shared and official work, invites offered (invites unticked) and restored in one pass; Dan's and Ryan's boards wait for their first sign-in |
| live | as expert | as expert | as expert |
| master | as expert; the shared board's change is offered unticked | as expert | refused as for a visitor |

## Also

| Asked for | Covered by |
|---|---|
| Cancel changes nothing | `tests/fast/masterFile.spec.js`, first test: browser storage compared byte for byte |
| The 100-row review at phone width | the same two tests in the `phone` project |
| An import with a failed read | the "master, data gone" cells; `restore.test.js` "offers nothing of a collection the database could not be read for"; `files.spec.js` "with the data out of reach" |

## Known limit

An old app's file is compared against the published players. With an empty database an admin
first restores a new file or runs the setup script (in the user guide).

## Found by this table, fixed

1. An expert's own draft was not ticked in a new browser (it shared a line with view settings).
2. A non-admin restoring into an empty database was told "Restored".
3. Ticked corrections, added players and removals were reported "not taken" on a real database
   (their writes were still on the way).
