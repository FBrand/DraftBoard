# DraftBoard — Project Context

## What this app is, and why it exists

DraftBoard is a React/Vite single-page app that renders an NFL draft board as a
2D grid: positions as columns, draft rounds/tiers as rows. It was originally
built for the Kansas City Chiefs; which team it is for is a setting, so it works
for any team or custom mock.

**Primary purpose: a broadcast companion, not a consumer product.** It's built
as a content-enablement tool for **RGR Football** (Ryan Tracy + Daniel Hamrs,
NFL consultants/YouTubers) and similar experts. The app displays an expert's
live analysis/decision-making on stream; viewers follow along, ask questions,
and can mock along locally. When prioritizing work, the guiding question is:
**"does this help RGR put on a better show?"** — broadcast stability and
expert-facing polish outrank general cleanup.

There are two builds. The **local** one runs entirely in the browser with no
backend. The **shared** one adds Firebase: experts sign in, viewers follow along
(`docs/FIREBASE.md`). Both are static sites deployed to GitHub Pages by
`.github/workflows/deploy.yml`; a push to `firebase0.2` deploys the shared build
to `/firebase2/` (not the database rules).

## The 5-stage roadmap (see `ROADMAP.md`)

`ROADMAP.md` is the authoritative long-term plan: an offseason workflow of five
sequential-but-revisitable stages.

1. **Free Agency** — FA signings, budget/contract tracking, board holes after FA
2. **Scouting** — building a board: rankings, tiers, ✓/✗/? tags, notes
   (note: `ROADMAP.md` frames this as "consensus-vs-personal comparison"; the
   built feature is deliberately *not* that — see the ranking model below)
