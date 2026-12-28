# Import proof (plan 3)

Made on `62b0cd9`, 36 cells, all run on real builds: `tests/proof/importProof.spec.js`
(`sh scripts/full-suite.sh --config playwright.proof.config.js`, about 7 minutes).

- **Files.** new: exported by this build. live: exported by `origin/firebase0.2` (`b9d73a3`),
  version 1. master: `tests/fixtures/sessions/master.json`.
- **Work in the new and live files.** Own board "Mine" with a tag, one player to injured reserve,
  an own draft with one pick.
- **Browser.** same: already holds that work. empty: nothing kept. gone: CSV, the data files out
  of reach; Firebase, the project deleted down to the first admin and the invites.
- **Does not apply:** expert and admin on the CSV build (18 cells): it has no sign-in.

## Visitor (CSV and Firebase builds gave the same result in every cell)

| File | same browser | empty browser | data gone |
|---|---|---|---|
| new | all back | all back | all back, shown over the file's data |
| live | all back | all back | accepted; nothing shows until the data is back, then all of it |
| master | 100 questions, all back | 100 questions, all back | refused: "The published players could not be read"; nothing changed |

The master file's tag is on the shared board and its draft has two picks; both came back.

## Expert (Firebase)

| File | same browser | empty browser | database gone |
|---|---|---|---|
| new | nothing to restore | work is in the database; **own draft not ticked (1)** | board and roster written, **invisible until an admin restores the season (2)** |
| live | own draft back (the file holds nothing else) | the same | accepted; own draft shows when the data is back |
| master | 100 questions; added player and missing entries back, what differs unticked | own board, roster, added player back; **own draft not ticked (1)** | refused as for a visitor |

## Admin (Firebase)

| File | same browser | empty browser | database gone |
|---|---|---|---|
| new | nothing to restore | as expert, **(1)** | seasons, settings, players, shared and official work, invites offered (invites unticked) and restored in one pass; Dan's and Ryan's boards wait for their first sign-in; **(1)** |
| live | as expert | as expert | as expert |
| master | as expert; the shared board's change is offered unticked | as expert | refused as for a visitor |

## Also

| Asked for | Covered by |
|---|---|
| Cancel changes nothing | `tests/fast/masterFile.spec.js`, first test: browser storage compared byte for byte |
| The 100-row review at phone width | the same two tests in the `phone` project |
| An import with a failed read | the "master, data gone" cells; `restore.test.js` "offers nothing of a collection the database could not be read for"; `files.spec.js` "with the data out of reach" |

## Findings, not fixed

1. **An expert's own draft is not ticked in a new browser.** It shares one line with the view
   settings, which any browser that has opened the app already has, so the line counts as
   "different". Proposal: two lines, the draft ticked where the browser has none.
2. **A non-admin restoring into an empty database is told "Restored".** For an old app's file the
   list says "an admin restores it first"; for a new file it does not, and what is written shows
   only once the season exists. Proposal: the same block for any file.
