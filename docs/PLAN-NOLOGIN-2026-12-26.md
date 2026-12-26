# Plan: no sign-in means everybody is a viewer

Signed off by DraftBoard-Reviewer, their last points written in.
Nothing is built. It needs the user's go. Base: `633025a`.

## What was asked (the user's words, 26 Dec unless dated)

- A. "Viewe should be able to create new season for themselves!"
- B. "No login backend -> everyone is treated as a viewer and can do everything a viewer can do. No further restrictions!"
- C. "backends supply a bool signin possible value, app does not know, what backend it uses - most importantly no changes of behaviour besed on backend. only login."
- D. "wrong. knowing if signin possible is enough."
- E. "csv version missing season rollover"
- F. 22 Dec: "you were to build an adapter interface so that backend specific stuff lives in the adapter only. there should be no need for authority in the app itself!"
- G. 22 Dec: "Local/csv version: replicates the main version from the firebase0.2 version. No DB of any kind, App fetches static scv files for data, runs locally, no writebacks"
- H. 25 Dec: "Multi Season, should cover everything the firebase app offers except writing."

## The rule (B, C, D)

The app asks two things and no third:

1. **Can anybody sign in?** One boolean from the backend, `canSignIn`.
2. **Is this person signed in as an expert?** `permissions.isExpert()`.

Where nobody can sign in, 2 is always no, so everybody is a viewer. A viewer
behaves the same on Firebase, CSV and local.

`canSignIn` is asked in three places only: the Sign in button, the text "No live
draft yet" (there is no lead to wait for otherwise), and board visibility (with
nobody to sign in there is nobody to hide a board from). Every rule about what a
viewer may change is the same for all viewers.

## What an expert can do, and a viewer (B, E, H)

| Thing | Viewer after this plan | Why |
|---|---|---|
| Own boards, roster, free agency, signings, players, import, export, settings | yes | as today |
| Draft on their own, with Edit Board, Update Our Picks, Load Picks, Reset Draft, Import Signed UDFAs | yes, after "Draft on your own" | as a viewer today |
| Start a new season for themselves | **yes (new)** | A |
| Roll back a season they started | **yes (new)** | B: "can do everything", "No further restrictions!" |
| Rename a board | only their own, never a published one | the user: "1 local ones only" |
| Change draft facts of the show's draft class on a card | no, on every backend | the same for all viewers; CSV and local can today |
| Their changes reach other people | no | needs sign-in |
| Draft lead; maintainer; Make official | no | needs sign-in |
| Claim or release a board; choose who sees their things | no | needs sign-in |
| Experts list; "New Consensus Board" menu item | no | needs sign-in |
| Invite/revoke, admins, move the show, release another's role | no | needs sign-in |

## A viewer's own season (A, E, I)

I, the user on §5: "local and official seasons merge once both are present."
"Official" is read as the season of the database or of the files.

- A viewer's season has the ordinary id, `s_<year>`. A year that already exists
  is joined. A year nobody has yet is started in this browser, and its season
  record and consensus board carry `madeHere`.