3. **Draft** — the original live board (this is the app's current core)
4. **UDFA** — undrafted free agent signings, priority targets
5. **Roster Construction** — 53-man depth chart, practice squad/IR, specialist alignment

### Actual build status (verify against code before trusting any doc, including this one)

> **On `firebase0.2`** every stage is per person with an official version, the
> live draft has one writer, remarks are keyed by author, and the app neither
> seeds nor ships data files. `docs/SPEC.md` says what the app must do,
> `docs/PLAN-2026-12-22.md` what was built and what is open.

**All five stages now exist as their own tab** in `App.jsx`
(`fa | scouting | draft | udfa | roster`). Two shared primitives do the heavy
lifting rather than five bespoke UIs:

- **`CenterBoard.jsx`** — the board grid (position columns × round/tier rows).
  Used by Draft, UDFA and Scouting.
- **`DepthChartGrid.jsx`** — the depth-chart grid (position rows × 53-man/PS/
  reserve slots, drag-and-drop, IR and cuts). Used by Roster and Free Agency.

Stage notes:

- **Stage 3 (Draft) — done.** `useDraftState.js` (central state/undo/pick
  tracking), `DraftView.jsx`, `CenterBoard.jsx`, `LeftPanel.jsx`/
  `RightPanel.jsx`/`BottomPanel.jsx`, live sync via `ESPNProvider.js`.
- **Stage 5 (Roster) — substantially built.** `RosterView.jsx` +
  `utils/rosterState.js`: drag-and-drop 53-man/practice-squad/IR/cuts, CSV
  import/export, position config, and "Sync from FA/Draft/UDFA" which fills
  empty slots additively from the other stages (never overwrites).
- **Stage 4 (UDFA) — its own view** (`UdfaView.jsx`), reusing `CenterBoard`
  with its own chrome, no longer folded into Roster's sign-player flow.
- **Stage 1 (FA) — built** as a *needs-and-candidates snapshot*, deliberately
  not a signings/budget tracker: `FreeAgencyView.jsx` + `utils/faState.js`
  render the same depth-chart grid against a candidate pool, and read Roster's
  real depth chart read-only to compute needs.
- **Stage 2 (Scouting) — built** as a board *builder*, not a
  consensus-vs-personal comparison: `ScoutingView.jsx` +
  `utils/scoutingState.js` + `utils/boardRanking.js`. See the ranking model
  below — it's the part most easily broken by a well-meaning change.

### Boards, authors and seasons (`utils/boardRegistry.js`, `seasons.js`, `people.js`)

A board used to BE its name, so renaming an analyst stranded or reattributed the
work. Now:

    seasons/{id}   { id, year, status }
    authors/{id}   { id, name, email }          keyed by uid in the shared build
    boards/{id}    { id, slug, label, authorId|null, ownerId, seasonId, visibility, order }

An **author** is a person and persists across seasons. A **board** belongs to one
season; its `label` renames freely because nothing keys on it, its `slug` is
stable so `?board=dan` survives. `utils/records.js` reads and writes all three.

**Consensus has no author** — it belongs to the show, and in the shared build
only its maintainer writes it. Anything reading `board.authorId` must handle null.

**A season makes a board an artifact.** Each person moves to a new season when
they choose and gets their own EMPTY board there: a draft class is new players.
Older boards freeze their **placements** (`isFrozen()`) but not the
**evaluations**, and the player card reads `allBoards()` to reach back.

### Pick numbers, rounds and the session team

How many picks each round has is something an expert states, not something
derived: compensatory picks make `ceil(pick / 32)` wrong from the third round
on. `constants.DEFAULT_ROUND_SIZES` is `[32, 32, 36, 40, 41, 35, 41]` — the
**real 2026 order**, read off the completed draft file, not a generic layout —
and `appSettings.getRoundSizes()` makes it editable per season from Scouting →
Settings. `draftPhase.getRoundEnds()` turns sizes into boundaries; anything
past the last one gets no round rather than a guessed one.

`appSettings.getSessionTeam()` is whose offseason this is, defaulting to
`TEAM_CONFIG.abbreviation`. Everyone imported onto the roster gets it as a
fact — being on the roster *is* the fact that he plays there — and the draft
records it on every pick.

### The data layer (`src/data/`)

Everything stored goes through `repository` — documents in named collections,
addressed by id, with `where`/`orderBy`/`limit` over them. The interface is
Firestore's, narrowed to what this app does.

**Reads are synchronous, writes are not.** That is how a client with a live
document store behaves: subscribe once, keep a local copy, render from it. A
board ranks 328 players on a keystroke and cannot await anything.

**One seam, with named layers.** The repository's adapter is the layered store
(`storeAdapter.js` over `store.js`), and `overlayAdapter.js` is deleted. The
layers and their order:

    shared    what the backend said
    mine      this person's own work
    unsent    issued, not yet acknowledged

A caller that RENDERS uses the merge (`view`); a caller that DECIDES asks the
layer it means — `shared()` returns null until the backend has actually
answered, which is the distinction that cost this project weeks when it did not
exist. **Refused is a fourth state and is never merged into a read**: a
rejected write is held, surfaced as rejected, and discarded only deliberately.
Showing it as stored is how somebody kept seeing his own rejected copy of
somebody else's board, across reloads, indefinitely.

A write may say `{ mine: true }` — deliberately this person's alone, going to
`mine` and never published. Only a caller can make that statement: a pick is a
fact on a PLAYER, and that collection also carries names and schools an expert
should publish. Same path, two kinds of write, and the rules cannot tell them
apart. `canWrite` does the same for somebody with no write access at all, which
is every viewer — he does not write to the shared store, he writes OVER it.

`localAdapter.loadSync` is the one local-only affordance. **A shared adapter
must not implement it** — its absence is what forces callers onto `ready()`
instead of silently reading nothing.

Collections live under `db_<name>` in localStorage; this person's own layers
under `db_own_<backend>_v1`. Anything added to `OWNED_KEYS` for a wipe must also
call `repository.invalidate()`, or the in-memory copy restores what was deleted.
### The player registry (`utils/playerRegistry.js`) — start here

**A player is a record with a stable id, not a name.** The `players` collection
holds one document per player: name, position, school, draft year, aliases, facts.
Everything stored that refers to a player holds that id — board entries, chart
slots, picks, remarks, session files — and views look him up by id.

Records are made in one place (`newRecord`), in the app through `createPlayer` and
`createPlayers`. `resolveAll`, which joins by name, is for the setup script and,
with `{ create: false }`, for data from before ids. A merged record stays and
points at the one kept. A rename records the old name as an alias.

### Matching incoming players (`utils/matchPlayer.js`)

Names still arrive from forms and files. `match()` is the one matcher, used when a
player comes IN and never on a read path. It scores name (100), school (40),
position (20), team (10) and previous team (5), discounts a draft year one off
and rejects a larger gap; a completely different name is never a candidate.

Exactly one perfect match — same name, base position, school and draft year — is
taken without asking. Otherwise **a person decides** in the review step
(`utils/reviewRow.js`, one preset per screen), and nothing is written until that
step is submitted. `twinOf()` stops a rename or repositioning from making two
players nobody could tell apart.

`utils/nameMatcher.js` holds the string helpers. Its name matching is still used
by the setup script, by Live Sync (which has no ids) and as `pickJoin`'s fallback
for a side without one.

### Every board carries every player

A player one analyst has ranked and another hasn't is **unranked** on the second
board, not missing from it — otherwise there is nowhere to disagree. A board's
pool comes from its entries (`data/boardPool.castFromEntries`), and which players
a season uses is marked on the player (`utils/seasonPlayers.js`).

An unranked player has **no rank at all**, not the worst one. `rankBoard` returns
`overallRank: null` / `positionRank: null` and the UI shows `???`. `CenterBoard`
gives them a `UR` row after the numbered rounds, and Scouting has an `Unranked`
filter. Lists key on the player's id: two players may share a name.

### Pick numbers are not always numbers (`utils/draftPhase.js`)

`DraftBoard_Picks.csv` records undrafted signings with the literal `UDFA` in
the pick column, and the card prints that where a drafted player prints
`PK 41`. So arithmetic on `pickNumber` is a trap, and it sprang: seeding the
pick counter did `Math.max(max, p.pickNumber)` across every signing, one
`Math.max(257, "UDFA")` returned `NaN`, `NaN` swallowed the rest, and
`(NaN || 1) > 257` reported a completed draft as not started — locking the UDFA
stage and counting zero UDFAs. Nothing outside `draftPhase.js` compares a raw
`pickNumber` against a number; use `isDraftPick`, `isUndraftedSigning`,
`isDraftComplete`, `highestDraftPick`.

### Adding and editing players (`utils/prospects.js` + `AddProspectsModal.jsx`)

`+ Add Players` in Scouting takes typed rows or a board file; both go through the
same review, and nothing is written until it is submitted. A row taken to be a
known player places him; anybody else is created, *unranked* unless the row says
where he goes. In a file, `rank` beside a `round` is the order inside that tier.

Name, position and school are the player's and correcting them writes his record.
Tier, tag, order and the position override are the board's. Removing a player is
per season and filed by id (`prospect_hidden`), so it can be undone. The athletic
matrix is global, because it measures the player.

### Player facts vs. board opinions

A **fact** is true whoever is looking, so it lives once on the registry record:
`isUdfa`, `draftYear`, `draftRound`, `draftPick`, `team`, `previousTeam`, and
the athletic-matrix scores (`athletic_matrix_v1` is retired —
`athleticMatrix.js` is now a facade over the record and migrates old rows).
Every fact is null when unrecorded, `isUdfa` included: null is "unknown",
false is "drafted".

An **opinion** is per board: `round`, `tier`, `withinGroup`, `tag`. Three
analysts may disagree about all of them; none can disagree about who drafted a
player.

A **remark** — a strength, a weakness, a note — is neither, and it is the
sentence above that used to say otherwise: "an opinion is per board: …
strengths/weaknesses/notes". Implementing that sentence is what made every
personal board un-annotatable: the app derived a remark's author from the BOARD
while firestore.rules derived it from the TOKEN, and the two agreed only where a
board's author equalled the writer's uid — which the shipped seed guaranteed
never happened. A remark is a PERSON'S, lives at
`evaluations/{playerId}/remarks/{authorId}`, and nothing about it consults a
board. See `utils/evaluations.js`.

Facts are read-only on the scouting card — a prospect has not entered the
league, so a draft year means nothing while a board is being built. They are
written by the draft itself, by import, and by the sign/trade modal.

**`draftRound` is never derived from `draftPick`.** Compensatory picks make
`ceil(pick / 32)` wrong from round three on, and a confidently wrong round is
worse than a blank one. The live draft records year + overall pick and leaves
the round for import or hand entry.

### Nothing goes in a name but the name

Every CSV starts `id, name, position, school`, then that screen's columns; a file
without ids still imports. How a player arrived is the `arrival` column, and it
stays on the roster slot rather than the player, because it describes a roster.
Older files wrote it into the name (`Xavier Worthy:24/1`), which made `Trey
Smith` and `Trey Smith:24/3` two players; `draftPhase.parseAcquisition()` reads
that form and nothing should write it.

### The app does not seed, and does not ship data files

**No file in `src/` contains seeding logic**, and `public/` carries no CSV. Both
are load-bearing rather than tidiness: every silent-overwrite bug on this project
came from a client deciding the store was empty and writing its own defaults into
it, and gating each site (`if (shouldSeed())`, `if (repository.isLive())`) only
multiplies the sites — the gate is what gets forgotten.

    seed-data/                    the CSVs. Repo only; never deployed
    scripts/seed-firestore.mjs    uploads to Firestore, or --snapshot to a file
    public/seed-snapshot.json     a build artifact (npm run seed:snapshot)
    src/data/hydrate.js           copies it into an EMPTY local store, once

Seeding may live in exactly two kinds of place: **a seeder** or **a dedicated
storage adapter**. An adapter may copy documents in; it may not parse a CSV,
decide what a default board is, or match a name. The CSV backend is the
exception: reading files and matching the rows in them is its job, and the code
for it stays in `src/data/csv/`. Anything else holding seeding logic is a defect
to report, not a thing to thread another condition through.

"Create board from CSV" is an IMPORT — a file somebody chooses
(`utils/boardImport.js`) — not seeding. The setup script also makes the first
admin (`--admin`) and empties a used project (`--wipe`, which lists what goes and
asks).

A board's pool therefore comes from its **entries**, never from a file: one
document per player, filed under the player id.

Verify a change here by booting, not by inspection: a cold load fetches no data
files, and writes only what hydration writes. See
`docs/REBUILD-STATUS-2026-09-30.md`.

### `withinGroup` is a float

A move writes **one number on one player**. Landing between two players takes
the midpoint of their values, so nobody else shifts and nobody else is written
— `moveToRank` returns a placement for the mover, not a new ordering for the
board. It used to rewrite all 328 entries for one drag, which also quietly
transcribed the file's order onto every untouched player.

Enough midpoint insertions at one spot will eat into float precision (~50);
the fix is renormalising that one tier with `spaceEvenly`, not changing the
model. Total rank is still counted off the ordering rather than stored, so it
cannot contradict the tiers or collide.

### Positional value is configurable (`utils/appSettings.js`)

It decides the order of players nobody has placed, which makes it an opinion —
it used to be a hardcoded list quietly shaping every board. It is **global, not
per board**: if analysts disagree about what a position is worth, that belongs
in where they place players, not in a hidden default that makes their untouched
boards differ. Edited via Scouting → Settings, alongside the Athletic Matrix
link.

### The board ranking model (read before touching ranks or groups)

Scouting's "Total Rank", "Position Rank" and "Round.Group" are **not** a
separate annotation layer sitting beside the board's own numbers — they are
the board's own parameters, the ones `CenterBoard` places cards by and that
the exported `group,name,position` CSV carries into the draft board and roster
import.

Only two things are stored per player (`utils/scoutingState.js`): the `group`
(tier) and `withinGroup` (position inside that tier). **Total rank and
position rank are derived**, never stored, by `utils/boardRanking.js`:

1. Subgroups are authoritative — everyone in `1.2` outranks everyone in `1.3`.
2. Inside a tier, the analyst's explicit order wins (set by dragging, or by
   typing a total rank).
3. Otherwise, positional value breaks the tie (`POSITION_VALUE`).

Consequences that are easy to regress, and are covered by the tests in
`tests/unit/boardRanking.test.js` — including that typing a rank MOVES a
player, that he adopts the tier he lands in, and that an unranked player gets
null rather than the worst number:

- A rank is a *position in an ordering*, so two players can never share one.
  Typing a rank is a **move** — the player takes that slot, adopts that slot's
  tier, and everyone between the old and new position shifts by one. It is
  never a bare assignment.
- Because both numbers are read off one ordering, they cannot disagree with
  each other or with where a card actually sits on the board.
- `CenterBoard` derives its subgroup row order by sorting the group labels,
  *not* by the order players arrive in — Scouting hands it players in rank
  order, and relying on arrival order silently scrambled the rows.
- `ROADMAP.md` also describes a **Normal vs. Focus view toggle** for the Draft
  board (Normal = hide drafted, collapse empty rows; Focus = show all,
  dim drafted). This exists as `isFocusMode` state in `App.jsx`/`CenterBoard.jsx`
  but the Normal-view filtering has historically been incomplete/partial —
  check current behavior in `CenterBoard.jsx` rather than assuming it's done.

## The shared build

Experts are invited accounts; everybody else is a viewer who writes nothing to
the database and can work over it locally. The draft lead records picks, and a
maintainer publishes the consensus board and each official chart.
`firestore.rules` is the only boundary. Who may do what, and how to deploy, is in
`docs/FIREBASE.md`.