- **The merge** is a rule in `layeredAdapter.js`, the only place that knows both
  copies (to everybody else the viewer's replaces the official one): **a
  `madeHere` document gives way as soon as the backend has one with the same id**,
  and is covered by it, not dropped: it stays in the viewer's layer and shows
  again if the official one goes. A season with status `scrapped` does neither: it replaces no `madeHere` one and does not stop a viewer starting that
  year. So the season record and the consensus
  board merge by themselves, also live, and nothing is moved: the viewer's
  entries already lie at the right path. Their charts, draft, other boards and
  `cast` document are their own and stay. The local build takes no new official
  data, so it has nothing to merge.
- **One id for the consensus board everywhere.** The compiler
  (`compile.js:266`) makes `b_<year>_consensus`; it gets the rollover's
  `b_consensus_s_<year>`. Price: what a visitor changed on the `/csv/` consensus
  board until now is filed under the old id and no longer shows.
- **A viewer's entry is laid over the official one part by part**, not in place of
  it. Their layer holds only the parts they changed: place (round, tier and order
  together), tag, and each other field on its own; a part they cleared is stored
  as null (`cleared` belongs to the place). So a player they only tagged keeps the
  experts' place. Their position reading is a part only when it differs from the
  player's own record, since a new entry always writes it. A part is compared with
  the official entry as it is when the viewer writes: setting it back to that
  value removes their part, and they follow the experts again. The same rule
  serves published boards. Copies already in a visitor's layer keep winning, as
  today. The rule for `boards/*/entries` is handed to the layered store by
  `backend.js`.
- `listSeasons()`, `{ all: true }` included, leaves `madeHere` seasons out for a
  signed-in expert, or `startSeason()` would take their own earlier record for the
  year and never create it for everybody.
- `workingSeason()` for a non-expert reads a season id kept in this browser
  (`own_season_v1`), else the show's. The show's pointer is never written by a
  viewer.
- **Only experts write onto players.** Who is in a season, written by anybody
  else, never goes on the player, in any season: on a shared store that leaves a
  full private copy which hides later corrections by experts. It goes into
  `seasons/{id}/setup/cast`, readable under the rules as they are: `used` (has to
  be loaded) and `pool` (can be ranked), read through `canonicalId`. Who was
  removed stays in `prospect_hidden`; for anybody but an expert `leaveSeason`
  writes nothing and `removedFrom` reads that list.
- `utils/seasonPlayers.js` is the only place that answers who is used, in the
  pool, removed, or in the cast; it joins the players' markers with `cast`.
  `markSeason`, `leaveSeason` and the session import (`sessionIds.js:151-152`)
  write one or the other by `isExpert()`. `ScoutingControls.jsx:76`,
  `matchPlayer.js:129`, `sessionIds.js:151`, `boardPool.js:38`,
  `boardPlayers.js:46` and `useBoardRankings.js:105` go through it.
- A season with only `madeHere` records is never narrowed to marked players. In
  any other, all players are loaded when the viewer's list names somebody the
  load did not bring; checked after both `openRegistry()` and `openSetup()`, in
  `useBoardRankings` and `useDraftState`.
- **Draft.** While the season is only theirs, nobody leads it and the draft
  starts as the viewer's own. Once the official season is there they have "Follow
  the live draft" beside their own, which stays as they left it.
- A signed-in expert is not shown `madeHere` seasons or boards.
- Free agency starts from the roster just left and the roster starts empty, as
  for an expert (`initialiseSeason`).
- **Rolling back** is offered to a viewer. A season only theirs is removed, with
  its charts, board changes and draft. From one that is also official they remove
  their own charts and draft and go back. A viewer never removes a published
  season, official charts or picks.
- "Roll over", "Work in {year}" and "Roll back" are shown to everybody.
- The season screen's sentence for a viewer: "You move into it. It is kept in
  this browser."
- Not merged by itself: a player a viewer added by hand whom the experts add
  later is there twice. "Fold a duplicate into this player" on the card
  (`card/Identity.jsx:98`) is not limited to experts (read, not run), so a viewer
  can join them. `merge()` writes both records today; for anybody but an expert it
  writes only the pointer on the folded record, and `cast`, read through
  `canonicalId`, does the rest. No official player is copied.

## A viewer's own boards

The user, on whether a viewer may rename a board: "1 local ones only". Read as:
a viewer renames boards that exist only in their browser, never a published one.

- A board record created by anybody but a signed-in expert carries `madeHere`:
  "New Board…", and the consensus board a viewer's rollover creates. Boards
  from the files, the snapshot or the database never carry it. So no backend is
  asked.
- A viewer is offered "Rename Board…" only on a `madeHere` board.
- `mayViewBoard` shows a `madeHere` board to whoever made it, whatever its
  visibility (today a Firebase viewer's new board, "experts only" by default,
  is hidden from them).
- A signed-in expert is not shown them.
- Boards a local-build user made before this change carry no mark: they stay
  visible there and cannot be renamed.

## Added while building, with the Reviewer

- A viewer's edit of a board writes entries only, never the board's record.
- A session file import (`sessionIds.js`) stays as it is: it writes the browser's
  own store, where there is no published record to cover.
- Stores start themselves (`adapter.start()`), in place of `startBackend()`.

- `canSignIn` is asked in a fourth place, `identityReady.js`, which does not wait
  for a session that cannot come. That is not behaviour.

## Every place that decides today, and what happens to it (C, F)

| Place | Becomes |
|---|---|
| `main.jsx:35` name is firebase → start auth | `startBackend()` in `data/backend.js` |
| `main.jsx:86` name is local → await settings | await settings or one tick, whichever first; no question |
| `data/storagePrefix.js:37, 39` `VITE_BACKEND` | build setting `VITE_STORAGE_PREFIX`; adopting old files stays tied to the value `fb:` |
| `scripts/build-csv.sh` | sets `VITE_STORAGE_PREFIX=csv:` |
| `scripts/build-firebase.sh`, `.github/workflows/deploy.yml` (the `firebase0.2` build line) | set `VITE_STORAGE_PREFIX=fb:` |
| `vite.config.js` | a firebase or csv build without the setting fails, or everybody's own work there would vanish from view |
| `data/hydrate.js:49` adapter watches | moves into the local store's start |
| `App.jsx:90` isSharedBuild && isAllowed | `isAllowed` |
| `App.jsx:79` dataReport | the menu item shows when the store's list has entries, on any backend (today: always on CSV) |
| `utils/session.js` isShared, isSharedBuild | removed; `canSignIn()` |
| `SessionUser.jsx:31` | `canSignIn()` |
| `LeadControl.jsx:30` | `isShared()` dropped (leading already needs an expert) |
| `LeadControl.jsx:37` | only `!seasonId`; viewers get "Draft on your own" everywhere |
| `LeadControl.jsx:63` | `canSignIn()` |
| `useDraftState.js:200, 229, 276, 472` isLive | dropped: editable if lead or own draft |
| `useDraftState.js:252` isLive ? ids : recordDraftFacts | ids only; nothing written on load |
| `ChartSelector.jsx:15, 31` | shown when there is another chart to choose, or the person is an expert |
| `utils/openCharts.js:16` named \|\| !isShared | named |
| `SeasonModal.jsx:31, 49, 160` | `isExpert()`; start offered to everybody; admin |
| `seasonChange.js:81, 88, 104, 160` isLive | `isExpert()` |
| `seasonChange.js:90` local moves the show | removed; the viewer's working season is kept in the browser |
| `seasonChange.js:50`, `people.js:123` amAdmin true when not live | experts only |
| `MaintainerControl.jsx:14` | `isExpert()` |
| `data/holding.js:19` maintains all when not live | holds the role |
| `utils/officialVersion.js:42` | `isExpert()` |
| `utils/roles.js:26` isShared && ... | dropped: whoever is not leading may not change the show class's draft facts |
| `ScoutingView.jsx:132` | `isExpert()` |
| `ScoutingView.jsx:407` author record when shared | when expert (today a CSV viewer creating a board loads Firebase) |
| `ScoutingView.jsx:584` expert or not shared | expert, or a board made here |
| `utils/boardRegistry.js:81, 347` isLive | guard dropped |
| `utils/boardRegistry.js:93` not live → visible | `!canSignIn()` |
| `utils/playerRegistry.js:488` mine && isLive | mine |
| `data/depthChartStore.js:124, 431` | `isExpert()` |
| `data/depthChartStore.js:146, 153`, `utils/chartState.js:42, 51`, `utils/seasons.js:45`, `hooks/usePlayerTags.js:83`, `hooks/useBoardAccess.js:9`, `hooks/useScoutingBoards.js:32`, `data/identityReady.js:34` | guard dropped: following a store that never changes does nothing |
| local and memory stores `isExpert() → true` | removed |

`hasRead()` calls stay: they ask whether data has arrived, not what the backend is.
Only `backend.js`, the adapters, `layeredAdapter.js` and `repository.js` may still
ask what a store does (F). `holding.js`, `depthChartStore.js` and
`identityReady.js` may not.

## What changes for a user of the local build

Following B, they become a viewer: "Draft on your own" comes before drafting,
"Make official" goes, and "Rename Board" is offered only for boards they made.
Picks already made stay, as the draft they follow. These follow from B and are
not questions. A season one of them rolled over to before this change has an
ordinary id: they can leave it but not remove it.

## Work waiting to be saved

It is written when the page goes away (`pagehide`), in the layered adapter and in
the repository's queue: both save one timer later, and a rollover, a merge of
duplicates and a rollback reload at once. Test: write, then dispatch `pagehide`
without waiting; both files hold it.

## Tests, written first and red today

1. CSV build, signed out: roll over; the new season is theirs, free agency holds
   the last roster, the roster is empty. Tag and place a player on its consensus
   board. All of it survives a reload. No player document is in the visitor's
   layer. Pick a player in the new season right after rolling over. (A, E)
2. Firebase emulator, signed-out viewer: roll over to a year nobody has; an
   expert's screen and the database are unchanged, the show has not moved. Then
   an expert corrects a carried player: the viewer sees it. Then the expert starts
   the same year: the viewer has one season of that year, with one consensus board,
   their placements and tags over the official ones, and can follow the live
   draft. All of it survives a reload. The corrected player is checked again, and
   after joining a season that already existed. (A, I)
2a. CSV visitor starts a year the files do not have, tags one player and places
    another, then the folder of that year appears: one season, one consensus
    board, their tag and placement on it, the only-tagged player in the files'
    place. Then in the emulator: a browser with an own season signs in as an
    expert and starts that year: it is created for everybody. (I)
2c. A year the experts started and removed: a viewer can start it, and their
    season stays when experts remove theirs later. A viewer folds their own player
    into the experts', an expert then corrects him: the viewer sees it. (A, I)
2b. Viewer rolls back a season only theirs: it is gone; no published season,
   chart or pick is touched. (B)
3. Local build: the same as 1. (B)
4. Every bar and menu, signed out: CSV equals local equals Firebase, except the
   Sign in button. (B, C)
5. No file but `backend.js`, the adapters, `layeredAdapter.js` and `repository.js` contains `backendName`, `isLive`, `isShared`,
   `isSharedBuild`, `adapter.watch` or `VITE_BACKEND`. (C)
6. CSV viewer creates a board, still sees it after a reload, and no Firebase
   code is loaded. (B)
7. On all three builds, signed out: rename a board you made and it keeps the
   name after a reload; the published boards offer no rename.

Existing unit tests use the local store as if it were an expert. They get a
signed-in expert in their setup; their assertions do not change. How many is not
known yet.

## Order

1. Tests. 2. `canSignIn`, `startBackend`, storage setting. 3. The viewer's
season. 4. The places above. 5. The layering test. Each step its own commit;
pushed after the Reviewer accepts and the full run is green.

## Questions for the user

1. Rename: answered, see "A viewer's own boards".
2. `SPEC.md`: the user answered "6 ok", "12 ok", "12.2 ok"; those three texts are
   approved, to be applied with the build. §5 was answered by I; its new wording
   below still needs their ok.

### Proposed for `SPEC.md`

**§5 Seasons**, today: "**Rolling over is entering the next season, and each
expert does it himself.** There is no single act that moves everybody. The first
expert to enter a season creates it; everyone after him joins the one already
there. He gets a fresh, empty board on arrival, because a new draft class is new
people. The roster carries forward; free agency starts from it."

Proposed addition at its end: "A viewer can start a season for themselves. Once
the experts' season of that year exists, the two are one season: the experts'
work, with the viewer's own changes on top."

**§6 Multiple experts**, first paragraph, today: "**This section describes the app
with a shared backend in multi user mode** The backend is swappable and one of the
options is none at all (§12.0); in a local-only deployment nothing here applies —
no sign-in, no sharing, no official version."

Proposed: "**This section describes the app where people can sign in.** The
backend is swappable (§12.0). Where nobody can sign in, everybody is a viewer."

**§12.0**, today: "Local-only and shared are deployments of one product, not two
branches of it. §6 applies where there is a backend and is silent otherwise."

Proposed second sentence: "Where nobody can sign in, everybody is a viewer (§6)."

**§12.2**, today: "§6 is right. Invitation-based expert sign-in is required
wherever there is a backend. The user guide's \"no login and no server\" is correct
about a local-only deployment and wrong as a statement about the app."

Proposed second sentence: "A backend says whether sign-in is possible; where it
is, it is by invitation."

## Not in this plan

The switcher jumping right, the yellow and white styles, and free agency being
created with a new season. Each gets its own plan.