**No production ESPN live sync planned.** `ESPNProvider.js` is a proof of concept
and unsuitable for public/YouTube use — experts input picks by hand, which keeps
data liability and governance simple.

### Seed data: one offseason, as it actually happened

The files in `seed-data/` are the input of the setup script
(`scripts/seed-firestore.mjs`); the app reads none of them.

    <year>/boards/*.csv    one board per file, named by it (consensus is the shared one)
    player_facts_2026.csv  school + draft outcome per player
    roster.csv             the roster the day before cutdown, hand-edited
    roster_predraft.csv    the club's own depth chart before the draft
    roster_2025_end.csv    last season's holdovers, derived from roster.csv
    DraftBoard_Picks.csv   the completed draft: picks, UDFAs, MCIs

`scripts/build-roster-snapshots.mjs` derives the holdovers from the `arrival`
column; `scripts/build-player-facts.mjs` builds the facts file. Free Agency is
seeded from `roster_predraft.csv`, Roster from `roster.csv`.

The seeder applies the facts (`scripts/seed/playerFacts.js`), filling blanks
only. For anything bulk use `playerRegistry.fillMany()`: per-player writes
rewrite the whole collection and once crashed the renderer.

### The user guide

`public/USER_GUIDE.md` is written for the analysts, not for developers. It is
one file serving two readers: GitHub renders it, and `HelpModal.jsx` fetches
and renders it behind the **? Help** button in the tab bar, so there is no
second copy to fall out of date. The small Markdown renderer in that component
covers only the subset the guide uses — extend it there if the guide needs
more, rather than adding a Markdown dependency.

## Testing

- **Vitest** (`npm run test:unit`, `tests/unit/*.test.js`) — pure logic:
  ranking, grouping, phase detection, name matching, CSV round-trips, the
  registry, the storage schema, the adapters. Node environment, no jsdom. Most
  bugs here have been logic bugs, so this is the loop to stay in while working.
- **Playwright fast** (`npm run test:browser`, `tests/fast/`) — covers only
  what a browser can answer: rendering, routing, drag and drop, persistence
  across a reload, modal flows. `test:browser:docker` runs it against a
  container, which is how it is run here.
- **The emulator suites** (`npm run test:rules`, `tests/rules/`) —
  NOT part of `npm test`, because they need a JVM and a container. They are
  the only thing that can answer what the rules PERMIT and what Firestore will
  actually STORE, and they found real bugs the first time each ran. See
  tests/README.md for how to start the emulator.
- `tests/audit/` is the sweep — it LOOKS for problems rather than asserting
  their absence, so it passes while reporting them. A tool to read, not a gate,
  and not part of `npm test`. See tests/README.md.

`npm run test:quick` (under 5 minutes) is for while working, and
`npm run test:full` runs everything. See tests/README.md.

Two things make the fast suite fast. `tests/fast/globalSetup.js` boots the app
ONCE and snapshots the state it settles on, so no test pays the cold bootstrap;
and the worker count comes from the machine rather than from CI being set —
the old config dropped to two workers under `CI=1`, which ran a browser suite
on a quarter of an 8-core box.

Traps, all of which have cost real runs here:

- **Never rebuild into a directory a running suite is serving from**, and
  verify the port answers before launching.
- `addInitScript` runs before EVERY navigation, not once. Seeding storage
  there without a `localStorage.length` guard means every `page.reload()`
  restores the seed and silently undoes what the test just did — every
  "survives a reload" assertion was really testing the seeding.
- If an actionability wait (`waitForSelector`, `click`) hangs on an element
  that is plainly visible, the main thread is blocked; `waitForFunction` still
  works because it is a plain evaluation. Profile before blaming the harness.
  See the note on repository writes below.

## Architecture

- **Stack:** React 19 + Vite 8, `html2canvas` for board JPEG export. No
  routing library, no state management library — state lives in
  `useDraftState.js` (draft) and `utils/rosterState.js` (roster), passed down
  via props.
- **Layering:** components reach the data layer through `utils/` and `hooks/`,
  never by importing `data/` (`tests/unit/layering.test.js`).
- **The app reads no data files.** Seeding is the setup script's. Which board you
  are looking at is chosen with `?board=<slug>`; our picks and the column order
  are entered in the app. The older `?rankings=<url>` override is retired and
  stripped (`TopPanel_Draft.jsx`, `UdfaView.jsx`).
- **Live Sync is optional/modular by design:** if `src/services/` is missing,
  the Live Sync UI gracefully disables itself rather than breaking the core
  board. Activated via `?sync=true` URL param.
- **Session persistence:** `utils/sessionSerializer.js` serializes/deserializes
  full draft state (drafted players, pick order, undo history) to CSV.
- **Board export:** `utils/exportBoard.js` uses html2canvas to produce a
  15.6MP JPEG snapshot of the board for sharing.
- **CenterBoard round/tier rendering:** parses the `group` column to build
  round headers (spanning vertically across their rows) and subgroup rows;
  in Normal View, once every player in a subgroup is drafted the row/round
  should collapse away (see "Actual build status" above re: completeness).
- **Sticky shelf concept** (see `STICKY_CONCEPT.md`, may or may not still be
  live in code — check `CenterBoard.jsx`): during a draft, undrafted leftovers
  from completed rounds "float" to a shelf above the current round, with a
  hard constraint that lower rounds must never visually sit below higher
  rounds on that shelf.
- **Roster (`RosterView.jsx` + `utils/rosterState.js`):** 53-man / practice
  squad / IR / cuts management with drag-and-drop, CSV import/export
  (one line per player, `utils/rosterList.js`), Ourlads auto-fetch, depth-chart slot
  normalization (recent fix prevented reserve players from disappearing on
  reload — watch for regressions here since this area moves fast).

## Data pipeline (offline, not part of the running app)

Root-level Python scripts (`generate_rankings.py`, `generate_consensus.py`,
`scrape_roster.py`) and a `rankings/` folder of source-specific CSVs (ESPN,
PFF, CBS, etc.) build the consensus rankings files consumed by the app
(`seed-data/<year>/boards/`, read by the setup script). This consensus-aggregation pipeline is the current production
approach.

There is an older, separate prototype line of ~50 one-off scripts (outside
this repo, under `~/.gemini/antigravity/scratch/`) that digitized *photos of
physical hand-written draft boards* into ranking CSVs (slicing an image into
rows, OCR/coordinate extraction, reorganizing into `group,name,position`
format). These predate and were superseded by the consensus pipeline above —
treat them as historical/archived, not something to extend, unless a future
task specifically revives physical-board digitization.

## Other root-level docs worth knowing about (not yet consolidated)

- `ROSTER_VIEW_SPEC.md` — detailed design spec for Stage 5's roster UI (CSV
  format, offense/defense/specialist rows, depth order, reserve pool).
- `STICKY_CONCEPT.md` — design rationale for the sticky-shelf floating-card
  behavior during a live draft.
- `Ryan_Draft_Board_Grid.md` / `Ryan_Draft_Board_Master.md` — one user's
  (Ryan's) specific mock-draft layout/tier notes; Chiefs-focused, not
  genericized, useful mainly as a concrete example of real usage.
- These have been suggested (but not yet done) to consolidate into a single
  `ARCHITECTURE.md`/`CONTRIBUTING.md`.

## Working conventions

- Don't take doc claims (including this file, `ROADMAP.md`, and anything in
  a `Knowledgebase/`) at face value for "what's built" — Stage 5/Roster in
  particular has moved fast; re-verify against current code before reporting
  status.
- This repo is frequently worked from git worktrees. Worktrees share `.git`
  internals but not untracked/local files — so anything not committed here
  (scratch notes, chat exports, another tool's memory files) won't appear in
  other worktrees or the main checkout and vice versa.
